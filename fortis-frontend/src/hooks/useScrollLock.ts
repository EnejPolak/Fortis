"use client";

import { useEffect, useRef, type RefObject } from "react";

const SCROLL_KEYS = [
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  "Space",
] as const;

type LenisLike = { stop?: () => void; start?: () => void };

function getLenis(): LenisLike | null {
  if (typeof window === "undefined") return null;
  return (
    (window as unknown as { __fortisLenis?: LenisLike | null }).__fortisLenis ??
    null
  );
}

function isNodeInside(root: Element | null, target: EventTarget | null): boolean {
  return Boolean(
    root && target instanceof Node && root.contains(target)
  );
}

/**
 * Locks background page scroll while allowing wheel/touch/keyboard scroll
 * inside `allowRef` (e.g. cart drawer). Uses position:fixed for iOS Safari.
 * Restores page scroll on unlock / unmount.
 */
export function useScrollLock(
  isLocked: boolean,
  allowRef?: RefObject<HTMLElement | null>
) {
  const savedScrollYRef = useRef(0);

  useEffect(() => {
    if (!isLocked) return;

    const scrollY = typeof window !== "undefined" ? window.scrollY : 0;
    savedScrollYRef.current = scrollY;
    const lenis = getLenis();
    lenis?.stop?.();

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = "100%";

    const preventScroll = (e: Event) => {
      if (isNodeInside(allowRef?.current ?? null, e.target)) return;
      e.preventDefault();
    };

    const blockKeys = (e: KeyboardEvent) => {
      if (!SCROLL_KEYS.includes(e.code as (typeof SCROLL_KEYS)[number])) return;
      if (isNodeInside(allowRef?.current ?? null, e.target)) return;
      e.preventDefault();
    };

    window.addEventListener("wheel", preventScroll, { passive: false });
    window.addEventListener("touchmove", preventScroll, { passive: false });
    window.addEventListener("keydown", blockKeys, { passive: false });

    return () => {
      window.removeEventListener("wheel", preventScroll);
      window.removeEventListener("touchmove", preventScroll);
      window.removeEventListener("keydown", blockKeys);

      document.body.style.overflow = "";
      document.documentElement.style.overflow = "";
      document.body.style.position = "";
      document.body.style.top = "";
      document.body.style.width = "";

      lenis?.start?.();

      const y = savedScrollYRef.current;
      if (typeof window !== "undefined" && y !== undefined) {
        window.scrollTo(0, y);
      }
    };
  }, [isLocked, allowRef]);
}
