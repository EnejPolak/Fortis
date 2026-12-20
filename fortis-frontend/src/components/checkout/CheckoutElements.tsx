"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { loadStripe, type Appearance, type StripeCheckoutConfirmResult } from "@stripe/stripe-js";
import {
  CheckoutElementsProvider,
  PaymentElement,
  useCheckoutElements,
} from "@stripe/react-stripe-js/checkout";
import { sanitizeCheckoutDiagnostic, slovenianConfirmError } from "@/lib/commerce/checkout-payment";

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim();

export const stripePromise =
  publishableKey && !publishableKey.includes("...")
    ? loadStripe(publishableKey)
    : null;

const appearance: Appearance = {
  theme: "flat",
  labels: "above",
  inputs: "condensed",
  variables: {
    fontFamily: "Inter, system-ui, sans-serif",
    fontSizeBase: "16px",
    fontLineHeight: "1.4",
    spacingUnit: "4px",
    borderRadius: "2px",
    colorPrimary: "#A3A078",
    colorBackground: "#121211",
    colorText: "#F3F3ED",
    colorTextSecondary: "#A7AEA7",
    colorTextPlaceholder: "#A7AEA7",
    colorDanger: "#e8b4b4",
    accessibleColorOnColorPrimary: "#121211",
    accessibleColorOnColorBackground: "#F3F3ED",
    iconColor: "#A7AEA7",
    iconCheckmarkColor: "#A3A078",
  },
  rules: {
    ".Input": {
      backgroundColor: "#121211",
      border: "1px solid rgba(167, 174, 167, 0.35)",
      boxShadow: "none",
      color: "#F3F3ED",
      padding: "12px",
    },
    ".Input:focus": {
      borderColor: "#A3A078",
      boxShadow: "none",
      outline: "none",
    },
    ".Label": {
      color: "#A7AEA7",
      fontWeight: "500",
      marginBottom: "6px",
    },
    ".Error": {
      color: "#e8b4b4",
      fontSize: "13px",
    },
    ".Tab": {
      backgroundColor: "#121211",
      border: "1px solid rgba(167, 174, 167, 0.28)",
      boxShadow: "none",
    },
    ".Tab--selected": {
      borderColor: "#A3A078",
      color: "#F3F3ED",
    },
    ".AccordionItem": {
      backgroundColor: "#121211",
      borderColor: "rgba(167, 174, 167, 0.28)",
      boxShadow: "none",
    },
    ".Block": {
      backgroundColor: "#121211",
      boxShadow: "none",
    },
  },
};

export type ConfirmOutcome =
  | {
      ok: true;
      paymentStatus: "paid" | "unpaid" | "no_payment_required" | "open";
    }
  | { ok: false; message: string };

const PAYMENT_ELEMENT_OPTIONS = {
  layout: { type: "accordion" as const, radios: "if_multiple" as const },
};

export type CheckoutElementsApi = {
  ready: boolean;
  loading: boolean;
  mountError: string | null;
  element: ReactNode;
  /** Stripe Checkout Session total, formatted for the pay button. */
  totalLabel: string | null;
  /** Exact formatted amount from the Checkout Session. Must stay in the UI. */
  sessionAmount: string | null;
  /** True once the saved email has been applied to this Checkout Session. */
  emailReady: boolean;
  confirm: (email: string) => Promise<ConfirmOutcome>;
};

export function CheckoutElementsHost({
  clientSecret,
  email,
  commitEmail,
  onEmailSync,
  children,
}: {
  clientSecret: string;
  email: string;
  commitEmail: boolean;
  onEmailSync?: (result: { ok: boolean; message?: string }) => void;
  children: (api: CheckoutElementsApi) => ReactNode;
}) {
  if (!stripePromise) return null;
  return (
    <CheckoutElementsProvider
      key={clientSecret}
      stripe={stripePromise}
      options={{
        clientSecret,
        elementsOptions: {
          appearance,
          loader: "auto",
          fonts: [
            {
              cssSrc:
                "https://fonts.googleapis.com/css2?family=Inter:wght@400;500&display=swap",
            },
          ],
        },
      }}
    >
      <CheckoutElementsBridge
        email={email}
        commitEmail={commitEmail}
        onEmailSync={onEmailSync}
      >
        {children}
      </CheckoutElementsBridge>
    </CheckoutElementsProvider>
  );
}

function CheckoutElementsBridge({
  email,
  commitEmail,
  onEmailSync,
  children,
}: {
  email: string;
  commitEmail: boolean;
  onEmailSync?: (result: { ok: boolean; message?: string }) => void;
  children: (api: CheckoutElementsApi) => ReactNode;
}) {
  const result = useCheckoutElements();
  const onEmailSyncRef = useRef(onEmailSync);
  useEffect(() => {
    onEmailSyncRef.current = onEmailSync;
  }, [onEmailSync]);
  const syncedEmailRef = useRef<string | null>(null);
  const [readyEmail, setReadyEmail] = useState<string | null>(null);
  const emailReady =
    Boolean(commitEmail) && result.type === "success" && readyEmail === email;
  // Stripe.js throws on confirm unless this formatted session total is shown.
  const sessionAmount =
    result.type === "success" ? result.checkout.total.total.amount : null;

  useEffect(() => {
    if (!commitEmail || result.type !== "success") return;
    if (syncedEmailRef.current === email) return;
    let cancelled = false;
    void (async () => {
      try {
        const updated = await result.checkout.updateEmail(email);
        if (cancelled) return;
        if (updated.type === "error") {
          syncedEmailRef.current = null;
          setReadyEmail(null);
          onEmailSyncRef.current?.({
            ok: false,
            message: "Vnesite veljaven e-poštni naslov.",
          });
          return;
        }
        syncedEmailRef.current = email;
        setReadyEmail(email);
        onEmailSyncRef.current?.({ ok: true });
      } catch (error) {
        if (cancelled) return;
        const detail = sanitizeCheckoutDiagnostic(error);
        console.error("checkout.updateEmail failed", detail);
        if (/customer_email/i.test(detail)) {
          syncedEmailRef.current = email;
          setReadyEmail(email);
          onEmailSyncRef.current?.({ ok: true });
          return;
        }
        syncedEmailRef.current = null;
        setReadyEmail(null);
        onEmailSyncRef.current?.({
          ok: false,
          message: "E-pošte ni bilo mogoče posodobiti. Poskusite znova.",
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [commitEmail, email, result]);

  const api = useMemo<CheckoutElementsApi>(() => {
    return {
      ready: result.type === "success",
      loading: result.type === "loading",
      mountError:
        result.type === "error"
          ? "Plačilnega obrazca ni bilo mogoče naložiti. Poskusite znova."
          : null,
      element: null,
      totalLabel: sessionAmount,
      sessionAmount,
      emailReady,
      confirm: async (email: string) => {
        if (result.type !== "success" || !sessionAmount) {
          return { ok: false, message: "Plačilni obrazec se še nalaga." };
        }
        let confirmed: StripeCheckoutConfirmResult;
        try {
          confirmed = await result.checkout.confirm({
            redirect: "if_required",
            email,
          });
        } catch (error) {
          console.error("checkout.confirm failed", sanitizeCheckoutDiagnostic(error));
          return {
            ok: false,
            message: "Plačila ni bilo mogoče dokončati. Poskusite znova.",
          };
        }
        if (confirmed.type === "error") {
          if (confirmed.error.code == null) {
            console.error(
              "checkout.confirm rejected",
              confirmed.error.code ?? "none",
              sanitizeCheckoutDiagnostic(confirmed.error.message) || "(empty)"
            );
          }
          return { ok: false, message: slovenianConfirmError(confirmed.error) };
        }
        if (confirmed.session.status.type === "complete") {
          return {
            ok: true,
            paymentStatus: confirmed.session.status.paymentStatus,
          };
        }
        return { ok: true, paymentStatus: "open" };
      },
    };
  }, [result, sessionAmount, emailReady]);

  return (
    <>
      {children({
        ...api,
        element: (
          <div className="checkout-payment-mount">
            <PaymentElement options={PAYMENT_ELEMENT_OPTIONS} />
          </div>
        ),
      })}
    </>
  );
}
