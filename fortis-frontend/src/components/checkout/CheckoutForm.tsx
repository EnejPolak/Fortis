"use client";

import { FormEvent, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, Lock, Store, Truck } from "lucide-react";
import { useCart } from "@/components/cart/CartProvider";
import { usePublishedCatalog } from "@/components/catalog/CatalogProvider";
import { CatalogImage } from "@/components/catalog/CatalogImage";
import { saveOrderCartSnapshot } from "@/lib/cart/purchase-reconcile";
import {
  CheckoutElementsHost,
  type CheckoutElementsApi,
} from "@/components/checkout/CheckoutElements";
import { commercialSnapshot } from "@/lib/commerce/checkout-payment";
import {
  CHECKOUT_ACCESS_STORAGE_KEY,
  CHECKOUT_IDEMPOTENCY_STORAGE_KEY,
} from "@/lib/commerce/checkout-client-keys";
import {
  CONSUMER_TERMS_PATH,
  CONSUMER_TERMS_VERSION,
  DELIVERY_INFO_PATH,
  RETURNS_INFO_PATH,
  WITHDRAWAL_PATH,
} from "@/lib/commerce/legal-versions";
import { formatEurFromCents } from "@/lib/commerce/money";
import {
  getFulfillmentOptions,
  type FulfillmentMethod,
} from "@/lib/commerce/shipping";
import {
  breakdownInclusiveGross,
  vatIncludedLabel,
} from "@/lib/commerce/vat";
import {
  createBrowserSupabase,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

const DRAFT_KEY = "fortis.checkoutDraft.v1";
const IDEMPOTENCY_KEY = CHECKOUT_IDEMPOTENCY_STORAGE_KEY;
const ACCESS_KEY = CHECKOUT_ACCESS_STORAGE_KEY;

type PaymentSession = {
  clientSecret: string;
  orderNumber: string;
  guestToken: string;
  cartKey: string;
};

type SessionResponse = {
  clientSecret?: string;
  orderNumber?: string;
  guestToken?: string;
  testMode?: boolean;
  paymentState?: "open" | "processing" | "paid";
  error?: string;
  code?: string;
};

function readAccess(orderNumber: string): string | null {
  try {
    const raw = window.sessionStorage.getItem(ACCESS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { orderNumber?: string; guestToken?: string };
    if (parsed.orderNumber === orderNumber && parsed.guestToken) return parsed.guestToken;
    return null;
  } catch {
    return null;
  }
}

function writeAccess(orderNumber: string, guestToken: string) {
  try {
    window.sessionStorage.setItem(
      ACCESS_KEY,
      JSON.stringify({ orderNumber, guestToken })
    );
  } catch {
    /* ignore quota */
  }
}

function readIdempotencyKey() {
  try {
    return (
      window.sessionStorage.getItem(IDEMPOTENCY_KEY) ||
      window.localStorage.getItem(IDEMPOTENCY_KEY)
    );
  } catch {
    return null;
  }
}

function writeIdempotencyKey(key: string) {
  try {
    window.sessionStorage.setItem(IDEMPOTENCY_KEY, key);
    window.localStorage.setItem(IDEMPOTENCY_KEY, key);
  } catch {
    /* ignore quota */
  }
}

function ensureIdempotencyKey() {
  let key = readIdempotencyKey();
  if (!key) {
    key =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `ck-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
  writeIdempotencyKey(key);
  return key;
}

function rotateIdempotencyKey() {
  try {
    window.sessionStorage.removeItem(IDEMPOTENCY_KEY);
    window.localStorage.removeItem(IDEMPOTENCY_KEY);
  } catch {
    /* ignore */
  }
  return ensureIdempotencyKey();
}

type FieldErrors = Record<string, string>;

type Draft = {
  email: string;
  fullName: string;
  phone: string;
  fulfillment: FulfillmentMethod;
  line1: string;
  line2: string;
  city: string;
  postalCode: string;
  billingSame: boolean;
};

function readDraft(): Partial<Draft> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<Draft>;
  } catch {
    return null;
  }
}

function writeDraft(draft: Draft) {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* ignore */
  }
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function SectionToggle({
  title,
  open,
  controls,
  onToggle,
  summary,
}: {
  title: string;
  open: boolean;
  controls: string;
  onToggle: () => void;
  summary?: ReactNode;
}) {
  return (
    <h2 className="checkout-section-heading">
      <button
        type="button"
        className="checkout-section-toggle"
        aria-expanded={open}
        aria-controls={controls}
        onClick={onToggle}
      >
        <span className="checkout-section-toggle-copy">
          <span className="checkout-section-title-row">
            <span className="checkout-section-title">{title}</span>
            {!open ? (
              <span className="checkout-section-edit">Uredi</span>
            ) : null}
          </span>
          {!open && summary ? (
            <span className="checkout-section-summary">{summary}</span>
          ) : null}
        </span>
        <ChevronDown
          className={`checkout-section-chevron${open ? " checkout-section-chevron--open" : ""}`}
          aria-hidden="true"
          size={20}
          strokeWidth={1.5}
        />
      </button>
    </h2>
  );
}

export function CheckoutForm({
  cancelled,
  stripeReady,
  testMode,
}: {
  cancelled?: boolean;
  stripeReady: boolean;
  testMode: boolean;
}) {
  const { lines, subtotalCents, ready } = useCart();
  const catalog = usePublishedCatalog();
  const draft = useMemo(() => readDraft(), []);

  const [fulfillment, setFulfillment] = useState<FulfillmentMethod>(
    draft?.fulfillment ?? "delivery"
  );
  const preferDeliveryRef = useRef(draft?.fulfillment !== "pickup");
  const [email, setEmail] = useState(draft?.email ?? "");
  const [fullName, setFullName] = useState(draft?.fullName ?? "");
  const [phone, setPhone] = useState(draft?.phone ?? "");
  const [line1, setLine1] = useState(draft?.line1 ?? "");
  const [line2, setLine2] = useState(draft?.line2 ?? "");
  const [city, setCity] = useState(draft?.city ?? "");
  const [postalCode, setPostalCode] = useState(draft?.postalCode ?? "");
  const [billingSame, setBillingSame] = useState(draft?.billingSame ?? true);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [session, setSession] = useState<PaymentSession | null>(null);
  const [contactOpen, setContactOpen] = useState(true);
  const [pickupOpen, setPickupOpen] = useState(true);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [scrollNonce, setScrollNonce] = useState(0);
  const [savedAddresses, setSavedAddresses] = useState<
    Array<{
      id: string;
      full_name: string;
      line1: string;
      line2: string | null;
      city: string;
      postal_code: string;
      country: string;
      phone: string | null;
      is_default: boolean;
    }>
  >([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [deliveryQuote, setDeliveryQuote] = useState<{
    available: boolean;
    cents: number;
    label: string;
    description: string;
    error?: string;
  } | null>(null);
  const fieldRefs = useRef<Partial<Record<string, HTMLInputElement | null>>>({});
  const paymentHeadingRef = useRef<HTMLHeadingElement>(null);
  const prefilledRef = useRef(false);
  const touchedRef = useRef({
    email: Boolean(draft?.email?.trim()),
    fullName: Boolean(draft?.fullName?.trim()),
    phone: Boolean(draft?.phone?.trim()),
    line1: Boolean(draft?.line1?.trim()),
    line2: Boolean(draft?.line2?.trim()),
    city: Boolean(draft?.city?.trim()),
    postalCode: Boolean(draft?.postalCode?.trim()),
  });
  const openSeq = useRef(0);
  const openSessionRef = useRef<
    ((nextCartKey: string) => Promise<PaymentSession | null>) | null
  >(null);

  const pickup = useMemo(() => getFulfillmentOptions().find((o) => o.id === "pickup")!, []);
  const deliveryAvailable = Boolean(deliveryQuote?.available);
  const shippingCents =
    fulfillment === "pickup"
      ? 0
      : deliveryAvailable
        ? deliveryQuote!.cents
        : 0;
  const selectedLabel =
    fulfillment === "pickup"
      ? pickup.label
      : deliveryQuote?.label ?? "Pošta Slovenije";
  const selectedDescription =
    fulfillment === "pickup"
      ? pickup.description
      : deliveryQuote?.description ?? "Dostava na naslov po Sloveniji";
  const selectedAvailable =
    fulfillment === "pickup" ? true : deliveryAvailable;
  const totalCents = subtotalCents + shippingCents;
  const cartKey = commercialSnapshot({
    fulfillment,
    totalCents,
    lines: lines.map((line) => ({
      variantId: line.variantId,
      quantity: line.quantity,
    })),
  });
  const totalsSynced = !session || session.cartKey === cartKey;
  const cartKeyRef = useRef(cartKey);
  cartKeyRef.current = cartKey;

  useEffect(() => {
    writeDraft({
      email,
      fullName,
      phone,
      fulfillment,
      line1,
      line2,
      city,
      postalCode,
      billingSame,
    });
  }, [
    email,
    fullName,
    phone,
    fulfillment,
    line1,
    line2,
    city,
    postalCode,
    billingSame,
  ]);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setAuthReady(true);
      return;
    }
    let cancelled = false;
    const supabase = createBrowserSupabase();

    async function loadProfile() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (cancelled) return;
      setSignedIn(Boolean(user));
      setAuthReady(true);
      if (!user || prefilledRef.current) return;
      prefilledRef.current = true;

      if (!touchedRef.current.email && user.email) {
        setEmail((prev) => prev || user.email || "");
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, phone")
        .eq("id", user.id)
        .maybeSingle();
      if (cancelled) return;
      if (profile?.full_name && !touchedRef.current.fullName) {
        setFullName((prev) => prev || profile.full_name || "");
      }
      if (profile?.phone && !touchedRef.current.phone) {
        setPhone((prev) => prev || profile.phone || "");
      }

      const { data: addresses } = await supabase
        .from("customer_addresses")
        .select(
          "id, full_name, line1, line2, city, postal_code, country, phone, is_default"
        )
        .eq("user_id", user.id)
        .order("is_default", { ascending: false });
      if (cancelled) return;
      const list = addresses ?? [];
      setSavedAddresses(list);
      const preferred =
        list.find((a) => a.is_default) ?? list[0] ?? null;
      if (preferred) {
        setSelectedAddressId(preferred.id);
        if (!touchedRef.current.fullName && preferred.full_name) {
          setFullName((prev) => prev || preferred.full_name);
        }
        if (!touchedRef.current.line1) setLine1((prev) => prev || preferred.line1);
        if (!touchedRef.current.line2 && preferred.line2) {
          setLine2((prev) => prev || preferred.line2 || "");
        }
        if (!touchedRef.current.city) setCity((prev) => prev || preferred.city);
        if (!touchedRef.current.postalCode) {
          setPostalCode((prev) => prev || preferred.postal_code);
        }
        if (!touchedRef.current.phone && preferred.phone) {
          setPhone((prev) => prev || preferred.phone || "");
        }
      }
    }

    loadProfile();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session?.user));
      setAuthReady(true);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!ready || lines.length === 0) return;
    let cancelled = false;
    const handle = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch("/api/commerce/shipping-quote", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              country: "SI",
              lines: lines.map((line) => ({
                variantId: line.variantId,
                quantity: line.quantity,
              })),
            }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            available?: boolean;
            cents?: number;
            label?: string;
            description?: string;
            error?: string;
          };
          if (cancelled) return;
          if (data.ok && data.available) {
            setDeliveryQuote({
              available: true,
              cents: data.cents ?? 490,
              label: data.label ?? "Pošta Slovenije",
              description:
                data.description ?? "Dostava na naslov po Sloveniji",
            });
          } else {
            setDeliveryQuote({
              available: false,
              cents: 490,
              label: "Pošta Slovenije",
              description: "Dostava na naslov po Sloveniji",
              error: data.error ?? "Dostava trenutno ni na voljo.",
            });
          }
        } catch {
          if (cancelled) return;
          setDeliveryQuote({
            available: false,
            cents: 490,
            label: "Pošta Slovenije",
            description: "Dostava na naslov po Sloveniji",
            error: "Dostave trenutno ni mogoče preveriti.",
          });
        }
      })();
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [ready, lines]);

  useEffect(() => {
    if (!deliveryQuote) return;
    if (deliveryQuote.available && preferDeliveryRef.current) {
      preferDeliveryRef.current = false;
      setFulfillment("delivery");
      return;
    }
    if (fulfillment === "delivery" && !deliveryQuote.available) {
      setFulfillment("pickup");
    }
  }, [fulfillment, deliveryQuote]);

  useEffect(() => {
    if (contactOpen || pickupOpen) return;
    if (!session || session.cartKey === cartKey) return;
    const handle = window.setTimeout(() => {
      void openSessionRef.current?.(cartKeyRef.current);
    }, 500);
    return () => window.clearTimeout(handle);
  }, [session, cartKey, contactOpen, pickupOpen]);

  useEffect(() => {
    const order = ["email", "fullName", "line1", "postalCode", "city"];
    const key = order.find((name) => errors[name]);
    if (!key) return;
    fieldRefs.current[key]?.focus();
  }, [errors]);

  useEffect(() => {
    if (scrollNonce === 0) return;
    const heading = paymentHeadingRef.current;
    if (!heading) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    heading.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
    heading.focus({ preventScroll: true });
  }, [scrollNonce]);

  if (!ready || !catalog.ready) {
    return (
      <main className="checkout-page">
        <p className="checkout-loading">Nalagam košarico…</p>
      </main>
    );
  }

  if (!catalog.authoritative) {
    return (
      <main className="checkout-page checkout-page--empty">
        <div className="checkout-empty">
          <h1 className="checkout-empty-title">Naročila trenutno niso mogoča</h1>
          <p className="checkout-empty-text">
            {catalog.error ??
              "Katalog trenutno ni na voljo. Poskusite znova kasneje."}
          </p>
          <Link href="/kolekcija" className="checkout-empty-link">
            Nazaj na kolekcijo
          </Link>
        </div>
      </main>
    );
  }

  if (lines.length === 0) {
    return (
      <main className="checkout-page checkout-page--empty">
        <div className="checkout-empty">
          <h1 className="checkout-empty-title">Košarica je prazna</h1>
          <p className="checkout-empty-text">
            Dodajte dišavo v košarico, nato nadaljujte na blagajno.
          </p>
          <Link href="/kolekcija" className="checkout-empty-link">
            Raziščite kolekcijo
          </Link>
        </div>
      </main>
    );
  }

  function validateDetails() {
    if (!stripeReady) {
      setFormError("Plačilna povezava še ni aktivna. Poskusite znova kasneje.");
      return false;
    }
    const nextErrors: FieldErrors = {};
    const emailValue = email.trim();
    if (!emailValue) nextErrors.email = "Vnesite e-pošto.";
    else if (!isEmail(emailValue)) nextErrors.email = "Vnesite veljaven e-poštni naslov.";
    const unavailable = lines.find((line) => !line.available);
    if (unavailable) {
      setFormError(unavailable.unavailableReason ?? "Izdelek ni več na voljo.");
      setErrors(nextErrors);
      return false;
    }
    if (fullName.trim().length < 2) nextErrors.fullName = "Vnesite ime in priimek.";
    if (fulfillment === "delivery") {
      if (!line1.trim()) nextErrors.line1 = "Vnesite naslov.";
      if (!city.trim()) nextErrors.city = "Vnesite kraj.";
      if (!postalCode.trim()) nextErrors.postalCode = "Vnesite poštno številko.";
    }
    if (!selectedAvailable) {
      setFormError(
        deliveryQuote?.error ?? "Način prevzema ni na voljo."
      );
      setErrors(nextErrors);
      return false;
    }
    if (!termsAccepted) {
      nextErrors.terms = "Za nadaljevanje sprejmite pogoje poslovanja.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFormError("Preverite označena polja.");
      return false;
    }
    setFormError(null);
    return true;
  }

  function goToConfirmation(orderNumber: string, guestToken: string) {
    const qs = new URLSearchParams({ order: orderNumber, token: guestToken });
    window.location.assign(`/narocilo/potrditev?${qs.toString()}`);
  }

  async function postSession(
    idempotencyKey: string,
    submitted: Array<{ variantId: string; quantity: number }>
  ): Promise<SessionResponse | null> {
    const res = await fetch("/api/checkout/create-session", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        email,
        fullName,
        phone,
        fulfillment,
        billingSameAsShipping: billingSame,
        shippingAddress:
          fulfillment === "delivery"
            ? {
                fullName,
                line1,
                line2,
                city,
                postalCode,
                country: "SI",
                phone,
              }
            : undefined,
        lines: submitted,
        idempotencyKey,
        termsAccepted: true as const,
        termsVersion: CONSUMER_TERMS_VERSION,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as SessionResponse;
    if (!res.ok && data.code !== "CHECKOUT_CONSUMED") {
      // Keep cart lines — explain unavailability instead of deleting items.
      const stockGone =
        data.code === "INSUFFICIENT_STOCK" || data.code === "NO_INVENTORY";
      setFormError(
        stockGone
          ? data.error ??
              "Ta parfum medtem ni več na voljo. Posodobi košarico."
          : (data.error ?? "Blagajne ni bilo mogoče začeti.")
      );
    }
    return data;
  }

  async function openSession(nextCartKey: string): Promise<PaymentSession | null> {
    const seq = ++openSeq.current;
    const submitted = lines.map((line) => ({
      variantId: line.variantId,
      quantity: line.quantity,
    }));
    let idempotencyKey = ensureIdempotencyKey();
    let data = await postSession(idempotencyKey, submitted);
    if (seq !== openSeq.current) return null;
    if (!data) return null;
    if (data.code === "CHECKOUT_CONSUMED") {
      idempotencyKey = rotateIdempotencyKey();
      data = await postSession(idempotencyKey, submitted);
      if (seq !== openSeq.current) return null;
    }
    if (!data || data.error || data.code === "CHECKOUT_CONSUMED") {
      if (data?.error) setFormError(data.error);
      return null;
    }

    if (!data.orderNumber) {
      setFormError("Blagajne ni bilo mogoče začeti.");
      return null;
    }

    const guestToken = data.guestToken || readAccess(data.orderNumber) || "";
    if (data.guestToken) writeAccess(data.orderNumber, data.guestToken);
    saveOrderCartSnapshot(window.localStorage, data.orderNumber, submitted);
    if (seq !== openSeq.current) return null;

    if (data.paymentState === "paid" || data.paymentState === "processing") {
      if (!guestToken) {
        setFormError(
          "Plačilo je v obdelavi. Odprite potrditev iz e-pošte ali osvežite to stran."
        );
        return null;
      }
      goToConfirmation(data.orderNumber, guestToken);
      return null;
    }

    if (!data.clientSecret || !guestToken) {
      setFormError("Plačilnega obrazca ni bilo mogoče pripraviti.");
      return null;
    }

    const next: PaymentSession = {
      clientSecret: data.clientSecret,
      orderNumber: data.orderNumber,
      guestToken,
      cartKey: nextCartKey,
    };
    setSession(next);
    setPaymentError(null);
    return next;
  }
  openSessionRef.current = openSession;

  async function onSubmit(event: FormEvent, api: CheckoutElementsApi | null) {
    event.preventDefault();
    if (submitting || confirming) return;

    const paying = Boolean(session) && !contactOpen && !pickupOpen;
    if (!paying) {
      if (!validateDetails()) return;
      setSubmitting(true);
      setPaymentError(null);
      try {
        const firstAdvance = !session;
        const opened = await openSession(cartKeyRef.current);
        if (!opened) {
          setSubmitting(false);
          return;
        }
        setContactOpen(false);
        setPickupOpen(false);
        if (firstAdvance) setScrollNonce((nonce) => nonce + 1);
      } catch {
        setFormError("Omrežna napaka. Poskusite znova.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!api?.ready || !api.emailReady || !api.sessionAmount || !session) return;
    setSubmitting(true);
    setConfirming(true);
    setPaymentError(null);
    try {
      const confirmed = await api.confirm(email.trim());
      if (!confirmed.ok) {
        setPaymentError(confirmed.message);
        setConfirming(false);
        setSubmitting(false);
        return;
      }
      goToConfirmation(session.orderNumber, session.guestToken);
    } catch {
      setFormError("Omrežna napaka. Poskusite znova.");
      setConfirming(false);
      setSubmitting(false);
    }
  }

  function renderCheckout(api: CheckoutElementsApi | null) {
    const editing = Boolean(session) && (contactOpen || pickupOpen);
    const paying = Boolean(session) && !contactOpen && !pickupOpen;
    const verifiedTotal = api?.sessionAmount ?? api?.totalLabel ?? null;
    const payLabel = confirming
      ? "Obdelujemo plačilo …"
      : editing || !session
        ? session
          ? "Shrani in nadaljuj"
          : "Nadaljuj na plačilo"
        : verifiedTotal
          ? `Naroči z obveznostjo plačila · ${verifiedTotal}`
          : "Naroči z obveznostjo plačila";
    const pickupPrice =
      fulfillment === "pickup"
        ? "Brezplačno"
        : !deliveryAvailable
          ? "—"
          : shippingCents === 0
            ? "Brezplačno"
            : formatEurFromCents(shippingCents);
    const pickupDetail =
      fulfillment === "delivery"
        ? [line1, postalCode, city].map((part) => part.trim()).filter(Boolean).join(", ")
        : selectedDescription;

    const displayTotal = verifiedTotal ?? formatEurFromCents(totalCents);

    const payDisabled =
      submitting ||
      confirming ||
      !stripeReady ||
      !totalsSynced ||
      !termsAccepted ||
      lines.some((line) => !line.available) ||
      (paying && (!api?.ready || !api.emailReady || !verifiedTotal));

    const orderLines = (
      <ul className="checkout-items">
        {lines.map((line) => (
          <li key={line.variantId} className="checkout-item">
            <div className="checkout-item-media">
              {line.imageSrc ? (
                <CatalogImage
                  src={line.imageSrc}
                  alt=""
                  width={104}
                  height={144}
                  sizes="104px"
                />
              ) : null}
            </div>
            <div className="checkout-item-copy">
              <p className="checkout-item-brand">{line.brand}</p>
              <p className="checkout-item-name">{line.name}</p>
              <p className="checkout-item-meta">
                {line.volumeLabel
                  ? `${line.volumeLabel} × ${line.quantity}`
                  : `× ${line.quantity}`}
              </p>
              {!line.available && line.unavailableReason ? (
                <p className="checkout-field-error">{line.unavailableReason}</p>
              ) : null}
            </div>
            <p className="checkout-item-total">
              {formatEurFromCents(line.lineCents)}
            </p>
          </li>
        ))}
      </ul>
    );

    const vatPreview =
      fulfillment === "pickup" || deliveryAvailable
        ? breakdownInclusiveGross({
            subtotalCents,
            shippingCents,
          })
        : null;

    const orderTotals = (
      <div className="checkout-totals">
        <div className="checkout-total-line">
          <span>Znesek izdelkov</span>
          <span>{formatEurFromCents(subtotalCents)}</span>
        </div>
        <div className="checkout-total-line">
          <span>{fulfillment === "pickup" ? "Osebni prevzem" : "Dostava"}</span>
          <span>
            {fulfillment === "pickup" || deliveryAvailable
              ? shippingCents === 0
                ? "0 €"
                : formatEurFromCents(shippingCents)
              : "—"}
          </span>
        </div>
        <div className="checkout-total-final">
          <span>Skupaj</span>
          <span>{displayTotal}</span>
        </div>
        {vatPreview && vatPreview.grossCents > 0 ? (
          <div className="checkout-total-line checkout-total-line--vat">
            <span>{vatIncludedLabel(vatPreview.rateBps)}</span>
            <span>{formatEurFromCents(vatPreview.vatIncludedCents)}</span>
          </div>
        ) : null}
      </div>
    );

    return (
    <main className="checkout-page">
      <header className="checkout-topbar">
        <Link href="/" className="checkout-logo">
          FORTIS
        </Link>
        <Link href="/kolekcija" className="checkout-back-cart">
          Nazaj na kolekcijo
        </Link>
      </header>

      <div className="checkout-split">
        <section className="checkout-main">
          <div className="checkout-main-inner">
            <p className="checkout-eyebrow">Zaključek nakupa</p>
            <h1 className="checkout-title">Blagajna</h1>
            <p className="checkout-lead">Nakup zaključite tudi brez računa.</p>
            {testMode ? (
              <p className="checkout-test-note" role="status">
                <span className="checkout-test-dot" aria-hidden="true" />
                Testno plačilo — znesek ne bo zaračunan.
              </p>
            ) : null}
            {!stripeReady ? (
              <div className="shop-banner shop-banner--error" role="status">
                Plačilna povezava še ni aktivna.
              </div>
            ) : null}
            {cancelled ? (
              <div className="shop-banner" role="status">
                Plačilo je bilo preklicano. Košarica je ohranjena — lahko
                poskusite znova.
              </div>
            ) : null}
            {formError ? (
              <div className="shop-banner shop-banner--error" role="alert">
                {formError}
              </div>
            ) : null}

            <div className="checkout-summary-mobile">
              <button
                type="button"
                className="checkout-summary-mobile-toggle"
                aria-expanded={summaryOpen}
                aria-controls="checkout-summary-mobile-panel"
                onClick={() => setSummaryOpen((open) => !open)}
              >
                <span className="checkout-summary-mobile-title">
                  Vaše naročilo
                </span>
                <span className="checkout-summary-mobile-end">
                  <span className="checkout-summary-mobile-total">
                    {displayTotal}
                  </span>
                  <ChevronDown
                    className={`checkout-section-chevron${summaryOpen ? " checkout-section-chevron--open" : ""}`}
                    aria-hidden="true"
                    size={20}
                    strokeWidth={1.5}
                  />
                </span>
              </button>
              <div
                id="checkout-summary-mobile-panel"
                className="checkout-summary-mobile-panel"
                hidden={!summaryOpen}
              >
                {orderLines}
                {orderTotals}
              </div>
            </div>

            <form
              id="checkout-form"
              className="checkout-form"
              onSubmit={(event) => onSubmit(event, api)}
              noValidate
            >
              <div className="checkout-section">
                <SectionToggle
                  title="Kontakt"
                  open={contactOpen}
                  controls="checkout-contact-panel"
                  onToggle={() => setContactOpen((open) => !open)}
                  summary={`${fullName.trim()} · ${email.trim()}`}
                />
                {contactOpen && authReady && !signedIn ? (
                  <Link
                    href={`/prijava?next=${encodeURIComponent("/checkout")}`}
                    className="checkout-login-link"
                  >
                    Prijava
                  </Link>
                ) : null}

                <div id="checkout-contact-panel" className="checkout-section-panel" hidden={!contactOpen}>
                <div className="checkout-field">
                  <label className="checkout-label" htmlFor="checkout-email">
                    E-pošta
                  </label>
                  <input
                    ref={(node) => {
                      fieldRefs.current.email = node;
                    }}
                    id="checkout-email"
                    className="checkout-input"
                    type="email"
                    name="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      touchedRef.current.email = true;
                      setEmail(e.target.value);
                    }}
                    required
                    disabled={submitting}
                  />
                  {errors.email ? (
                    <p className="checkout-field-error">{errors.email}</p>
                  ) : null}
                </div>

                <div className="checkout-field">
                  <label className="checkout-label" htmlFor="checkout-name">
                    Ime in priimek
                  </label>
                  <input
                    ref={(node) => {
                      fieldRefs.current.fullName = node;
                    }}
                    id="checkout-name"
                    className="checkout-input"
                    type="text"
                    name="name"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => {
                      touchedRef.current.fullName = true;
                      setFullName(e.target.value);
                    }}
                    required
                    disabled={submitting}
                  />
                  {errors.fullName ? (
                    <p className="checkout-field-error">{errors.fullName}</p>
                  ) : null}
                </div>
                </div>
              </div>

              <div className="checkout-section">
                <SectionToggle
                  title="Način prevzema"
                  open={pickupOpen}
                  controls="checkout-pickup-panel"
                  onToggle={() => setPickupOpen((open) => !open)}
                  summary={
                    <>
                      <span className="checkout-section-summary-line">
                        {selectedLabel} · {pickupPrice}
                      </span>
                      {pickupDetail ? (
                        <span className="checkout-section-summary-line">{pickupDetail}</span>
                      ) : null}
                    </>
                  }
                />
                <div id="checkout-pickup-panel" className="checkout-section-panel" hidden={!pickupOpen}>

                <div className="checkout-method-list" role="radiogroup" aria-label="Način prevzema">
                <label
                  className={`checkout-method${fulfillment === "pickup" ? " checkout-method--selected" : ""}`}
                >
                  <input
                    type="radio"
                    name="fulfillment"
                    value="pickup"
                    checked={fulfillment === "pickup"}
                    onChange={() => setFulfillment("pickup")}
                    disabled={submitting}
                  />
                  <Store
                    className="checkout-method-icon"
                    size={22}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span className="checkout-method-copy">
                    <span className="checkout-method-title">Osebni prevzem</span>
                    <span className="checkout-method-desc">
                      {pickup.description}
                    </span>
                  </span>
                  <span className="checkout-method-aside">
                    <span className="checkout-method-price">Brezplačno</span>
                    <span className="checkout-method-radio" aria-hidden="true" />
                  </span>
                </label>

                <label
                  className={`checkout-method${
                    fulfillment === "delivery" && deliveryAvailable
                      ? " checkout-method--selected"
                      : ""
                  }${!deliveryAvailable ? " checkout-method--disabled" : ""}`}
                >
                  <input
                    type="radio"
                    name="fulfillment"
                    value="delivery"
                    checked={fulfillment === "delivery" && deliveryAvailable}
                    onChange={() => {
                      if (deliveryAvailable) setFulfillment("delivery");
                    }}
                    disabled={submitting || !deliveryAvailable}
                  />
                  <Truck
                    className="checkout-method-icon"
                    size={22}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span className="checkout-method-copy">
                    <span className="checkout-method-title">Pošta Slovenije</span>
                    <span className="checkout-method-desc">
                      {deliveryAvailable
                        ? deliveryQuote?.description ??
                          "Dostava na naslov po Sloveniji"
                        : "Dostava bo na voljo kmalu."}
                    </span>
                  </span>
                  <span className="checkout-method-aside">
                    <span className="checkout-method-price">
                      {deliveryAvailable
                        ? formatEurFromCents(deliveryQuote?.cents ?? 490)
                        : "—"}
                    </span>
                    <span className="checkout-method-radio" aria-hidden="true" />
                  </span>
                </label>
                </div>

              {fulfillment === "delivery" && deliveryAvailable ? (
                <div className="checkout-address">
                  <h3 className="checkout-section-title checkout-address-title">Naslov za dostavo</h3>
                  {savedAddresses.length > 1 ? (
                    <div className="checkout-field">
                      <label className="checkout-label" htmlFor="checkout-saved-address">
                        Shranjen naslov
                      </label>
                      <select
                        id="checkout-saved-address"
                        className="checkout-input"
                        value={selectedAddressId}
                        disabled={submitting}
                        onChange={(e) => {
                          const id = e.target.value;
                          setSelectedAddressId(id);
                          const addr = savedAddresses.find((a) => a.id === id);
                          if (!addr) return;
                          setFullName(addr.full_name);
                          setLine1(addr.line1);
                          setLine2(addr.line2 ?? "");
                          setCity(addr.city);
                          setPostalCode(addr.postal_code);
                          if (addr.phone) setPhone(addr.phone);
                          touchedRef.current.fullName = true;
                          touchedRef.current.line1 = true;
                          touchedRef.current.line2 = true;
                          touchedRef.current.city = true;
                          touchedRef.current.postalCode = true;
                          if (addr.phone) touchedRef.current.phone = true;
                        }}
                      >
                        {savedAddresses.map((addr) => (
                          <option key={addr.id} value={addr.id}>
                            {addr.line1}, {addr.postal_code} {addr.city}
                            {addr.is_default ? " (privzeto)" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                  <div className="checkout-field">
                    <label className="checkout-label" htmlFor="checkout-line1">
                      Ulica in hišna številka
                    </label>
                    <input
                      ref={(node) => {
                        fieldRefs.current.line1 = node;
                      }}
                      id="checkout-line1"
                      className="checkout-input"
                      autoComplete="shipping address-line1"
                      value={line1}
                      onChange={(e) => {
                        touchedRef.current.line1 = true;
                        setLine1(e.target.value);
                      }}
                      disabled={submitting}
                    />
                    {errors.line1 ? (
                      <p className="checkout-field-error">{errors.line1}</p>
                    ) : null}
                  </div>
                  <div className="checkout-field-row">
                    <div className="checkout-field">
                      <label
                        className="checkout-label"
                        htmlFor="checkout-postal"
                      >
                        Poštna številka
                      </label>
                      <input
                        ref={(node) => {
                          fieldRefs.current.postalCode = node;
                        }}
                        id="checkout-postal"
                        className="checkout-input"
                        autoComplete="shipping postal-code"
                        value={postalCode}
                        onChange={(e) => {
                          touchedRef.current.postalCode = true;
                          setPostalCode(e.target.value);
                        }}
                        disabled={submitting}
                      />
                      {errors.postalCode ? (
                        <p className="checkout-field-error">
                          {errors.postalCode}
                        </p>
                      ) : null}
                    </div>
                    <div className="checkout-field">
                      <label className="checkout-label" htmlFor="checkout-city">
                        Kraj
                      </label>
                      <input
                        ref={(node) => {
                          fieldRefs.current.city = node;
                        }}
                        id="checkout-city"
                        className="checkout-input"
                        autoComplete="shipping address-level2"
                        value={city}
                        onChange={(e) => {
                          touchedRef.current.city = true;
                          setCity(e.target.value);
                        }}
                        disabled={submitting}
                      />
                      {errors.city ? (
                        <p className="checkout-field-error">{errors.city}</p>
                      ) : null}
                    </div>
                  </div>
                  <input type="hidden" name="country" value="SI" autoComplete="shipping country" />
                  <div className="checkout-field">
                    <label className="checkout-label" htmlFor="checkout-phone">
                      Telefon{" "}
                      <span className="checkout-optional">(neobvezno)</span>
                    </label>
                    <input
                      id="checkout-phone"
                      className="checkout-input"
                      type="tel"
                      name="phone"
                      autoComplete="shipping tel"
                      value={phone}
                      onChange={(e) => {
                        touchedRef.current.phone = true;
                        setPhone(e.target.value);
                      }}
                      disabled={submitting}
                    />
                  </div>
                  <label className="checkout-check">
                    <input
                      type="checkbox"
                      checked={billingSame}
                      onChange={(e) => setBillingSame(e.target.checked)}
                      disabled={submitting}
                    />
                    Račun na isti naslov
                  </label>
                </div>
              ) : null}
                </div>
              </div>

              <div className="checkout-section checkout-payment-section" id="placilo">
                <h2
                  ref={paymentHeadingRef}
                  tabIndex={-1}
                  className="sr-only"
                >
                  Plačilo
                </h2>
                {!api ? null : api.mountError ? (
                  <p className="checkout-field-error" role="alert">
                    {api.mountError}
                  </p>
                ) : !api.ready ? (
                  <p className="checkout-payment-hint" role="status">
                    Pripravljam plačilo …
                  </p>
                ) : (
                  api.element
                )}
                {paymentError ? (
                  <p className="checkout-field-error" role="alert">
                    {paymentError}
                  </p>
                ) : null}
                <label className="checkout-terms">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => {
                      setTermsAccepted(e.target.checked);
                      setErrors((prev) => {
                        if (!prev.terms) return prev;
                        const next = { ...prev };
                        delete next.terms;
                        return next;
                      });
                    }}
                  />
                  <span>
                    Prebral/a sem in sprejemam{" "}
                    <Link href={CONSUMER_TERMS_PATH} target="_blank">
                      pogoje poslovanja
                    </Link>{" "}
                    (različica {CONSUMER_TERMS_VERSION}), vključno z
                    informacijami o{" "}
                    <Link href={DELIVERY_INFO_PATH} target="_blank">
                      dostavi in plačilih
                    </Link>
                    ,{" "}
                    <Link href={RETURNS_INFO_PATH} target="_blank">
                      vračilih
                    </Link>{" "}
                    in{" "}
                    <Link href={WITHDRAWAL_PATH} target="_blank">
                      odstopu od pogodbe
                    </Link>
                    .
                  </span>
                </label>
                {errors.terms ? (
                  <p className="checkout-field-error" role="alert">
                    {errors.terms}
                  </p>
                ) : null}
                <div className="checkout-pay-mobile">
                  <button
                    type="submit"
                    className="checkout-pay-btn btn-commerce-primary"
                    disabled={payDisabled}
                    aria-busy={
                      submitting ||
                      confirming ||
                      Boolean(paying && api && !api.emailReady)
                    }
                  >
                    <span>{payLabel}</span>
                    <span className="checkout-pay-arrow" aria-hidden="true">
                      →
                    </span>
                  </button>
                  <p className="checkout-secure">
                    <Lock size={14} strokeWidth={1.5} aria-hidden="true" />
                    Varno plačilo preko Stripe.
                  </p>
                  <p className="privacy-notice checkout-privacy-notice">
                    Podatke na blagajni uporabimo za izvedbo naročila in plačila.{" "}
                    <a href="/politika-zasebnosti">Politika zasebnosti</a>
                    {" · "}
                    <a href="/piskotki">Piškotki</a>. To ni marketinško soglasje.
                  </p>
                </div>
              </div>
            </form>
          </div>
        </section>

        <aside className="checkout-summary" aria-labelledby="checkout-order-title">
          <div className="checkout-summary-inner">
            <p className="checkout-eyebrow">Vaš izbor</p>
            <h2 id="checkout-order-title" className="checkout-summary-title">
              Vaše naročilo
            </h2>

            {orderLines}
            {orderTotals}

            <button
              type="button"
              className="checkout-pay-btn btn-commerce-primary checkout-pay-btn--desktop"
              disabled={payDisabled}
              aria-busy={
                submitting ||
                confirming ||
                Boolean(paying && api && !api.emailReady)
              }
              onClick={() => {
                const form = document.getElementById(
                  "checkout-form"
                ) as HTMLFormElement | null;
                form?.requestSubmit();
              }}
            >
              <span>{payLabel}</span>
              <span className="checkout-pay-arrow" aria-hidden="true">
                →
              </span>
            </button>
            <p className="checkout-secure checkout-secure--desktop">
              <Lock size={14} strokeWidth={1.5} aria-hidden="true" />
              Varno plačilo preko Stripe.
            </p>
            <p className="privacy-notice checkout-privacy-notice checkout-privacy-notice--desktop">
              Podatke na blagajni uporabimo za izvedbo naročila in plačila.{" "}
              <a href="/politika-zasebnosti">Politika zasebnosti</a>
              {" · "}
              <a href="/piskotki">Piškotki</a>. To ni marketinško soglasje.
            </p>
          </div>
        </aside>
      </div>
    </main>
    );
  }

  if (session?.clientSecret) {
    return (
      <CheckoutElementsHost
        key={session.clientSecret}
        clientSecret={session.clientSecret}
        email={email.trim()}
        commitEmail={!contactOpen && !pickupOpen}
        onEmailSync={(result) => {
          if (result.ok) return;
          setContactOpen(true);
          setFormError(result.message ?? "E-pošte ni bilo mogoče posodobiti. Poskusite znova.");
        }}
      >
        {renderCheckout}
      </CheckoutElementsHost>
    );
  }

  return renderCheckout(null);
}
