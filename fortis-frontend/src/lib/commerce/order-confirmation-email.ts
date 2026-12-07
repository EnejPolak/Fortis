/**
 * Branded order-confirmation HTML for the existing email outbox.
 * This confirms a paid order — it is not a legal invoice and must not claim one.
 *
 * Delivery can later attach a legally issued invoice PDF from the same payload
 * shape (`attachments` on Resend). Do not invent invoice numbers or PDFs here.
 */

import { ATELIER_ADDRESS_FULL } from "@/lib/commerce/atelier";
import { COMPANY, getConfiguredSupportEmail } from "@/lib/commerce/company";
import {
  CONSUMER_TERMS_PATH,
  CONSUMER_TERMS_VERSION,
  DELIVERY_INFO_PATH,
  RETURNS_INFO_PATH,
  WITHDRAWAL_PATH,
} from "@/lib/commerce/legal-versions";
import { formatEurFromCents } from "@/lib/commerce/money";
import { escapeHtml } from "@/lib/commerce/stock-alerts";
import {
  hasVatSnapshot,
  vatIncludedLabel,
} from "@/lib/commerce/vat";
import { getSiteUrl } from "@/lib/site";

export type OrderEmailAddress = {
  fullName?: string;
  line1?: string;
  line2?: string;
  city?: string;
  postalCode?: string;
  country?: string;
  phone?: string;
};

export type OrderEmailLine = {
  product_name: string;
  brand: string;
  volume_label: string;
  quantity: number;
  unit_cents?: number;
  line_cents: number;
  image_src?: string | null;
};

export type OrderEmailContext = {
  orderId: string;
  orderNumber: string;
  email: string;
  fullName: string;
  fulfillment: string;
  /** Immutable label snapshot when delivery was charged. */
  shippingServiceLabel?: string | null;
  subtotalCents: number;
  shippingCents: number;
  /**
   * Legacy additive tax field. Not used for VAT-inclusive display.
   * Kept for payload compatibility; do not treat 0 as a VAT snapshot.
   */
  taxCents?: number;
  /** Persisted included-VAT snapshot — show only when both are set. */
  vatRateBps?: number | null;
  vatIncludedCents?: number | null;
  /** Only shown when > 0 and already stored on the order. */
  discountCents?: number;
  totalCents: number;
  items: OrderEmailLine[];
  shippingAddress?: OrderEmailAddress | null;
  /** ISO timestamp — preferred order date for the email. */
  paidAt?: string | null;
  createdAt?: string | null;
  /** When set, CTA links to the account order page. Guests omit the CTA. */
  userId?: string | null;
  trackingUrl?: string | null;
};

const COLORS = {
  bg: "#121211",
  text: "#F3F3ED",
  muted: "#B5B5AA",
  divider: "#34342F",
  olive: "#A3A078",
  oliveText: "#121211",
} as const;

const LOGO_STORAGE_PATH = "catalog/brand/fortis-niche-logo.png";

export function orderPaidSubject(orderNumber: string): string {
  return `Naročilo #${orderNumber} je potrjeno | Fortis`;
}

export function orderPaidPreheader(): string {
  return "Plačilo smo prejeli. Hvala, ker si izbral Fortis.";
}

/** Accept only public https URLs — never localhost or http. */
export function publicHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".local") ||
      host === "0.0.0.0"
    ) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

/**
 * Resolve a stored image_src to a public HTTPS URL.
 * Relative site paths only resolve when NEXT_PUBLIC_SITE_URL is https.
 */
export function resolveOrderImageUrl(
  imageSrc: string | null | undefined
): string | null {
  if (!imageSrc?.trim()) return null;
  const raw = imageSrc.trim();
  if (raw.startsWith("https://") || raw.startsWith("http://")) {
    return publicHttpsUrl(raw);
  }
  if (!raw.startsWith("/")) return null;
  const site = getSiteUrl();
  if (!site.startsWith("https://")) return null;
  return publicHttpsUrl(`${site}${raw}`);
}

export function getFortisLogoUrl(): string | null {
  const explicit =
    process.env.NEXT_PUBLIC_FORTIS_LOGO_URL?.trim() ||
    process.env.FORTIS_LOGO_URL?.trim();
  if (explicit) return publicHttpsUrl(explicit);

  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!supabase) return null;
  const base = supabase.replace(/\/$/, "");
  return publicHttpsUrl(`${base}/storage/v1/object/public/${LOGO_STORAGE_PATH}`);
}

export function formatOrderDateLjubljana(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("sl-SI", {
    timeZone: "Europe/Ljubljana",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function accountOrderCtaUrl(ctx: OrderEmailContext): string | null {
  if (!ctx.userId) return null;
  const site = getSiteUrl();
  if (!site.startsWith("https://")) return null;
  return `${site}/racun/narocila/${encodeURIComponent(ctx.orderNumber)}`;
}

function formatAddress(address: OrderEmailAddress | null | undefined): string[] {
  if (!address) return [];
  const lines: string[] = [];
  if (address.fullName?.trim()) lines.push(address.fullName.trim());
  if (address.line1?.trim()) lines.push(address.line1.trim());
  if (address.line2?.trim()) lines.push(address.line2.trim());
  const cityLine = [address.postalCode?.trim(), address.city?.trim()]
    .filter(Boolean)
    .join(" ");
  if (cityLine) lines.push(cityLine);
  if (address.country?.trim() && address.country.trim().toUpperCase() !== "SI") {
    lines.push(address.country.trim());
  }
  return lines;
}

function productRowHtml(item: OrderEmailLine): string {
  const brand = escapeHtml(item.brand);
  const name = escapeHtml(item.product_name);
  const volume = escapeHtml(item.volume_label);
  const qty = escapeHtml(String(item.quantity));
  const unitCents =
    item.unit_cents ??
    (item.quantity > 0 ? Math.round(item.line_cents / item.quantity) : item.line_cents);
  const unit = escapeHtml(formatEurFromCents(unitCents));
  const line = escapeHtml(formatEurFromCents(item.line_cents));
  const img = resolveOrderImageUrl(item.image_src ?? null);

  const imageCell = img
    ? `<img src="${escapeHtml(img)}" alt="${name}" width="64" height="64" style="display:block;width:64px;height:64px;object-fit:contain;border:0;" />`
    : `<div style="width:64px;height:64px;background:${COLORS.divider};" aria-hidden="true"></div>`;

  return `
    <tr>
      <td style="padding:16px 0;border-bottom:1px solid ${COLORS.divider};vertical-align:top;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td width="72" valign="top" style="padding-right:12px;">${imageCell}</td>
            <td valign="top" style="font-family:Inter,Helvetica,Arial,sans-serif;color:${COLORS.text};font-size:14px;line-height:1.45;">
              <div style="color:${COLORS.muted};font-size:12px;letter-spacing:0.04em;text-transform:uppercase;margin:0 0 4px;">${brand}</div>
              <div style="font-size:15px;color:${COLORS.text};margin:0 0 4px;">${name}</div>
              <div style="color:${COLORS.muted};margin:0 0 4px;">${volume}</div>
              <div style="color:${COLORS.muted};">Količina: ${qty} · ${unit}</div>
            </td>
            <td width="88" valign="top" align="right" style="font-family:Inter,Helvetica,Arial,sans-serif;color:${COLORS.text};font-size:14px;">
              ${line}
            </td>
          </tr>
        </table>
      </td>
    </tr>`;
}

function fulfillmentBlockHtml(ctx: OrderEmailContext): string {
  if (ctx.fulfillment === "pickup") {
    return `
      <tr>
        <td style="padding:28px 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:20px;line-height:1.3;color:${COLORS.text};">
          Osebni prevzem
        </td>
      </tr>
      <tr>
        <td style="padding:0 0 6px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.55;color:${COLORS.text};">
          Fortis Niche Atelier<br/>
          ${escapeHtml(ATELIER_ADDRESS_FULL)}
        </td>
      </tr>
      <tr>
        <td style="padding:8px 0 0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.55;color:${COLORS.muted};">
          Ko bo naročilo pripravljeno za prevzem, te obvestimo po e-pošti.
        </td>
      </tr>`;
  }

  const addressLines = formatAddress(ctx.shippingAddress).map(
    (line) => escapeHtml(line)
  );
  return `
    <tr>
      <td style="padding:28px 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:20px;line-height:1.3;color:${COLORS.text};">
        Dostava
      </td>
    </tr>
    <tr>
      <td style="padding:0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.55;color:${COLORS.text};">
        ${
          addressLines.length
            ? addressLines.join("<br/>")
            : "Naslov za dostavo je zabeležen na naročilu."
        }
      </td>
    </tr>`;
}

function totalsBlockHtml(ctx: OrderEmailContext): string {
  const rows: Array<{ label: string; value: string; strong?: boolean }> = [
    {
      label: "Znesek izdelkov",
      value: formatEurFromCents(ctx.subtotalCents),
    },
  ];

  if (ctx.fulfillment === "pickup" && ctx.shippingCents === 0) {
    rows.push({
      label: "Osebni prevzem — brezplačno",
      value: formatEurFromCents(0),
    });
  } else if (ctx.fulfillment === "pickup") {
    rows.push({
      label: "Osebni prevzem",
      value: formatEurFromCents(ctx.shippingCents),
    });
  } else {
    rows.push({
      label: "Dostava",
      value: formatEurFromCents(ctx.shippingCents),
    });
  }

  if ((ctx.discountCents ?? 0) > 0) {
    rows.push({
      label: "Popust",
      value: `−${formatEurFromCents(ctx.discountCents!)}`,
    });
  }

  rows.push({
    label: "Skupaj",
    value: formatEurFromCents(ctx.totalCents),
    strong: true,
  });

  if (
    hasVatSnapshot({
      vatRateBps: ctx.vatRateBps,
      vatIncludedCents: ctx.vatIncludedCents,
    })
  ) {
    rows.push({
      label: vatIncludedLabel(ctx.vatRateBps!),
      value: formatEurFromCents(ctx.vatIncludedCents!),
    });
  }

  return rows
    .map((row) => {
      const weight = row.strong ? "600" : "400";
      const color = row.strong ? COLORS.text : COLORS.muted;
      return `
        <tr>
          <td style="padding:6px 0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:${color};font-weight:${weight};">
            ${escapeHtml(row.label)}
          </td>
          <td align="right" style="padding:6px 0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:${COLORS.text};font-weight:${weight};">
            ${escapeHtml(row.value)}
          </td>
        </tr>`;
    })
    .join("");
}

function logoBlockHtml(): string {
  const logo = getFortisLogoUrl();
  if (logo) {
    return `<img src="${escapeHtml(logo)}" alt="Fortis" width="120" height="120" style="display:block;width:120px;height:auto;max-width:120px;border:0;margin:0 auto;" />`;
  }
  return `<div style="font-family:Georgia,'Times New Roman',serif;font-size:28px;letter-spacing:0.18em;color:${COLORS.text};text-align:center;">FORTIS</div>`;
}

function ctaBlockHtml(ctx: OrderEmailContext): string {
  const href = accountOrderCtaUrl(ctx);
  if (!href) return "";
  return `
    <tr>
      <td style="padding:28px 0 8px;" align="center">
        <a href="${escapeHtml(href)}" style="display:inline-block;min-height:44px;line-height:44px;padding:0 28px;background:${COLORS.olive};color:${COLORS.oliveText};font-family:Inter,Helvetica,Arial,sans-serif;font-size:15px;font-weight:600;text-decoration:none;border-radius:2px;">
          Poglej naročilo
        </a>
      </td>
    </tr>`;
}

/** Public https origin for durable email links — never localhost. */
function durableSiteBase(): string {
  return (
    publicHttpsUrl(getSiteUrl()) ??
    publicHttpsUrl(process.env.NEXT_PUBLIC_SITE_URL) ??
    "https://www.fortisniche.com"
  );
}

/** Contractual snapshot on a durable medium (email body) — not a live-only link. */
function durableConsumerInfoBlockHtml(): string {
  const base = durableSiteBase();
  const termsUrl = `${base}${CONSUMER_TERMS_PATH}`;
  const deliveryUrl = `${base}${DELIVERY_INFO_PATH}`;
  const returnsUrl = `${base}${RETURNS_INFO_PATH}`;
  const withdrawalUrl = `${base}${WITHDRAWAL_PATH}`;
  return `
    <tr>
      <td style="padding:28px 0 0;border-top:1px solid ${COLORS.divider};">
        <p style="margin:0 0 10px;font-family:Georgia,'Times New Roman',serif;font-size:16px;color:${COLORS.text};">
          Pogodbene informacije in odstop
        </p>
        <p style="margin:0 0 10px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.6;color:${COLORS.muted};">
          Ta e-pošta potrjuje plačano naročilo in ni davčni račun. Veljajo pogoji
          poslovanja različice <strong style="color:${COLORS.text};">${escapeHtml(CONSUMER_TERMS_VERSION)}</strong>.
          Kot potrošnik imate pravico, da v 14 dneh od prevzema blaga odstopite
          od pogodbe brez navedbe razloga. Odstop lahko sporočite z nedvoumno
          izjavo (npr. e-pošta), s spletno funkcijo »kliknite tukaj za odstop
          od pogodbe« ali s standardnim obrazcem (ni obvezen). Neskladnost
          blaga uveljavljate ločeno od odstopa. Podrobnosti:
          <a href="${escapeHtml(returnsUrl)}" style="color:${COLORS.muted};">${escapeHtml(returnsUrl)}</a>.
        </p>
        <p style="margin:0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.7;color:${COLORS.muted};">
          Pogoji: <a href="${escapeHtml(termsUrl)}" style="color:${COLORS.muted};">${escapeHtml(termsUrl)}</a><br/>
          Dostava in plačila: <a href="${escapeHtml(deliveryUrl)}" style="color:${COLORS.muted};">${escapeHtml(deliveryUrl)}</a><br/>
          Vračila in reklamacije: <a href="${escapeHtml(returnsUrl)}" style="color:${COLORS.muted};">${escapeHtml(returnsUrl)}</a><br/>
          Odstop (spletna funkcija): <a href="${escapeHtml(withdrawalUrl)}" style="color:${COLORS.muted};">${escapeHtml(withdrawalUrl)}</a>
        </p>
      </td>
    </tr>`;
}

function footerBlockHtml(): string {
  const support = getConfiguredSupportEmail();
  return `
    <tr>
      <td style="padding:32px 0 0;border-top:1px solid ${COLORS.divider};">
        <p style="margin:0 0 10px;font-family:Georgia,'Times New Roman',serif;font-size:15px;color:${COLORS.text};">
          ${escapeHtml(COMPANY.brandName)}
        </p>
        <p style="margin:0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:${COLORS.muted};">
          ${escapeHtml(COMPANY.legalName)}<br/>
          ${escapeHtml(COMPANY.addressLine)}<br/>
          ID za DDV: ${escapeHtml(COMPANY.vatId)}<br/>
          Matična številka: ${escapeHtml(COMPANY.registrationNumber)}
          ${
            support
              ? `<br/>E-pošta: <a href="mailto:${escapeHtml(support)}" style="color:${COLORS.muted};text-decoration:underline;">${escapeHtml(support)}</a>`
              : ""
          }
        </p>
      </td>
    </tr>`;
}

/**
 * Full HTML document for order_paid.
 * Structured so a future invoice PDF can be attached by the delivery layer
 * without changing this confirmation copy.
 */
export function buildOrderPaidEmailHtml(ctx: OrderEmailContext): string {
  const preheader = escapeHtml(orderPaidPreheader());
  const orderNumber = escapeHtml(ctx.orderNumber);
  const orderDate = formatOrderDateLjubljana(ctx.paidAt ?? ctx.createdAt);
  const dateLine = orderDate
    ? `<tr><td style="padding:0 0 4px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:${COLORS.muted};">Datum: ${escapeHtml(orderDate)}</td></tr>`
    : "";

  const productRows = ctx.items.map(productRowHtml).join("");

  return `<!DOCTYPE html>
<html lang="sl" style="margin:0;padding:0;height:auto !important;">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>${escapeHtml(orderPaidSubject(ctx.orderNumber))}</title>
</head>
<body style="margin:0;padding:0;width:100% !important;height:auto !important;background:${COLORS.bg};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <!-- Preheader clipped via max-height/font-size only (no overflow styles — Apple Mail nested-scroll quirk). -->
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;color:transparent;mso-hide:all;">
    ${preheader}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;background:${COLORS.bg};">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse;">
          <tr>
            <td align="center" style="padding:0 0 28px;">
              ${logoBlockHtml()}
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 12px;font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:1.25;color:${COLORS.text};">
              Hvala za tvoje naročilo.
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 24px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:${COLORS.muted};">
              Plačilo smo prejeli in tvoje naročilo pripravljamo.
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 4px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:${COLORS.text};">
              Naročilo <strong>#${orderNumber}</strong>
            </td>
          </tr>
          ${dateLine}
          <tr>
            <td style="padding:24px 0 0;border-top:1px solid ${COLORS.divider};">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                ${productRows}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 0 0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                ${totalsBlockHtml(ctx)}
              </table>
            </td>
          </tr>
          ${fulfillmentBlockHtml(ctx)}
          ${ctaBlockHtml(ctx)}
          ${durableConsumerInfoBlockHtml()}
          ${footerBlockHtml()}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** Plain-text fallback for clients that prefer it. */
export function buildOrderPaidEmailText(ctx: OrderEmailContext): string {
  const lines = [
    "Hvala za tvoje naročilo.",
    "Plačilo smo prejeli in tvoje naročilo pripravljamo.",
    "",
    `Naročilo #${ctx.orderNumber}`,
  ];
  const date = formatOrderDateLjubljana(ctx.paidAt ?? ctx.createdAt);
  if (date) lines.push(`Datum: ${date}`);
  lines.push("");
  for (const item of ctx.items) {
    lines.push(
      `${item.brand} — ${item.product_name} (${item.volume_label}) × ${item.quantity} — ${formatEurFromCents(item.line_cents)}`
    );
  }
  lines.push("");
  lines.push(`Znesek izdelkov: ${formatEurFromCents(ctx.subtotalCents)}`);
  if (ctx.fulfillment === "pickup" && ctx.shippingCents === 0) {
    lines.push("Osebni prevzem — brezplačno");
  } else if (ctx.fulfillment === "delivery") {
    lines.push(`Dostava: ${formatEurFromCents(ctx.shippingCents)}`);
  }
  if ((ctx.discountCents ?? 0) > 0) {
    lines.push(`Popust: −${formatEurFromCents(ctx.discountCents!)}`);
  }
  lines.push(`Skupaj: ${formatEurFromCents(ctx.totalCents)}`);
  if (
    hasVatSnapshot({
      vatRateBps: ctx.vatRateBps,
      vatIncludedCents: ctx.vatIncludedCents,
    })
  ) {
    lines.push(
      `${vatIncludedLabel(ctx.vatRateBps!)}: ${formatEurFromCents(ctx.vatIncludedCents!)}`
    );
  }
  lines.push("");
  if (ctx.fulfillment === "pickup") {
    lines.push("Osebni prevzem");
    lines.push("Fortis Niche Atelier");
    lines.push(ATELIER_ADDRESS_FULL);
    lines.push(
      "Ko bo naročilo pripravljeno za prevzem, te obvestimo po e-pošti."
    );
  }
  lines.push("");
  lines.push("Pogodbene informacije in odstop");
  lines.push(
    `Veljajo pogoji poslovanja različice ${CONSUMER_TERMS_VERSION}. Ta e-pošta ni davčni račun.`
  );
  lines.push(
    "Kot potrošnik imate pravico v 14 dneh od prevzema blaga odstopiti od pogodbe brez navedbe razloga. Odstop: e-pošta, spletna funkcija ali standardni obrazec (ni obvezen). Neskladnost blaga uveljavljate ločeno od odstopa."
  );
  const base = durableSiteBase();
  lines.push(`${base}${CONSUMER_TERMS_PATH}`);
  lines.push(`${base}${DELIVERY_INFO_PATH}`);
  lines.push(`${base}${RETURNS_INFO_PATH}`);
  lines.push(`${base}${WITHDRAWAL_PATH}`);
  lines.push("");
  lines.push(COMPANY.brandName);
  lines.push(COMPANY.legalName);
  lines.push(COMPANY.addressLine);
  lines.push(`ID za DDV: ${COMPANY.vatId}`);
  lines.push(`Matična številka: ${COMPANY.registrationNumber}`);
  return lines.join("\n");
}

export type OrderEmailFixtureId =
  | "one-product"
  | "multi-product"
  | "long-name"
  | "missing-image"
  | "guest-pickup"
  | "test-order";

const SAMPLE_IMAGE =
  "https://yfqnwtilppzwtvgonukm.supabase.co/storage/v1/object/public/catalog/brand/fortis-niche-logo.png";

function baseFixture(
  overrides: Partial<OrderEmailContext> & {
    orderNumber: string;
    items: OrderEmailLine[];
  }
): OrderEmailContext {
  return {
    orderId: "00000000-0000-4000-8000-000000000001",
    email: "kupec@example.com",
    fullName: "Ana Primer",
    fulfillment: "pickup",
    subtotalCents: overrides.items.reduce((sum, i) => sum + i.line_cents, 0),
    shippingCents: 0,
    taxCents: 0,
    totalCents: overrides.items.reduce((sum, i) => sum + i.line_cents, 0),
    paidAt: "2026-03-28T10:15:00.000Z",
    createdAt: "2026-03-28T10:10:00.000Z",
    userId: "00000000-0000-4000-8000-000000000099",
    shippingAddress: null,
    ...overrides,
  };
}

/** Clearly fictional fixtures for local HTML preview only. */
export function orderEmailFixtures(): Record<
  OrderEmailFixtureId,
  OrderEmailContext
> {
  return {
    "one-product": baseFixture({
      orderNumber: "FT-20260328-A1B2",
      items: [
        {
          brand: "FORTIS",
          product_name: "Néo Sillage",
          volume_label: "100 ml",
          quantity: 1,
          unit_cents: 18900,
          line_cents: 18900,
          image_src: SAMPLE_IMAGE,
        },
      ],
    }),
    "multi-product": baseFixture({
      orderNumber: "FT-20260328-C3D4",
      items: [
        {
          brand: "FORTIS",
          product_name: "Néo Sillage",
          volume_label: "100 ml",
          quantity: 2,
          unit_cents: 18900,
          line_cents: 37800,
          image_src: SAMPLE_IMAGE,
        },
        {
          brand: "Almost Human",
          product_name: "Kinetic Aura",
          volume_label: "50 ml",
          quantity: 1,
          unit_cents: 9800,
          line_cents: 9800,
          image_src: SAMPLE_IMAGE,
        },
      ],
      subtotalCents: 47600,
      totalCents: 47600,
    }),
    "long-name": baseFixture({
      orderNumber: "FT-20260328-E5F6",
      items: [
        {
          brand: "Almost Human Studio Collection",
          product_name:
            "Ekstremno dolgo ime parfuma za preverjanje preloma vrstic v e-pošti",
          volume_label: "100 ml extrait de parfum",
          quantity: 1,
          unit_cents: 24500,
          line_cents: 24500,
          image_src: SAMPLE_IMAGE,
        },
      ],
    }),
    "missing-image": baseFixture({
      orderNumber: "FT-20260328-G7H8",
      items: [
        {
          brand: "FORTIS",
          product_name: "Parfum brez slike",
          volume_label: "100 ml",
          quantity: 1,
          unit_cents: 15000,
          line_cents: 15000,
          image_src: null,
        },
      ],
    }),
    "guest-pickup": baseFixture({
      orderNumber: "FT-20260328-I9J0",
      userId: null,
      email: "gost@example.com",
      fullName: "Gost Kupec",
      items: [
        {
          brand: "FORTIS",
          product_name: "Néo Sillage",
          volume_label: "100 ml",
          quantity: 1,
          unit_cents: 18900,
          line_cents: 18900,
          image_src: SAMPLE_IMAGE,
        },
      ],
    }),
    "test-order": baseFixture({
      orderNumber: "FT-TEST-0001",
      email: "test@example.com",
      fullName: "Testni Kupec",
      items: [
        {
          brand: "FORTIS",
          product_name: "Testni izdelek",
          volume_label: "10 ml",
          quantity: 1,
          unit_cents: 100,
          line_cents: 100,
          image_src: "/relative/local-path.png",
        },
      ],
      subtotalCents: 100,
      totalCents: 100,
    }),
  };
}
