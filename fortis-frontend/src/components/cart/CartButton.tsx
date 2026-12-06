"use client";

import { useEffect, useRef, useState } from "react";
import { ShoppingBag } from "lucide-react";
import { useCart } from "@/components/cart/CartProvider";
import { NAVBAR_BAG_WOBBLE_EVENT } from "@/components/navbar/navbar-visibility";

function cartAriaLabel(count: number): string {
  if (count <= 0) return "Košarica";
  if (count === 1) return "Košarica, 1 izdelek";
  if (count === 2) return "Košarica, 2 izdelka";
  if (count === 3 || count === 4) return `Košarica, ${count} izdelki`;
  return `Košarica, ${count} izdelkov`;
}

function formatCartCount(count: number): string {
  if (count > 99) return "99+";
  return String(count);
}

export function CartButton() {
  const { itemCount, openCart, ready } = useCart();
  const [wobble, setWobble] = useState(false);
  const frameRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  // Wobble is driven by AddToCartFeedback after the navbar is revealed /
  // fly-to-bag lands — not by raw addSuccessVersion (which fires before reveal).
  useEffect(() => {
    const clearPending = () => {
      if (frameRef.current != null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      if (timerRef.current != null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const onWobble = () => {
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      if (reduced) return;

      clearPending();
      setWobble(false);
      frameRef.current = window.requestAnimationFrame(() => {
        setWobble(true);
      });
      timerRef.current = window.setTimeout(() => setWobble(false), 450);
    };

    window.addEventListener(NAVBAR_BAG_WOBBLE_EVENT, onWobble);
    return () => {
      window.removeEventListener(NAVBAR_BAG_WOBBLE_EVENT, onWobble);
      clearPending();
    };
  }, []);

  const showCount = ready && itemCount > 0;

  return (
    <button
      type="button"
      className="navbar-icon-btn navbar-cart-btn"
      onClick={openCart}
      aria-label={cartAriaLabel(itemCount)}
      data-tooltip="Košarica"
    >
      <span
        className={`navbar-bag${wobble ? " navbar-bag--wobble" : ""}`}
        aria-hidden="true"
      >
        <ShoppingBag
          className="navbar-bag-svg"
          size={27}
          strokeWidth={1.5}
        />
        {showCount ? (
          <span className="navbar-bag-count">{formatCartCount(itemCount)}</span>
        ) : null}
      </span>
    </button>
  );
}
