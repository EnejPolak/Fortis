import Image from "next/image";

type Props = {
  src: string;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
  sizes?: string;
  priority?: boolean;
};

/**
 * Shared storefront image. Uses next/image so offscreen catalog photos
 * stay lazy and repeat visits can reuse the optimizer/browser cache.
 */
export function CatalogImage({
  src,
  alt,
  className,
  width = 800,
  height = 800,
  sizes = "(max-width: 768px) 92vw, 437px",
  priority = false,
}: Props) {
  if (!src) return null;

  return (
    <Image
      src={src}
      alt={alt}
      width={width}
      height={height}
      sizes={sizes}
      quality={75}
      className={className}
      priority={priority}
      loading={priority ? "eager" : "lazy"}
      draggable={false}
    />
  );
}
