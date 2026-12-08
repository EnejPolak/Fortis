/**
 * Branded Slovenian invoice-delivery email (PDF attached by outbox layer).
 * Separate from order confirmation — never regenerates that mail.
 */

import { COMPANY, getConfiguredSupportEmail } from "@/lib/commerce/company";
import { escapeHtml } from "@/lib/commerce/stock-alerts";

const COLORS = {
  bg: "#121211",
  text: "#F3F3ED",
  muted: "#B5B5AA",
  divider: "#34342F",
  olive: "#A3A078",
} as const;

export type InvoiceEmailContext = {
  orderNumber: string;
  fullName: string;
  filename: string;
};

export function invoiceEmailSubject(orderNumber: string): string {
  return `Račun za naročilo ${orderNumber} | Fortis Niche Atelier`;
}

export function buildInvoiceEmailHtml(ctx: InvoiceEmailContext): string {
  const support = getConfiguredSupportEmail();
  const name = escapeHtml(ctx.fullName || "stranka");
  const orderNumber = escapeHtml(ctx.orderNumber);
  const filename = escapeHtml(ctx.filename);

  return `<!DOCTYPE html>
<html lang="sl">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width"/></head>
<body style="margin:0;padding:0;background:${COLORS.bg};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${COLORS.bg};">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" style="max-width:560px;border-collapse:collapse;">
          <tr>
            <td style="padding:0 0 28px;">
              <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:22px;letter-spacing:0.04em;color:${COLORS.text};">
                ${escapeHtml(COMPANY.brandName)}
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 16px;">
              <p style="margin:0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;color:${COLORS.text};">
                Spoštovani/a ${name},
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 16px;">
              <p style="margin:0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.7;color:${COLORS.muted};">
                v prilogi vam pošiljamo račun za naročilo
                <strong style="color:${COLORS.text};">${orderNumber}</strong>
                (datoteka <span style="color:${COLORS.text};">${filename}</span>).
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 28px;">
              <p style="margin:0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.7;color:${COLORS.muted};">
                Če potrebujete pomoč glede računa ali naročila, nam pišite
                ${
                  support
                    ? `na <a href="mailto:${escapeHtml(support)}" style="color:${COLORS.olive};">${escapeHtml(support)}</a>`
                    : "na naš kontaktni e-poštni naslov"
                }.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 0 0;border-top:1px solid ${COLORS.divider};">
              <p style="margin:0 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:14px;color:${COLORS.text};">
                ${escapeHtml(COMPANY.brandName)}
              </p>
              <p style="margin:0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:${COLORS.muted};">
                ${escapeHtml(COMPANY.legalName)}<br/>
                ${escapeHtml(COMPANY.addressLine)}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildInvoiceEmailText(ctx: InvoiceEmailContext): string {
  const support = getConfiguredSupportEmail();
  const lines = [
    `Spoštovani/a ${ctx.fullName || "stranka"},`,
    "",
    `v prilogi vam pošiljamo račun za naročilo ${ctx.orderNumber} (datoteka ${ctx.filename}).`,
    "",
    support
      ? `Za vprašanja glede računa ali naročila nam pišite na ${support}.`
      : "Za vprašanja glede računa ali naročila nam pišite na naš kontaktni e-poštni naslov.",
    "",
    COMPANY.brandName,
    COMPANY.legalName,
    COMPANY.addressLine,
  ];
  return lines.join("\n");
}
