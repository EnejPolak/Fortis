import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import { setupMarqueeAnimation } from "./marqueeAnimation";

/**
 * Brand showcase pin/reveal animations.
 * Returns Lenis + a disposer that reverts SplitText/ScrollTrigger (needed for
 * React Strict Mode remounts — otherwise chars nest and titles break).
 */
export function setupCardAnimations(): {
  lenis: Lenis;
  dispose: () => void;
} {
  gsap.registerPlugin(SplitText, ScrollTrigger);

  const lenis = new Lenis();
  const onLenisScroll = () => ScrollTrigger.update();
  lenis.on("scroll", onLenisScroll);
  const tickerFn = (time: number) => lenis.raf(time * 1000);
  gsap.ticker.add(tickerFn);
  gsap.ticker.lagSmoothing(0);
  if (typeof window !== "undefined") {
    (window as unknown as { __fortisLenis?: Lenis | null }).__fortisLenis =
      lenis;
  }

  const splitInstances: SplitText[] = [];
  const triggers: ScrollTrigger[] = [];
  let marqueeTl: gsap.core.Timeline | null = null;
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;

  const cards = gsap.utils.toArray<HTMLElement>(".cards > .card");
  const introCard = cards[0];

  if (!introCard) {
    return {
      lenis,
      dispose: () => {
        gsap.ticker.remove(tickerFn);
        lenis.off("scroll", onLenisScroll);
        lenis.destroy();
        if (typeof window !== "undefined") {
          (
            window as unknown as { __fortisLenis?: Lenis | null }
          ).__fortisLenis = null;
        }
      },
    };
  }

  const titles = gsap.utils.toArray<HTMLElement>(".cards .card-title h1");
  titles.forEach((title) => {
    // Flatten nested React spans (e.g. titleLine2) so SplitText gets plain text.
    title.textContent = title.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const split = new SplitText(title, {
      type: "chars",
      charsClass: "char",
      tag: "div",
    });
    splitInstances.push(split);
    split.chars.forEach((char) => {
      if (char instanceof HTMLElement) {
        char.innerHTML = `<span>${char.textContent ?? ""}</span>`;
      }
    });
  });

  const cardImgWrapper = introCard.querySelector(".card-img") as HTMLElement | null;
  const cardImg = introCard.querySelector(".card-img img") as HTMLElement | null;
  if (cardImgWrapper) gsap.set(cardImgWrapper, { scale: 0.5, borderRadius: "400px" });
  if (cardImg) gsap.set(cardImg, { scale: 1.5 });

  function animateContentIn(
    titleChars: NodeListOf<Element> | Element[],
    description: HTMLElement | null
  ) {
    gsap.to(titleChars, { x: "0%", duration: 0.75, ease: "power4.out" });
    if (description) {
      gsap.to(description, {
        x: 0,
        opacity: 1,
        duration: 0.75,
        delay: 0.1,
        ease: "power4.out",
      });
    }
  }

  function animateContentOut(
    titleChars: NodeListOf<Element> | Element[],
    description: HTMLElement | null
  ) {
    gsap.to(titleChars, { x: "100%", duration: 0.5, ease: "power4.out" });
    if (description) {
      gsap.to(description, {
        x: "40px",
        opacity: 0,
        duration: 0.5,
        ease: "power4.out",
      });
    }
  }

  const marquee = introCard.querySelector(
    ".card-marquee .marquee"
  ) as HTMLElement | null;
  const titleChars = introCard.querySelectorAll(".char span");
  const description = introCard.querySelector(
    ".card-description"
  ) as HTMLElement | null;

  triggers.push(
    ScrollTrigger.create({
      trigger: introCard,
      start: "top top",
      end: "+=300vh",
      onUpdate: (self) => {
        const progress = self.progress;
        const imgScale = 0.5 + progress * 0.5;
        const borderRadius = 400 - progress * 375;
        const innerImgScale = 1.5 - progress * 0.5;

        if (cardImgWrapper) {
          gsap.set(cardImgWrapper, {
            scale: imgScale,
            borderRadius: `${borderRadius}px`,
          });
        }
        if (cardImg) gsap.set(cardImg, { scale: innerImgScale });

        if (marquee) {
          if (imgScale >= 0.5 && imgScale <= 0.75) {
            const fadeProgress = (imgScale - 0.5) / (0.75 - 0.5);
            gsap.set(marquee, { opacity: 1 - fadeProgress });
          } else if (imgScale < 0.5) {
            gsap.set(marquee, { opacity: 1 });
          } else if (imgScale > 0.75) {
            gsap.set(marquee, { opacity: 0 });
          }
        }

        if (progress >= 1 && !(introCard as HTMLElement & { contentRevealed?: boolean }).contentRevealed) {
          (introCard as HTMLElement & { contentRevealed?: boolean }).contentRevealed =
            true;
          animateContentIn(titleChars, description);
        }
        if (
          progress < 1 &&
          (introCard as HTMLElement & { contentRevealed?: boolean }).contentRevealed
        ) {
          (introCard as HTMLElement & { contentRevealed?: boolean }).contentRevealed =
            false;
          animateContentOut(titleChars, description);
        }
      },
    })
  );

  cards.forEach((card, index) => {
    const isLastCard = index === cards.length - 1;
    triggers.push(
      ScrollTrigger.create({
        trigger: card,
        start: "top top",
        end: isLastCard ? "+=100vh" : "top top",
        endTrigger: isLastCard ? undefined : cards[cards.length - 1],
        pin: true,
        pinSpacing: isLastCard,
      })
    );
  });

  cards.forEach((card, index) => {
    if (index >= cards.length - 1) return;
    const cardWrapper = card.querySelector(".card-wrapper") as HTMLElement | null;
    if (!cardWrapper) return;
    triggers.push(
      ScrollTrigger.create({
        trigger: cards[index + 1],
        start: "top bottom",
        end: "top top",
        onUpdate: (self) => {
          const progress = self.progress;
          gsap.set(cardWrapper, {
            scale: 1 - progress * 0.25,
            opacity: 1 - progress,
          });
        },
      })
    );
  });

  cards.forEach((card, index) => {
    if (index === 0) return;
    const nextImg = card.querySelector(".card-img img") as HTMLElement | null;
    const imgContainer = card.querySelector(".card-img") as HTMLElement | null;
    triggers.push(
      ScrollTrigger.create({
        trigger: card,
        start: "top bottom",
        end: "top top",
        onUpdate: (self) => {
          const progress = self.progress;
          if (nextImg) gsap.set(nextImg, { scale: 2 - progress });
          if (imgContainer) {
            gsap.set(imgContainer, {
              borderRadius: `${150 - progress * 125}px`,
            });
          }
        },
      })
    );
  });

  cards.forEach((card, index) => {
    if (index === 0) return;
    const cardDescription = card.querySelector(
      ".card-description"
    ) as HTMLElement | null;
    const cardTitleChars = card.querySelectorAll(".char span");
    triggers.push(
      ScrollTrigger.create({
        trigger: card,
        start: "top top",
        onEnter: () => animateContentIn(cardTitleChars, cardDescription),
        onLeaveBack: () => animateContentOut(cardTitleChars, cardDescription),
      })
    );
  });

  marqueeTl = setupMarqueeAnimation();

  const refresh = () => ScrollTrigger.refresh();
  refreshTimer = setTimeout(refresh, 250);
  window.addEventListener("load", refresh);
  window.addEventListener("resize", refresh);

  const dispose = () => {
    if (refreshTimer) clearTimeout(refreshTimer);
    window.removeEventListener("load", refresh);
    window.removeEventListener("resize", refresh);

    triggers.forEach((t) => t.kill());
    marqueeTl?.kill();
    splitInstances.forEach((s) => s.revert());

    gsap.ticker.remove(tickerFn);
    lenis.off("scroll", onLenisScroll);
    lenis.destroy();
    if (typeof window !== "undefined") {
      (window as unknown as { __fortisLenis?: Lenis | null }).__fortisLenis =
        null;
    }
  };

  return { lenis, dispose };
}
