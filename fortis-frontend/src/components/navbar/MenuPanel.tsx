"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";

type MenuPhase = "closed" | "opening" | "open" | "closing";

interface MenuPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function MenuPanel({ isOpen, onClose }: MenuPanelProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const generationRef = useRef(0);
  const [phase, setPhase] = useState<MenuPhase>("closed");
  const mounted = phase !== "closed";

  // Map controlled isOpen → phase machine.
  useEffect(() => {
    generationRef.current += 1;
    if (isOpen) {
      setPhase((prev) => (prev === "open" ? "open" : "opening"));
    } else {
      setPhase((prev) => (prev === "closed" ? "closed" : "closing"));
    }
  }, [isOpen]);

  // Scroll lock while menu DOM is present.
  useEffect(() => {
    if (!mounted) return;
    const lenis =
      typeof window !== "undefined"
        ? (
            window as unknown as {
              __fortisLenis?: { stop?: () => void; start?: () => void };
            }
          ).__fortisLenis
        : null;
    const preventScroll = (event: Event) => {
      event.preventDefault();
    };
    const preventKeys = (event: KeyboardEvent) => {
      if (
        [
          "ArrowUp",
          "ArrowDown",
          "PageUp",
          "PageDown",
          "Home",
          "End",
          "Space",
        ].includes(event.code)
      ) {
        event.preventDefault();
      }
    };

    lenis?.stop?.();
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    window.addEventListener("wheel", preventScroll, { passive: false });
    window.addEventListener("touchmove", preventScroll, { passive: false });
    window.addEventListener("keydown", preventKeys, { passive: false });

    return () => {
      lenis?.start?.();
      document.body.style.overflow = "";
      document.documentElement.style.overflow = "";
      window.removeEventListener("wheel", preventScroll);
      window.removeEventListener("touchmove", preventScroll);
      window.removeEventListener("keydown", preventKeys);
    };
  }, [mounted]);

  // Create timeline once per mount cycle; destroy only when unmounted.
  useEffect(() => {
    if (!mounted || !menuRef.current) return;

    const reduced = prefersReducedMotion();
    const generationAtMount = generationRef.current;

    const ctx = gsap.context(() => {
      if (backdropRef.current) {
        gsap.set(backdropRef.current, { opacity: 0, pointerEvents: "none" });
      }

      const timeline = gsap.timeline({
        paused: true,
        onComplete: () => {
          if (generationRef.current !== generationAtMount && isOpen === false) {
            return;
          }
          setPhase((prev) => (prev === "closing" ? prev : "open"));
        },
        onReverseComplete: () => {
          if (generationRef.current !== generationAtMount && isOpen) {
            return;
          }
          setPhase("closed");
        },
      });

      if (backdropRef.current) {
        timeline.set(backdropRef.current, { pointerEvents: "auto" }, 0);
        timeline.to(
          backdropRef.current,
          {
            duration: reduced ? 0.01 : 0.25,
            opacity: 1,
            ease: "power2.out",
          },
          0
        );
      }

      timeline.to(
        ".cg-menu-row",
        {
          duration: reduced ? 0.01 : 1.9,
          left: "0%",
          ease: "power4.out",
          stagger: reduced ? 0 : 0.12,
        },
        0
      );

      timelineRef.current = timeline;
      timeline.timeScale(1).play(0);
    }, menuRef);

    return () => {
      ctx.revert();
      timelineRef.current = null;
    };
    // Intentionally only when mounted flips true→false.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  // Handle close / reopen against the live timeline.
  useEffect(() => {
    const timeline = timelineRef.current;
    if (!timeline) {
      if (phase === "closing") setPhase("closed");
      return;
    }

    const generation = generationRef.current;
    const reduced = prefersReducedMotion();

    if (phase === "opening") {
      timeline.eventCallback("onComplete", () => {
        if (generationRef.current !== generation) return;
        setPhase("open");
      });
      timeline.timeScale(1).play();
      return;
    }

    if (phase === "closing") {
      if (reduced) {
        timeline.pause(0);
        setPhase("closed");
        return;
      }
      timeline.eventCallback("onReverseComplete", () => {
        if (generationRef.current !== generation) return;
        setPhase("closed");
      });
      timeline.timeScale(1.45).reverse();
    }
  }, [phase]);

  useEffect(() => {
    if (phase === "opening" || phase === "open") {
      window.dispatchEvent(new CustomEvent("fortis:menu-opened"));
    }
  }, [phase]);

  if (!mounted) return null;

  const interactive = phase === "open" || phase === "opening";

  return (
    <>
      <div
        ref={backdropRef}
        className={`cg-menu-backdrop${interactive ? " cg-menu-backdrop--active" : ""}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        id="cg-menu"
        ref={menuRef}
        className={`cg-menu cg-menu--${phase}${interactive ? " cg-menu-open" : ""}`}
        aria-hidden={!interactive}
        {...(!interactive ? { inert: true } : {})}
      >
        <div className="cg-menu-inner">
          <div className="cg-menu-row cg-row-1">
            <div className="cg-menu-link">
              <Link
                href="/kolekcija"
                className="cg-menu-link-kolekcija"
                tabIndex={interactive ? undefined : -1}
                onClick={onClose}
              >
                Kolekcija
              </Link>
            </div>
          </div>
          <div className="cg-menu-row cg-row-2">
            <div className="cg-menu-link">
              <Link
                href="/contact"
                className="cg-menu-link-default"
                tabIndex={interactive ? undefined : -1}
                onClick={onClose}
              >
                Kontakt
              </Link>
            </div>
          </div>
          <div className="cg-menu-row cg-row-3">
            <div className="cg-menu-link">
              <Link
                href="/oNas"
                className="cg-menu-link-default"
                tabIndex={interactive ? undefined : -1}
                onClick={onClose}
              >
                O nas
              </Link>
            </div>
          </div>
          <div className="cg-menu-row cg-row-4">
            <div className="cg-menu-link">
              <Link
                href="/svetovanje"
                className="cg-menu-link-default"
                tabIndex={interactive ? undefined : -1}
                onClick={onClose}
              >
                Svetovanje
              </Link>
            </div>
          </div>
          <div className="cg-menu-row cg-row-5">
            <div className="cg-menu-row-stack">
              <div className="cg-menu-link">
                <Link
                  href="/delovni-cas"
                  className="cg-menu-link-default"
                  tabIndex={interactive ? undefined : -1}
                  onClick={onClose}
                >
                  Delovni čas
                </Link>
              </div>
              <div className="cg-menu-row-footer">
                <Link
                  href="/prijava"
                  className="cg-menu-link-default"
                  tabIndex={interactive ? undefined : -1}
                  onClick={onClose}
                >
                  Prijava
                </Link>
                <Link
                  href="/"
                  className="cg-menu-link-default"
                  tabIndex={interactive ? undefined : -1}
                  onClick={onClose}
                >
                  Domov
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
