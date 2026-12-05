"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { SCENT_FAMILY_OPTIONS } from "@/data/scent-families";
import { parseEurToCents } from "@/lib/catalog/money-input";
import { formatEurFromCents } from "@/lib/commerce/money";
import type { CatalogBrand, CatalogProduct } from "@/lib/catalog/types";

type VariantDraft = {
  key: string;
  id?: string;
  volumeLabel: string;
  concentration: string;
  sku: string;
  priceEur: string;
  isActive: boolean;
};

type Props = {
  brands: CatalogBrand[];
  product?: CatalogProduct | null;
};

function toDrafts(product?: CatalogProduct | null): VariantDraft[] {
  if (!product?.variants.length) {
    return [
      {
        key: "new-1",
        volumeLabel: "100 ml",
        concentration: "Eau de Parfum",
        sku: "",
        priceEur: "",
        isActive: true,
      },
    ];
  }
  return product.variants.map((v, i) => ({
    key: v.id || `v-${i}`,
    id: v.id,
    volumeLabel: v.volumeLabel,
    concentration: v.concentration,
    sku: v.sku ?? "",
    priceEur: (v.unitCents / 100).toFixed(2).replace(".", ","),
    isActive: v.isActive,
  }));
}

export function AdminProductEditor({ brands, product }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState(product?.name ?? "");
  const [brandId, setBrandId] = useState(product?.brandId ?? brands[0]?.id ?? "");
  const [slug, setSlug] = useState(product?.slug ?? "");
  const [shortDescription, setShortDescription] = useState(
    product?.shortDescription ?? ""
  );
  const [description, setDescription] = useState(product?.description ?? "");
  const [notesTop, setNotesTop] = useState(product?.notesTop ?? "");
  const [notesHeart, setNotesHeart] = useState(product?.notesHeart ?? "");
  const [notesBase, setNotesBase] = useState(product?.notesBase ?? "");
  const [notesUnstructured, setNotesUnstructured] = useState(
    product && !product.notesTop && !product.notesHeart && !product.notesBase
      ? product.notes
      : ""
  );
  const [ingredients, setIngredients] = useState(product?.ingredients ?? "");
  const [metaVolume, setMetaVolume] = useState(product?.metaVolume ?? "100 ml");
  const [metaConcentration, setMetaConcentration] = useState(
    product?.metaConcentration ?? "Eau de Parfum"
  );
  const [imageSrc, setImageSrc] = useState(product?.imageSrc ?? "");
  const [imageAlt, setImageAlt] = useState(product?.imageAlt || product?.alt || "");
  const [families, setFamilies] = useState<string[]>(product?.families ?? []);
  const [publicationStatus, setPublicationStatus] = useState(
    product?.publicationStatus ?? "draft"
  );
  const [isFeatured, setIsFeatured] = useState(product?.isFeatured ?? false);
  const [featuredRank, setFeaturedRank] = useState(String(product?.featuredRank ?? 0));
  const [variants, setVariants] = useState<VariantDraft[]>(() => toDrafts(product));
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty || pending) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty, pending]);

  function markDirty() {
    setDirty(true);
  }

  async function onUpload(file: File) {
    setUploadProgress("Nalagam…");
    setError(null);
    const body = new FormData();
    body.set("file", file);
    if (product?.id) body.set("productId", product.id);
    try {
      const res = await fetch("/api/admin/catalog/upload", {
        method: "POST",
        body,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Nalaganje ni uspelo.");
        setUploadProgress(null);
        return;
      }
      setImageSrc(data.publicUrl);
      markDirty();
      setUploadProgress("Slika naložena.");
    } catch {
      setError("Nalaganje ni uspelo.");
      setUploadProgress(null);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    setMsg(null);

    const parsedVariants = [];
    for (const v of variants) {
      const cents = parseEurToCents(v.priceEur);
      if (cents == null) {
        setError(`Neveljavna cena za ${v.volumeLabel || "variant"}.`);
        setPending(false);
        return;
      }
      parsedVariants.push({
        id: v.id,
        volumeLabel: v.volumeLabel,
        concentration: v.concentration,
        sku: v.sku.trim() || null,
        unitCents: cents,
        isActive: v.isActive,
      });
    }

    const payload = {
      id: product?.id,
      expectedUpdatedAt: product?.updatedAt,
      brandId,
      name,
      slug,
      shortDescription,
      description,
      notesTop,
      notesHeart,
      notesBase,
      notesUnstructured,
      ingredients,
      metaVolume,
      metaConcentration,
      imageSrc,
      imageAlt,
      families,
      publicationStatus,
      isFeatured,
      featuredRank: Number.parseInt(featuredRank, 10) || 0,
      variants: parsedVariants,
    };

    try {
      const res = await fetch("/api/admin/catalog/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Shranjevanje ni uspelo.");
        setPending(false);
        return;
      }
      setDirty(false);
      setMsg("Shranjeno.");
      setPending(false);
      if (!product?.id && data.product?.id) {
        router.replace(`/admin/izdelki/${data.product.id}`);
        router.refresh();
        return;
      }
      router.refresh();
    } catch {
      setError("Omrežna napaka. Vnosi so ohranjeni.");
      setPending(false);
    }
  }

  return (
    <form className="admin-product-editor" onSubmit={onSubmit} onChange={markDirty}>
      <div className="admin-page-heading">
        <div>
          <h1 className="shop-title">{product ? "Uredi parfum" : "Nov parfum"}</h1>
          <p className="shop-lead">
            <Link href="/admin/izdelki">← Izdelki</Link>
            {product ? (
              <>
                {" · "}
                <Link href="/admin/zaloga">Zaloga</Link>
              </>
            ) : null}
          </p>
        </div>
        <button type="submit" className="shop-primary" disabled={pending}>
          {pending ? "Shranjujem…" : "Shrani"}
        </button>
      </div>

      {error ? <p className="shop-banner shop-banner--error">{error}</p> : null}
      {msg ? <p className="shop-banner">{msg}</p> : null}

      <section className="shop-section">
        <h2 className="shop-section-title">Osnovni podatki</h2>
        <div className="admin-form-grid">
          <label>
            Ime
            <input className="shop-input" value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label>
            Znamka
            <select
              className="shop-input"
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
              required
            >
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Slug
            <input className="shop-input" value={slug} onChange={(e) => setSlug(e.target.value)} required />
          </label>
          <label>
            Volumen (meta)
            <input className="shop-input" value={metaVolume} onChange={(e) => setMetaVolume(e.target.value)} />
          </label>
          <label>
            Koncentracija (meta)
            <input
              className="shop-input"
              value={metaConcentration}
              onChange={(e) => setMetaConcentration(e.target.value)}
            />
          </label>
          <label>
            Status objave
            <select
              className="shop-input"
              value={publicationStatus}
              onChange={(e) => setPublicationStatus(e.target.value as typeof publicationStatus)}
            >
              <option value="draft">Osnutek</option>
              <option value="published">Objavljeno</option>
              <option value="archived">Arhivirano</option>
            </select>
          </label>
        </div>
        <label>
          Kratek opis
          <input
            className="shop-input"
            value={shortDescription}
            onChange={(e) => setShortDescription(e.target.value)}
          />
        </label>
        <label>
          Polni opis (SL)
          <textarea
            className="shop-input admin-textarea"
            rows={6}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <fieldset className="admin-family-fieldset">
          <legend>Vonjne družine</legend>
          <div className="admin-check-row">
            {SCENT_FAMILY_OPTIONS.map((opt) => (
              <label key={opt.slug} className="admin-check">
                <input
                  type="checkbox"
                  checked={families.includes(opt.slug)}
                  onChange={(e) => {
                    setFamilies((prev) =>
                      e.target.checked
                        ? [...prev, opt.slug]
                        : prev.filter((f) => f !== opt.slug)
                    );
                    markDirty();
                  }}
                />
                {opt.label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="admin-check">
          <input
            type="checkbox"
            checked={isFeatured}
            onChange={(e) => {
              setIsFeatured(e.target.checked);
              markDirty();
            }}
          />
          Izbor Fortis (featured)
        </label>
        {isFeatured ? (
          <label>
            Vrstni red na domači (manj = prej)
            <input
              className="shop-input"
              type="number"
              min={0}
              value={featuredRank}
              onChange={(e) => setFeaturedRank(e.target.value)}
            />
          </label>
        ) : null}
      </section>

      <section className="shop-section">
        <h2 className="shop-section-title">Note (EN)</h2>
        <div className="admin-form-grid">
          <label>
            Top
            <textarea className="shop-input admin-textarea" rows={3} value={notesTop} onChange={(e) => setNotesTop(e.target.value)} />
          </label>
          <label>
            Heart
            <textarea className="shop-input admin-textarea" rows={3} value={notesHeart} onChange={(e) => setNotesHeart(e.target.value)} />
          </label>
          <label>
            Base
            <textarea className="shop-input admin-textarea" rows={3} value={notesBase} onChange={(e) => setNotesBase(e.target.value)} />
          </label>
        </div>
        <label>
          Nestrukturiran seznam not (če ni piramide)
          <textarea
            className="shop-input admin-textarea"
            rows={4}
            value={notesUnstructured}
            onChange={(e) => setNotesUnstructured(e.target.value)}
          />
        </label>
      </section>

      <section className="shop-section">
        <h2 className="shop-section-title">Sestavine (INCI)</h2>
        <textarea
          className="shop-input admin-textarea"
          rows={4}
          value={ingredients}
          onChange={(e) => setIngredients(e.target.value)}
        />
      </section>

      <section className="shop-section">
        <h2 className="shop-section-title">Slika</h2>
        <label>
          URL / pot
          <input className="shop-input" value={imageSrc} onChange={(e) => setImageSrc(e.target.value)} />
        </label>
        <label>
          Alt besedilo
          <input className="shop-input" value={imageAlt} onChange={(e) => setImageAlt(e.target.value)} />
        </label>
        <label className="admin-file-label">
          Naloži novo sliko
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onUpload(file);
            }}
          />
        </label>
        {uploadProgress ? <p className="admin-muted">{uploadProgress}</p> : null}
        {imageSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageSrc} alt="" className="admin-editor-preview" />
        ) : null}
      </section>

      <section className="shop-section">
        <h2 className="shop-section-title">Variante in cene</h2>
        <p className="shop-lead">
          Cene v EUR (npr. 185,00). Zaloge ne spreminja — uporabite{" "}
          <Link href="/admin/zaloga">Zaloga</Link>.
        </p>
        {variants.map((v, index) => (
          <div key={v.key} className="admin-variant-row">
            <label>
              Volumen
              <input
                className="shop-input"
                value={v.volumeLabel}
                onChange={(e) => {
                  const next = [...variants];
                  next[index] = { ...v, volumeLabel: e.target.value };
                  setVariants(next);
                  markDirty();
                }}
              />
            </label>
            <label>
              Cena (€)
              <input
                className="shop-input"
                value={v.priceEur}
                onChange={(e) => {
                  const next = [...variants];
                  next[index] = { ...v, priceEur: e.target.value };
                  setVariants(next);
                  markDirty();
                }}
              />
            </label>
            <label>
              SKU
              <input
                className="shop-input"
                value={v.sku}
                onChange={(e) => {
                  const next = [...variants];
                  next[index] = { ...v, sku: e.target.value };
                  setVariants(next);
                  markDirty();
                }}
              />
            </label>
            <label className="admin-check">
              <input
                type="checkbox"
                checked={v.isActive}
                onChange={(e) => {
                  const next = [...variants];
                  next[index] = { ...v, isActive: e.target.checked };
                  setVariants(next);
                  markDirty();
                }}
              />
              Aktiven
            </label>
            {v.id ? (
              <span className="admin-muted">
                {v.id}
                {parseEurToCents(v.priceEur) != null
                  ? ` · ${formatEurFromCents(parseEurToCents(v.priceEur)!)}`
                  : ""}
              </span>
            ) : null}
          </div>
        ))}
        <button
          type="button"
          className="shop-secondary"
          onClick={() => {
            setVariants((prev) => [
              ...prev,
              {
                key: `new-${prev.length + 1}`,
                volumeLabel: "50 ml",
                concentration: metaConcentration,
                sku: "",
                priceEur: "",
                isActive: true,
              },
            ]);
            markDirty();
          }}
        >
          Dodaj variant
        </button>
      </section>

      <div className="admin-actions">
        <button type="submit" className="shop-primary" disabled={pending}>
          {pending ? "Shranjujem…" : "Shrani"}
        </button>
      </div>
    </form>
  );
}
