/**
 * Merchant notification email for newly paid orders.
 * Reuses FORTIS transactional email tokens; not a customer invoice.
 */

import { ATELIER_ADDRESS_FULL } from "@/lib/commerce/atelier";
import { COMPANY } from "@/lib/commerce/company";
import { formatEurFromCents } from "@/lib/commerce/money";
import {
  formatOrderDateLjubljana,
  getFortisLogoUrl,
  type OrderEmailContext,
} from "@/lib/commerce/order-confirmation-email";
import { escapeHtml } from "@/lib/commerce/stock-alerts";
import { hasVatSnapshot, vatIncludedLabel } from "@/lib/commerce/vat";
import { getSiteUrl } from "@/lib/site";

const COLORS = {
  bg: "#121211",
  text: "#F3F3ED",
  muted: "#B5B5AA",
  divider: "#34342F",
  olive: "#A3A078",
  oliveText: "#121211",
} as const;

export type MerchantOrderEmailContext = OrderEmailContext & {
  phone?: string | null;
  notes?: string | null;
  /**
   * Override admin CTA href. Use `null` to hide the button (e.g. sample tests).
   * Omit to keep the default `/admin/narocila/{orderNumber}` link.
   */
  adminCtaHref?: string | null;
  /** Optional banner for sample/test notifications (no real purchase). */
  testNotice?: string | null;
};

export function getMerchantOrderEmail(): string | null {
  const v = process.env.MERCHANT_ORDER_EMAIL?.trim();
  if (!v || !v.includes("@")) return null;
  return v.toLowerCase();
}

export function merchantOrderPaidSubject(orderNumber: string): string {
  return `Novo plačano naročilo #${orderNumber} | Fortis`;
}

export function formatOrderDateTimeLjubljana(
  iso: string | null | undefined
): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("sl-SI", {
    timeZone: "Europe/Ljubljana",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function adminOrderUrl(orderNumber: string): string | null {
  const site = getSiteUrl();
  if (!site) return null;
  return `${site.replace(/\/$/, "")}/admin/narocila/${encodeURIComponent(orderNumber)}`;
}

function logoHtml(): string {
  const logo = getFortisLogoUrl();
  if (logo) {
    return `<img src="${escapeHtml(logo)}" alt="Fortis" width="120" style="display:block;width:120px;height:auto;max-width:120px;border:0;margin:0 auto;" />`;
  }
  return `<div style="font-family:Georgia,'Times New Roman',serif;font-size:28px;letter-spacing:0.18em;color:${COLORS.text};text-align:center;">FORTIS</div>`;
}

function productRows(ctx: MerchantOrderEmailContext): string {
  return ctx.items
    .map((item) => {
      const unitCents =
        item.unit_cents ??
        (item.quantity > 0
          ? Math.round(item.line_cents / item.quantity)
          : item.line_cents);
      return `
        <tr>
          <td style="padding:12px 0;border-bottom:1px solid ${COLORS.divider};font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.45;color:${COLORS.text};">
            <div style="color:${COLORS.muted};font-size:12px;text-transform:uppercase;letter-spacing:0.04em;">${escapeHtml(item.brand)}</div>
            <div style="margin:4px 0;">${escapeHtml(item.product_name)}</div>
            <div style="color:${COLORS.muted};">${escapeHtml(item.volume_label)} · Količina ${escapeHtml(String(item.quantity))} · ${escapeHtml(formatEurFromCents(unitCents))}</div>
          </td>
          <td align="right" valign="top" style="padding:12px 0;border-bottom:1px solid ${COLORS.divider};font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:${COLORS.text};">
            ${escapeHtml(formatEurFromCents(item.line_cents))}
          </td>
        </tr>`;
    })
    .join("");
}

export function buildMerchantOrderPaidEmailHtml(
  ctx: MerchantOrderEmailContext
): string {
  const when =
    formatOrderDateTimeLjubljana(ctx.paidAt ?? ctx.createdAt) ||
    formatOrderDateLjubljana(ctx.paidAt ?? ctx.createdAt);
  const cta =
    ctx.adminCtaHref === null
      ? null
      : typeof ctx.adminCtaHref === "string" && ctx.adminCtaHref.trim()
        ? ctx.adminCtaHref.trim()
        : adminOrderUrl(ctx.orderNumber);
  const ctaLabel =
    ctx.adminCtaHref && ctx.adminCtaHref.includes("/admin/nastavitve")
      ? "Odpri nastavitve"
      : "Odpri naročilo";
  const note = ctx.notes?.trim() || "";
  const phone = ctx.phone?.trim() || "";
  const testNotice = ctx.testNotice?.trim() || "";
  const fulfillment =
    ctx.fulfillment === "pickup"
      ? `Osebni prevzem · Fortis Niche Atelier · ${ATELIER_ADDRESS_FULL}`
      : ctx.shippingServiceLabel?.trim() || "Dostava na naslov";

  return `<!DOCTYPE html>
<html lang="sl" style="margin:0;padding:0;height:auto !important;">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>${escapeHtml(merchantOrderPaidSubject(ctx.orderNumber))}</title>
</head>
<body style="margin:0;padding:0;width:100% !important;height:auto !important;background:${COLORS.bg};-webkit-text-size-adjust:100%;">
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;color:transparent;mso-hide:all;">
    Novo plačano naročilo #${escapeHtml(ctx.orderNumber)}.
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;background:${COLORS.bg};">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse;">
          <tr>
            <td align="center" style="padding:0 0 28px;">${logoHtml()}</td>
          </tr>
          ${
            testNotice
              ? `<tr><td style="padding:12px 14px 20px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:${COLORS.olive};border:1px solid ${COLORS.divider};">${escapeHtml(testNotice)}</td></tr>`
              : ""
          }
          <tr>
            <td style="padding:0 0 12px;font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:1.25;color:${COLORS.text};">
              Novo naročilo.
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 8px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:${COLORS.text};">
              Naročilo <strong>#${escapeHtml(ctx.orderNumber)}</strong>
            </td>
          </tr>
          ${
            when
              ? `<tr><td style="padding:0 0 20px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:${COLORS.muted};">${escapeHtml(when)}</td></tr>`
              : ""
          }
          <tr>
            <td style="padding:20px 0 8px;border-top:1px solid ${COLORS.divider};font-family:Georgia,'Times New Roman',serif;font-size:18px;color:${COLORS.text};">
              Kupec
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 16px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.55;color:${COLORS.text};">
              ${escapeHtml(ctx.fullName)}<br/>
              ${escapeHtml(ctx.email)}
              ${phone ? `<br/>${escapeHtml(phone)}` : ""}
            </td>
          </tr>
          <tr>
            <td style="padding:8px 0 0;border-top:1px solid ${COLORS.divider};">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                ${productRows(ctx)}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 0 0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="padding:6px 0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:${COLORS.muted};">Znesek izdelkov</td>
                  <td align="right" style="padding:6px 0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:${COLORS.text};">${escapeHtml(formatEurFromCents(ctx.subtotalCents))}</td>
                </tr>
                <tr>
                  <td style="padding:6px 0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:${COLORS.muted};">${escapeHtml(ctx.fulfillment === "pickup" && ctx.shippingCents === 0 ? "Osebni prevzem — brezplačno" : ctx.fulfillment === "pickup" ? "Osebni prevzem" : "Dostava")}</td>
                  <td align="right" style="padding:6px 0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:${COLORS.text};">${escapeHtml(formatEurFromCents(ctx.shippingCents))}</td>
                </tr>
                <tr>
                  <td style="padding:10px 0 0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:16px;font-weight:600;color:${COLORS.text};">Skupaj</td>
                  <td align="right" style="padding:10px 0 0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:16px;font-weight:600;color:${COLORS.text};">${escapeHtml(formatEurFromCents(ctx.totalCents))}</td>
                </tr>
                ${
                  hasVatSnapshot({
                    vatRateBps: ctx.vatRateBps,
                    vatIncludedCents: ctx.vatIncludedCents,
                  })
                    ? `<tr>
                  <td style="padding:6px 0 0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:13px;color:${COLORS.muted};">${escapeHtml(vatIncludedLabel(ctx.vatRateBps!))}</td>
                  <td align="right" style="padding:6px 0 0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:13px;color:${COLORS.muted};">${escapeHtml(formatEurFromCents(ctx.vatIncludedCents!))}</td>
                </tr>`
                    : ""
                }
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:18px;color:${COLORS.text};">
              Prevzem / dostava
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 8px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.55;color:${COLORS.text};">
              ${escapeHtml(fulfillment)}
            </td>
          </tr>
          ${
            note
              ? `<tr><td style="padding:16px 0 0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:${COLORS.muted};">Opomba kupca<br/><span style="color:${COLORS.text};">${escapeHtml(note)}</span></td></tr>`
              : ""
          }
          ${
            cta
              ? `<tr><td align="center" style="padding:28px 0 8px;"><a href="${escapeHtml(cta)}" style="display:inline-block;min-height:44px;line-height:44px;padding:0 28px;background:${COLORS.olive};color:${COLORS.oliveText};font-family:Inter,Helvetica,Arial,sans-serif;font-size:15px;font-weight:600;text-decoration:none;border-radius:2px;">${escapeHtml(ctaLabel)}</a></td></tr>`
              : ""
          }
          <tr>
            <td style="padding:32px 0 0;border-top:1px solid ${COLORS.divider};font-family:Inter,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:${COLORS.muted};">
              ${escapeHtml(COMPANY.brandName)} · interno obvestilo o plačanem naročilu (ni davčni dokument).
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildMerchantOrderPaidEmailText(
  ctx: MerchantOrderEmailContext
): string {
  const lines = [
    "Novo naročilo.",
    `Naročilo #${ctx.orderNumber}`,
    `Kupec: ${ctx.fullName} <${ctx.email}>`,
    `Skupaj: ${formatEurFromCents(ctx.totalCents)}`,
  ];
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
  lines.push(`Fulfillment: ${ctx.fulfillment}`);
  if (ctx.testNotice?.trim()) lines.unshift(ctx.testNotice.trim());
  if (ctx.notes?.trim()) lines.push(`Opomba: ${ctx.notes.trim()}`);
  const cta =
    ctx.adminCtaHref === null
      ? null
      : typeof ctx.adminCtaHref === "string" && ctx.adminCtaHref.trim()
        ? ctx.adminCtaHref.trim()
        : adminOrderUrl(ctx.orderNumber);
  if (cta) lines.push(cta);
  return lines.join("\n");
}
