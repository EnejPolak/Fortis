"use client";

import { useEffect, useState } from "react";

export type VisualViewportInset = {
  /** Pixels obscured at the bottom (keyboard / browser chrome). */
  bottomInset: number;
  /** Visible viewport height in CSS px. */
  height: number;
};

/**
 * Tracks visualViewport so overlays can sit above the iOS keyboard.
 * Falls back to layout viewport when visualViewport is unavailable.
 */
export function useVisualViewportInset(enabled: boolean): VisualViewportInset {
  const [inset, setInset] = useState<VisualViewportInset>(() => ({
    bottomInset: 0,
    height: typeof window !== "undefined" ? window.innerHeight : 0,
  }));

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const update = () => {
      const vv = window.visualViewport;
      if (!vv) {
        setInset({ bottomInset: 0, height: window.innerHeight });
        return;
      }
      const bottomInset = Math.max(
        0,
        window.innerHeight - (vv.height + vv.offsetTop)
      );
      setInset({ bottomInset, height: vv.height });
    };

    update();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [enabled]);

  return inset;
}

export function isCoarsePointerMobile(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(max-width: 768px), (hover: none) and (pointer: coarse)").matches;
}
