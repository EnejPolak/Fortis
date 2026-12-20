"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import {
  clearNavbarForceShow,
  dispatchBagWobble,
  isNavbarScrollHidden,
  NAVBAR_REVEAL_MS,
  pinNavbarVisible,
} from "@/components/navbar/navbar-visibility";
import { unitCountLabel } from "@/lib/sl-plural";

/** Keep navbar pinned briefly after a successful add (fly + bag feedback). */
const CONFIRM_PIN_MS = 2800;
const FLIGHT_MS = 550;

type FlightSpec = {
  imageSrc: string;
  sourceEl: HTMLElement | null;
};

type SuccessPayload = {
  lineQuantity: number;
  /** Total cart units after add. */
  itemCount: number;
  imageSrc?: string | null;
  sourceEl?: HTMLElement | null;
};

type AddToCartFeedbackValue = {
  notifySuccess: (payload: SuccessPayload) => void;
};

const AddToCartFeedbackContext = createContext<AddToCartFeedbackValue | null>(
  null
);

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function bagTargetRect(): DOMRect | null {
  const el = document.querySelector(".navbar-cart-btn .navbar-bag");
  if (!(el instanceof HTMLElement)) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return rect;
}

function waitForNavbarReveal(wasHidden: boolean): Promise<void> {
  if (!wasHidden || prefersReducedMotion()) return Promise.resolve();

  return new Promise((resolve) => {
    const target = document.querySelector(".navbar-menu-right");
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(fallback);
      target?.removeEventListener("transitionend", onEnd);
      resolve();
    };
    const onEnd = (event: Event) => {
      if (!(event instanceof TransitionEvent)) return;
      if (
        event.propertyName !== "transform" &&
        event.propertyName !== "opacity"
      ) {
        return;
      }
      finish();
    };
    const fallback = window.setTimeout(finish, NAVBAR_REVEAL_MS + 40);
    if (target) {
      target.addEventListener("transitionend", onEnd);
    }
  });
}

export function AddToCartFeedbackProvider({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();
  const liveId = useId();
  const [announce, setAnnounce] = useState("");
  const announceTimer = useRef<number | null>(null);
  const flightsRef = useRef<HTMLElement[]>([]);
  const seqRef = useRef(0);
  const pendingTimersRef = useRef<number[]>([]);
  const pendingRafRef = useRef<number[]>([]);

  const clearFlights = useCallback(() => {
    for (const node of flightsRef.current) {
      node.remove();
    }
    flightsRef.current = [];
  }, []);

  const clearPending = useCallback(() => {
    for (const id of pendingTimersRef.current) window.clearTimeout(id);
    pendingTimersRef.current = [];
    for (const id of pendingRafRef.current) window.cancelAnimationFrame(id);
    pendingRafRef.current = [];
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      pendingTimersRef.current = pendingTimersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    pendingTimersRef.current.push(id);
    return id;
  }, []);

  const [announcePath, setAnnouncePath] = useState(pathname);
  if (announcePath !== pathname) {
    setAnnouncePath(pathname);
    setAnnounce("");
  }

  useEffect(() => {
    seqRef.current += 1;
    clearPending();
    clearFlights();
    clearNavbarForceShow();
    if (announceTimer.current) window.clearTimeout(announceTimer.current);
  }, [pathname, clearFlights, clearPending]);

  useEffect(() => {
    return () => {
      seqRef.current += 1;
      clearPending();
      clearFlights();
      clearNavbarForceShow();
      if (announceTimer.current) window.clearTimeout(announceTimer.current);
    };
  }, [clearFlights, clearPending]);

  const playFlight = useCallback(
    (spec: FlightSpec, seq: number): Promise<boolean> => {
      if (prefersReducedMotion()) return Promise.resolve(false);
      if (!spec.imageSrc || !spec.sourceEl) return Promise.resolve(false);
      if (seq !== seqRef.current) return Promise.resolve(false);

      const from = spec.sourceEl.getBoundingClientRect();
      const to = bagTargetRect();
      if (!to) return Promise.resolve(false);
      if (from.width <= 0 || from.height <= 0) return Promise.resolve(false);

      const vh = window.innerHeight;
      const vw = window.innerWidth;
      if (from.bottom < 0 || from.top > vh || from.right < 0 || from.left > vw) {
        return Promise.resolve(false);
      }

      const clone = document.createElement("img");
      clone.src = spec.imageSrc;
      clone.alt = "";
      clone.setAttribute("aria-hidden", "true");
      clone.className = "add-fly-clone";
      const size = Math.min(
        72,
        Math.max(40, Math.min(from.width, from.height) * 0.35)
      );
      const startX = from.left + from.width / 2 - size / 2;
      const startY = from.top + from.height / 2 - size / 2;
      const endX = to.left + to.width / 2 - size / 2;
      const endY = to.top + to.height / 2 - size / 2;

      Object.assign(clone.style, {
        position: "fixed",
        left: `${startX}px`,
        top: `${startY}px`,
        width: `${size}px`,
        height: `${size}px`,
        objectFit: "contain",
        zIndex: "90",
        pointerEvents: "none",
        margin: "0",
        opacity: "0.95",
        transform: "scale(1)",
        transition:
          "left 0.55s cubic-bezier(0.22, 1, 0.36, 1), top 0.55s cubic-bezier(0.22, 1, 0.36, 1), transform 0.55s ease, opacity 0.55s ease",
      } as CSSStyleDeclaration);

      document.body.appendChild(clone);
      flightsRef.current.push(clone);

      return new Promise((resolve) => {
        let settled = false;
        const done = (flew: boolean) => {
          if (settled) return;
          settled = true;
          clone.remove();
          flightsRef.current = flightsRef.current.filter((n) => n !== clone);
          resolve(flew && seq === seqRef.current);
        };

        const raf = window.requestAnimationFrame(() => {
          if (seq !== seqRef.current) {
            done(false);
            return;
          }
          clone.style.left = `${endX}px`;
          clone.style.top = `${endY}px`;
          clone.style.transform = "scale(0.25)";
          clone.style.opacity = "0";
        });
        pendingRafRef.current.push(raf);

        clone.addEventListener(
          "transitionend",
          () => done(true),
          { once: true }
        );
        scheduleTimeout(() => done(true), FLIGHT_MS + 150);
      });
    },
    [scheduleTimeout]
  );

  const notifySuccess = useCallback(
    (payload: SuccessPayload) => {
      const seq = ++seqRef.current;
      clearPending();
      clearFlights();

      // Screen-reader only — no visible toast overlay.
      setAnnounce(
        `Dodano v košarico. V košarici: ${unitCountLabel(payload.itemCount)}.`
      );
      if (announceTimer.current) window.clearTimeout(announceTimer.current);
      announceTimer.current = window.setTimeout(() => {
        if (seq === seqRef.current) setAnnounce("");
      }, CONFIRM_PIN_MS);

      const wasHidden = isNavbarScrollHidden();
      pinNavbarVisible(CONFIRM_PIN_MS);

      const runSequence = async () => {
        await waitForNavbarReveal(wasHidden);
        if (seq !== seqRef.current) return;

        if (prefersReducedMotion()) return;

        await playFlight(
          {
            imageSrc: payload.imageSrc ?? "",
            sourceEl: payload.sourceEl ?? null,
          },
          seq
        );
        if (seq !== seqRef.current) return;

        dispatchBagWobble();
      };

      void runSequence();
    },
    [clearFlights, clearPending, playFlight]
  );

  return (
    <AddToCartFeedbackContext.Provider value={{ notifySuccess }}>
      {children}
      <div id={liveId} className="sr-only" role="status" aria-live="polite">
        {announce}
      </div>
    </AddToCartFeedbackContext.Provider>
  );
}

export function useAddToCartFeedback() {
  const ctx = useContext(AddToCartFeedbackContext);
  if (!ctx) {
    return {
      notifySuccess: () => {
        /* optional when provider missing */
      },
    };
  }
  return ctx;
}
