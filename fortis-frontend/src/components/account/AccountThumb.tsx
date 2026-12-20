import { CatalogImage } from "@/components/catalog/CatalogImage";

/**
 * Bounded account product preview.
 * Wrapper owns dimensions; image is constrained with object-fit: contain.
 * Counteracts the global `img { width:100%; height:100% }` rule.
 */
export function AccountThumb({
  src,
  alt,
  size = "md",
}: {
  src: string | null | undefined;
  alt: string;
  size?: "sm" | "md";
}) {
  const usable =
    typeof src === "string" &&
    src.trim() &&
    !src.startsWith("http://") &&
    !src.includes("localhost");

  return (
    <span
      className={`account-thumb account-thumb--${size}${usable ? "" : " account-thumb--empty"}`}
      aria-hidden={alt ? undefined : true}
    >
      {usable ? (
        <CatalogImage
          className="account-thumb-img"
          src={src.trim()}
          alt={alt}
          width={size === "sm" ? 52 : 64}
          height={size === "sm" ? 68 : 80}
          sizes={size === "sm" ? "52px" : "64px"}
        />
      ) : null}
    </span>
  );
}
