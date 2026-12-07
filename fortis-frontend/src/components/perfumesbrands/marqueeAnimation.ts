import gsap from "gsap";

export function setupMarqueeAnimation(): gsap.core.Timeline | null {
  const marqueeItems = gsap.utils.toArray<HTMLElement>(
    ".card-marquee .marquee h1"
  );
  if (marqueeItems.length === 0) return null;
  return horizontalLoop(marqueeItems, {
    repeat: -1,
    paddingRight: 30,
  });
}

function horizontalLoop(
  list: HTMLElement[],
  config: {
    repeat?: number;
    paddingRight?: number;
    speed?: number;
  }
): gsap.core.Timeline {
  const cfg = config || {};
  const tl = gsap.timeline({
    repeat: cfg.repeat,
    defaults: { ease: "none" },
  });
  const length = list.length;
  const startX = list[0].offsetLeft;
  const widths: number[] = [];
  const xPercents: number[] = [];
  const pixelsPerSecond = (cfg.speed || 1) * 100;

  gsap.set(list, {
    xPercent: (i: number, el: Element) => {
      const w = (widths[i] = parseFloat(
        gsap.getProperty(el, "width", "px") as string
      ));
      xPercents[i] =
        (parseFloat(gsap.getProperty(el, "x", "px") as string) / w) * 100 +
        (gsap.getProperty(el, "xPercent") as number);
      return xPercents[i];
    },
  });

  gsap.set(list, { x: 0 });
  const totalWidth =
    list[length - 1].offsetLeft +
    (xPercents[length - 1] / 100) * widths[length - 1] -
    startX +
    list[length - 1].offsetWidth *
      (gsap.getProperty(list[length - 1], "scaleX") as number) +
    (parseFloat(String(cfg.paddingRight)) || 0);

  for (let i = 0; i < length; i += 1) {
    const item = list[i];
    const curX = (xPercents[i] / 100) * widths[i];
    const distanceToStart = item.offsetLeft + curX - startX;
    const distanceToLoop =
      distanceToStart +
      widths[i] * (gsap.getProperty(item, "scaleX") as number);
    tl.to(
      item,
      {
        xPercent: ((curX - distanceToLoop) / widths[i]) * 100,
        duration: distanceToLoop / pixelsPerSecond,
      },
      0
    ).fromTo(
      item,
      { xPercent: ((curX - distanceToLoop + totalWidth) / widths[i]) * 100 },
      {
        xPercent: xPercents[i],
        duration:
          (curX - distanceToLoop + totalWidth - curX) / pixelsPerSecond,
        immediateRender: false,
      },
      distanceToLoop / pixelsPerSecond
    );
  }

  tl.progress(1, true).progress(0, true);
  return tl;
}
