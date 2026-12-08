import assert from "node:assert/strict";
import {
  ORDER_INVOICE_MAX_BYTES,
  buildInvoiceStoragePath,
  invoiceSendDedupeKey,
  invoiceSendStatusLabel,
  isPdfBuffer,
  mapOutboxToInvoiceSendStatus,
  orderAllowsInvoiceUpload,
  sanitizeInvoiceFilename,
  sha256Hex,
} from "@/lib/commerce/invoice";
import {
  buildInvoiceEmailHtml,
  buildInvoiceEmailText,
  invoiceEmailSubject,
} from "@/lib/commerce/invoice-email";

assert.equal(ORDER_INVOICE_MAX_BYTES, 5 * 1024 * 1024);

assert.equal(isPdfBuffer(Buffer.from("%PDF-1.4\n")), true);
assert.equal(isPdfBuffer(Buffer.from([0xef, 0xbb, 0xbf, 0x25, 0x50, 0x44, 0x46, 0x2d])), true);
assert.equal(isPdfBuffer(Buffer.from("not a pdf")), false);
assert.equal(isPdfBuffer(Buffer.from("")), false);
assert.equal(isPdfBuffer(Buffer.from("%PD")), false);

const orderId = "3164adbd-fd17-46cc-9888-146bc633f5e2";
const versionId = "9ce51fe1-f86a-4f53-a19e-03d4a12bce2f";
assert.equal(
  buildInvoiceStoragePath(orderId, versionId),
  `${orderId}/${versionId}.pdf`
);
assert.throws(() => buildInvoiceStoragePath("evil/../path", versionId));
assert.throws(() => buildInvoiceStoragePath(orderId, "nope"));

assert.equal(sanitizeInvoiceFilename("../../secret.pdf"), "secret.pdf");
assert.equal(sanitizeInvoiceFilename("Račun 12.pdf"), "Račun 12.pdf");
assert.ok(sanitizeInvoiceFilename("noext").endsWith(".pdf"));

assert.equal(invoiceSendDedupeKey(versionId), `invoice:${versionId}`);

assert.equal(orderAllowsInvoiceUpload({ paymentStatus: "paid", paidAt: null }), true);
assert.equal(
  orderAllowsInvoiceUpload({
    paymentStatus: "pending",
    paidAt: "2026-01-01T00:00:00Z",
  }),
  true
);
assert.equal(
  orderAllowsInvoiceUpload({ paymentStatus: "pending", paidAt: null }),
  false
);
assert.equal(
  orderAllowsInvoiceUpload({ paymentStatus: "cancelled", paidAt: null }),
  false
);

assert.equal(mapOutboxToInvoiceSendStatus("sent"), "provider_accepted");
assert.equal(mapOutboxToInvoiceSendStatus("pending"), "queued");
assert.equal(mapOutboxToInvoiceSendStatus("failed"), "failed");
assert.equal(invoiceSendStatusLabel("provider_accepted"), "Sprejeto pri ponudniku e-pošte");

const subject = invoiceEmailSubject("FT-20261207-A3FE");
assert.equal(
  subject,
  "Račun za naročilo FT-20261207-A3FE | Fortis Niche Atelier"
);

const html = buildInvoiceEmailHtml({
  orderNumber: "FT-TEST",
  fullName: "Ana <script>",
  filename: "racun.pdf",
});
assert.match(html, /FT-TEST/);
assert.match(html, /prilogi/);
assert.doesNotMatch(html, /<script>/);
assert.match(html, /Ana &lt;script&gt;/);

const text = buildInvoiceEmailText({
  orderNumber: "FT-TEST",
  fullName: "Ana",
  filename: "racun.pdf",
});
assert.match(text, /FT-TEST/);
assert.match(text, /prilogi/);

const digest = sha256Hex(Buffer.from("%PDF-1.4"));
assert.equal(digest.length, 64);

console.log("invoice.test.ts: ok");
