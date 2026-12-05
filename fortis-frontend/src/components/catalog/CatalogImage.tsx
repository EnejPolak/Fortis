"use client";

import { useEffect, useState } from "react";
import { resolveCachedImageSrc } from "@/lib/catalog/client-cache";

type Props = {
  src: string;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
  priority?: boolean;
};

/**
 * Product image that prefers the browser Cache API (persistent),
 * so repeat visits do not re-download from Supabase Storage.
 */
export function CatalogImage({
  src,
  alt,
  className,
  width,
  height,
  priority = false,
}: Props) {
  const [displaySrc, setDisplaySrc] = useState(src);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    setDisplaySrc(src);
    void resolveCachedImageSrc(src).then((resolved) => {
      if (!active) {
        if (resolved.startsWith("blob:")) URL.revokeObjectURL(resolved);
        return;
      }
      if (resolved.startsWith("blob:")) objectUrl = resolved;
      setDisplaySrc(resolved);
    });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={displaySrc}
      alt={alt}
      width={width}
      height={height}
      className={className}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={priority ? "high" : "auto"}
      draggable={false}
    />
  );
}
