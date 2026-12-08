/**
 * Manual invoice PDF helpers (upload validation + storage paths).
 * Does not generate invoices, invoice numbers, or tax calculations.
 */

import { createHash, randomUUID } from "node:crypto";
import {
  isAdminManagedOrder,
  isAdminManagedPaymentStatus,
} from "@/lib/commerce/admin-orders";

/** Private Supabase Storage bucket for invoice PDFs. */
export const ORDER_INVOICE_BUCKET = "order-invoices";

/**
 * Max upload size (5 MiB). Documented for Resend: total email ≤ ~40 MiB;
 * base64 in email_outbox jsonb needs headroom, so keep PDFs modest.
 */
export const ORDER_INVOICE_MAX_BYTES = 5 * 1024 * 1024;

export const ORDER_INVOICE_CONTENT_TYPE = "application/pdf";

export type InvoiceSendDisplayStatus =
  | "none"
  | "queued"
  | "provider_accepted"
  | "failed";

/** PDF magic header — do not trust extension or browser MIME alone. */
export function isPdfBuffer(buf: Buffer): boolean {
  if (buf.length < 5) return false;
  // Allow UTF-8 BOM then %PDF
  let offset = 0;
  if (
    buf.length >= 8 &&
    buf[0] === 0xef &&
    buf[1] === 0xbb &&
    buf[2] === 0xbf
  ) {
    offset = 3;
  }
  return buf.subarray(offset, offset + 5).toString("latin1") === "%PDF-";
}

export function sha256Hex(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

/** Strip path segments and unsafe characters for display / attachment name. */
export function sanitizeInvoiceFilename(raw: string): string {
  const base = raw.replace(/\\/g, "/").split("/").pop()?.trim() || "racun.pdf";
  const cleaned = base
    .replace(/[^\w.\- ()ščćžŠČĆŽäöüÄÖÜ]+/gi, "_")
    .replace(/_{2,}/g, "_")
    .slice(0, 180);
  if (/\.pdf$/i.test(cleaned)) return cleaned;
  return `${cleaned || "racun"}.pdf`;
}

/**
 * Server-generated path only: `{orderId}/{versionId}.pdf`.
 * Never accept client-supplied storage paths.
 */
export function buildInvoiceStoragePath(
  orderId: string,
  versionId: string
): string {
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuid.test(orderId) || !uuid.test(versionId)) {
    throw new Error("invalid_invoice_path_ids");
  }
  return `${orderId.toLowerCase()}/${versionId.toLowerCase()}.pdf`;
}

export function newInvoiceVersionId(): string {
  return randomUUID();
}

export function invoiceSendDedupeKey(sendOperationId: string): string {
  return `invoice:${sendOperationId}`;
}

export function orderAllowsInvoiceUpload(input: {
  paymentStatus?: string | null;
  paidAt?: string | null;
}): boolean {
  return isAdminManagedOrder(input);
}

export function mapOutboxToInvoiceSendStatus(
  outboxStatus: string | null | undefined
): InvoiceSendDisplayStatus {
  switch ((outboxStatus ?? "").toLowerCase()) {
    case "sent":
      return "provider_accepted";
    case "failed":
    case "skipped":
      return "failed";
    case "pending":
    case "sending":
      return "queued";
    default:
      return "queued";
  }
}

export function invoiceSendStatusLabel(
  status: InvoiceSendDisplayStatus
): string {
  switch (status) {
    case "provider_accepted":
      return "Sprejeto pri ponudniku e-pošte";
    case "failed":
      return "Pošiljanje ni uspelo";
    case "queued":
      return "V čakalni vrsti";
    default:
      return "Še ni poslano";
  }
}

/** Re-export for route gates without pulling payment-list helpers loosely. */
export { isAdminManagedPaymentStatus };
