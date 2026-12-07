import { COMPANY } from "@/lib/commerce/company";
import { escapeHtml } from "@/lib/commerce/stock-alerts";

export type WithdrawalAckContext = {
  fullName: string;
  email: string;
  orderNumber: string | null;
  products: string | null;
  orderOrReceiptDate: string | null;
  message: string | null;
  /** ISO timestamp of submission (server). */
  submittedAt: string;
  noticeId: string;
};

function formatLjubljana(iso: string): string {
  try {
    return new Intl.DateTimeFormat("sl-SI", {
      timeZone: "Europe/Ljubljana",
      dateStyle: "medium",
      timeStyle: "medium",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function withdrawalAckSubject(): string {
  return `Potrdilo o prejemu odstopa od pogodbe | ${COMPANY.brandName}`;
}

export function buildWithdrawalAckEmailHtml(ctx: WithdrawalAckContext): string {
  const submitted = formatLjubljana(ctx.submittedAt);
  const rows: Array<[string, string]> = [
    ["Ime in priimek", ctx.fullName],
    ["E-pošta", ctx.email],
    ["Številka naročila", ctx.orderNumber || "—"],
    ["Izdelki", ctx.products || "—"],
    ["Datum prejema blaga", ctx.orderOrReceiptDate || "—"],
    ["Dodatno sporočilo", ctx.message || "—"],
    ["Datum in ura oddaje", submitted],
    ["Referenca obvestila", ctx.noticeId],
  ];

  const body = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 12px 6px 0;vertical-align:top;color:#B5B5AA;">${escapeHtml(label)}</td><td style="padding:6px 0;vertical-align:top;color:#F3F3ED;">${escapeHtml(value)}</td></tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="sl">
<body style="margin:0;padding:24px;background:#121211;color:#F3F3ED;font-family:Georgia,serif;">
  <p style="margin:0 0 12px;">Spoštovani/a ${escapeHtml(ctx.fullName)},</p>
  <p style="margin:0 0 16px;">
    potrjujemo prejem vašega spletnega obvestila o odstopu od pogodbe.
    To potrdilo je poslano na trajnem nosilcu podatkov (e-pošta) in vključuje
    vsebino obvestila ter datum in uro oddaje.
  </p>
  <p style="margin:0 0 16px;color:#B5B5AA;">
    Oddaja obvestila <strong style="color:#F3F3ED;">ne pomeni</strong> samodejnega
    vračila denarja, preklica zaloge ali zaključka zadeve. Naročilo bomo
    pregledali in vas obvestili o nadaljnjih korakih.
  </p>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;">
    ${body}
  </table>
  <p style="margin:24px 0 0;color:#B5B5AA;font-size:14px;">
    ${escapeHtml(COMPANY.brandName)}<br/>
    ${escapeHtml(COMPANY.legalName)}<br/>
    ${escapeHtml(COMPANY.addressLine)}
  </p>
</body>
</html>`;
}

export function buildWithdrawalAckEmailText(ctx: WithdrawalAckContext): string {
  return [
    `Spoštovani/a ${ctx.fullName},`,
    "",
    "Potrjujemo prejem vašega spletnega obvestila o odstopu od pogodbe.",
    "Oddaja ne pomeni samodejnega vračila denarja ali preklica naročila.",
    "",
    `Ime in priimek: ${ctx.fullName}`,
    `E-pošta: ${ctx.email}`,
    `Številka naročila: ${ctx.orderNumber || "—"}`,
    `Izdelki: ${ctx.products || "—"}`,
    `Datum prejema blaga: ${ctx.orderOrReceiptDate || "—"}`,
    `Dodatno sporočilo: ${ctx.message || "—"}`,
    `Datum in ura oddaje: ${formatLjubljana(ctx.submittedAt)}`,
    `Referenca: ${ctx.noticeId}`,
    "",
    COMPANY.brandName,
    COMPANY.legalName,
    COMPANY.addressLine,
  ].join("\n");
}
