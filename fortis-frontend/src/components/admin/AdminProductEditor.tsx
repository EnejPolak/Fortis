"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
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
  const [featuredRank, setFeaturedRank] = useState(
    String(product?.featuredRank ?? 0)
  );
  const [variants, setVariants] = useState<VariantDraft[]>(() => toDrafts(product));
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [showAdvancedImage, setShowAdvancedImage] = useState(false);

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
    setMsg(null);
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

  async function onSubmit(e?: FormEvent) {
    e?.preventDefault();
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
        concentration: v.concentration || metaConcentration,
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
      metaVolume: variants[0]?.volumeLabel || metaVolume,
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

  const saveState = pending
    ? "Shranjujem…"
    : dirty
      ? "Neshranjene spremembe"
      : msg
        ? "Shranjeno"
        : "Vse shranjeno";

  return (
    <form
      className="admin-product-editor"
      onSubmit={onSubmit}
      onChange={markDirty}
    >
      <div className="admin-page-header">
        <div className="admin-page-header-text">
          <p className="admin-muted" style={{ margin: "0 0 0.35rem" }}>
            <Link href="/admin/izdelki" className="admin-link">
              Izdelki
            </Link>
            {" / "}
            <span>{product?.name || "Nov parfum"}</span>
          </p>
          <h1 className="admin-title">{product ? name || "Uredi parfum" : "Nov parfum"}</h1>
        </div>
        <div className="admin-page-actions">
          {product?.slug && product.publicationStatus === "published" ? (
            <Link
              href={`/parfum/${product.slug}`}
              className="admin-btn admin-btn--secondary"
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={16} aria-hidden />
              Predogled
            </Link>
          ) : null}
        </div>
      </div>

      {error ? <p className="admin-banner admin-banner--error">{error}</p> : null}
      {msg ? <p className="admin-banner admin-banner--ok">{msg}</p> : null}

      <div className="admin-editor-layout">
        <div className="admin-editor-main">
          <section className="admin-section">
            <h2 className="admin-section-title">Osnovni podatki</h2>
            <div className="admin-form-grid">
              <label className="admin-field">
                <span className="admin-label">Ime</span>
                <input
                  className="admin-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>
              <label className="admin-field">
                <span className="admin-label">Znamka</span>
                <select
                  className="admin-select"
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
              <label className="admin-field admin-form-span-2">
                <span className="admin-label">Slug</span>
                <input
                  className="admin-input"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  required
                />
                <span className="admin-helper">
                  Stabilen URL identifikator (npr. kinetic-aura).
                </span>
              </label>
              <label className="admin-field">
                <span className="admin-label">Koncentracija</span>
                <input
                  className="admin-input"
                  value={metaConcentration}
                  onChange={(e) => setMetaConcentration(e.target.value)}
                />
              </label>
            </div>
          </section>

          <section className="admin-section">
            <h2 className="admin-section-title">Opis</h2>
            <div style={{ display: "grid", gap: "1rem" }}>
              <label className="admin-field">
                <span className="admin-label">Kratek opis</span>
                <textarea
                  className="admin-textarea"
                  rows={3}
                  value={shortDescription}
                  onChange={(e) => setShortDescription(e.target.value)}
                />
              </label>
              <label className="admin-field">
                <span className="admin-label">Polni opis</span>
                <textarea
                  className="admin-textarea admin-textarea--lg"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
            </div>
          </section>

          <section className="admin-section">
            <h2 className="admin-section-title">Vonjne družine</h2>
            <div className="admin-check-grid">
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
          </section>

          <section className="admin-section">
            <h2 className="admin-section-title">Note</h2>
            <div className="admin-form-grid admin-form-grid--3">
              <label className="admin-field">
                <span className="admin-label">Top notes</span>
                <textarea
                  className="admin-textarea"
                  rows={5}
                  value={notesTop}
                  onChange={(e) => setNotesTop(e.target.value)}
                />
              </label>
              <label className="admin-field">
                <span className="admin-label">Heart notes</span>
                <textarea
                  className="admin-textarea"
                  rows={5}
                  value={notesHeart}
                  onChange={(e) => setNotesHeart(e.target.value)}
                />
              </label>
              <label className="admin-field">
                <span className="admin-label">Base notes</span>
                <textarea
                  className="admin-textarea"
                  rows={5}
                  value={notesBase}
                  onChange={(e) => setNotesBase(e.target.value)}
                />
              </label>
              <label className="admin-field admin-form-span-2" style={{ gridColumn: "1 / -1" }}>
                <span className="admin-label">Nestrukturiran seznam (opcijsko)</span>
                <textarea
                  className="admin-textarea"
                  rows={4}
                  value={notesUnstructured}
                  onChange={(e) => setNotesUnstructured(e.target.value)}
                />
                <span className="admin-helper">
                  Uporabite, če ni ločene piramide. Vsebina ostane v angleščini.
                </span>
              </label>
            </div>
          </section>

          <section className="admin-section">
            <h2 className="admin-section-title">Sestavine</h2>
            <label className="admin-field">
              <span className="admin-label">INCI</span>
              <textarea
                className="admin-textarea"
                rows={6}
                value={ingredients}
                onChange={(e) => setIngredients(e.target.value)}
              />
            </label>
          </section>

          <section className="admin-section">
            <h2 className="admin-section-title">Variante in cene</h2>
            <p className="admin-helper" style={{ marginBottom: "1rem" }}>
              Zalogo urejate v{" "}
              <Link href="/admin/zaloga" className="admin-link">
                Zaloga
              </Link>
              .
            </p>
            <div className="admin-variant-list">
              {variants.map((v, index) => (
                <div key={v.key} className="admin-variant-card">
                  <label className="admin-field">
                    <span className="admin-label">Volumen</span>
                    <input
                      className="admin-input"
                      value={v.volumeLabel}
                      onChange={(e) => {
                        const next = [...variants];
                        next[index] = { ...v, volumeLabel: e.target.value };
                        setVariants(next);
                        markDirty();
                      }}
                    />
                  </label>
                  <label className="admin-field">
                    <span className="admin-label">Koncentracija</span>
                    <input
                      className="admin-input"
                      value={v.concentration}
                      onChange={(e) => {
                        const next = [...variants];
                        next[index] = { ...v, concentration: e.target.value };
                        setVariants(next);
                        markDirty();
                      }}
                    />
                  </label>
                  <label className="admin-field">
                    <span className="admin-label">Cena (€)</span>
                    <input
                      className="admin-input admin-num"
                      value={v.priceEur}
                      onChange={(e) => {
                        const next = [...variants];
                        next[index] = { ...v, priceEur: e.target.value };
                        setVariants(next);
                        markDirty();
                      }}
                    />
                  </label>
                  <label className="admin-field">
                    <span className="admin-label">SKU</span>
                    <input
                      className="admin-input"
                      value={v.sku}
                      onChange={(e) => {
                        const next = [...variants];
                        next[index] = { ...v, sku: e.target.value };
                        setVariants(next);
                        markDirty();
                      }}
                    />
                  </label>
                  <div style={{ display: "grid", gap: "0.5rem" }}>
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
                        ID {v.id}
                        {parseEurToCents(v.priceEur) != null
                          ? ` · ${formatEurFromCents(parseEurToCents(v.priceEur)!)}`
                          : ""}
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              style={{ marginTop: "0.85rem" }}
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
              Dodaj varianto
            </button>
          </section>
        </div>

        <aside className="admin-editor-side">
          <section className="admin-section">
            <h2 className="admin-section-title">Objava</h2>
            <label className="admin-field">
              <span className="admin-label">Status</span>
              <select
                className="admin-select"
                value={publicationStatus}
                onChange={(e) =>
                  setPublicationStatus(
                    e.target.value as typeof publicationStatus
                  )
                }
              >
                <option value="draft">Osnutek</option>
                <option value="published">Objavljeno</option>
                <option value="archived">Arhivirano</option>
              </select>
            </label>
            <p className="admin-helper">
              Za objavo potrebujete sliko in vsaj eno aktivno ceno.
            </p>
          </section>

          <section className="admin-section">
            <h2 className="admin-section-title">Slike</h2>
            {imageSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageSrc} alt="" className="admin-editor-preview" />
            ) : (
              <div
                className="admin-editor-preview"
                style={{
                  display: "grid",
                  placeItems: "center",
                  color: "var(--admin-muted)",
                  fontSize: "0.8125rem",
                }}
              >
                Ni slike
              </div>
            )}
            <p className="admin-helper" style={{ marginTop: "0.75rem" }}>
              Naloži datoteko — URL se zapiše samodejno v Supabase Storage.
            </p>
            <label className="admin-field" style={{ marginTop: "0.85rem" }}>
              <span className="admin-label">Alt besedilo</span>
              <input
                className="admin-input"
                value={imageAlt}
                onChange={(e) => setImageAlt(e.target.value)}
              />
            </label>
            <label
              className="admin-btn admin-btn--primary admin-file-btn"
              style={{ marginTop: "0.75rem" }}
            >
              Naloži sliko
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void onUpload(file);
                }}
              />
            </label>
            {uploadProgress ? (
              <p className="admin-helper">{uploadProgress}</p>
            ) : null}
            {imageSrc ? (
              <p
                className="admin-muted"
                style={{
                  marginTop: "0.65rem",
                  wordBreak: "break-all",
                  fontSize: "0.75rem",
                }}
                title={imageSrc}
              >
                {imageSrc}
              </p>
            ) : null}
            <button
              type="button"
              className="admin-btn admin-btn--ghost admin-btn--sm"
              style={{ marginTop: "0.5rem" }}
              onClick={() => setShowAdvancedImage((v) => !v)}
            >
              {showAdvancedImage ? "Skrij ročni URL" : "Napredno: ročni URL"}
            </button>
            {showAdvancedImage ? (
              <label className="admin-field" style={{ marginTop: "0.5rem" }}>
                <span className="admin-label">URL</span>
                <input
                  className="admin-input"
                  value={imageSrc}
                  onChange={(e) => setImageSrc(e.target.value)}
                />
              </label>
            ) : null}
          </section>

          <section className="admin-section">
            <h2 className="admin-section-title">Izbor Fortis</h2>
            <label className="admin-check">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => {
                  setIsFeatured(e.target.checked);
                  markDirty();
                }}
              />
              Prikaži v izboru
            </label>
            {isFeatured ? (
              <label className="admin-field" style={{ marginTop: "0.75rem" }}>
                <span className="admin-label">Vrstni red</span>
                <input
                  className="admin-input admin-num"
                  type="number"
                  min={0}
                  value={featuredRank}
                  onChange={(e) => setFeaturedRank(e.target.value)}
                />
                <span className="admin-helper">Manjša številka = prej.</span>
              </label>
            ) : (
              <p className="admin-helper">
                Izbor se prikaže na domači strani, kjer je omogočen.
              </p>
            )}
          </section>
        </aside>
      </div>

      <div className="admin-sticky-bar">
        <span
          className={`admin-save-state ${
            dirty
              ? "admin-save-state--dirty"
              : msg
                ? "admin-save-state--ok"
                : ""
          }`}
        >
          {saveState}
        </span>
        <button
          type="submit"
          className="admin-btn admin-btn--primary"
          disabled={pending}
        >
          {pending ? "Shranjujem…" : "Shrani spremembe"}
        </button>
      </div>
    </form>
  );
}
