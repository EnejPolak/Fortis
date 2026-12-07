/**
 * Render fictional order-confirmation HTML fixtures to disk.
 * Does not send mail and does not expose a public HTTP preview.
 *
 *   npx tsx scripts/preview-order-email.ts
 */
import fs from "node:fs";
import path from "node:path";
import {
  buildOrderPaidEmailHtml,
  orderEmailFixtures,
  orderPaidSubject,
} from "../src/lib/commerce/order-confirmation-email";

const root = path.join(__dirname, "..");
const outDir = path.join(root, "tmp", "order-email-previews");

fs.mkdirSync(outDir, { recursive: true });

const fixtures = orderEmailFixtures();
const indexRows: string[] = [];

for (const [id, ctx] of Object.entries(fixtures)) {
  const html = buildOrderPaidEmailHtml(ctx);
  const file = path.join(outDir, `${id}.html`);
  fs.writeFileSync(file, html, "utf8");
  indexRows.push(
    `<li><a href="./${id}.html">${id}</a> — ${orderPaidSubject(ctx.orderNumber)}</li>`
  );
  console.log(`wrote ${path.relative(root, file)}`);
}

const index = `<!DOCTYPE html>
<html lang="sl">
<head>
  <meta charset="utf-8" />
  <title>Order email previews (fictional)</title>
</head>
<body style="font-family:system-ui;background:#121211;color:#F3F3ED;padding:2rem;">
  <h1>Order confirmation previews</h1>
  <p>Fictional fixtures only. Not a public endpoint.</p>
  <ul>${indexRows.join("\n")}</ul>
</body>
</html>`;

fs.writeFileSync(path.join(outDir, "index.html"), index, "utf8");
console.log(`\nOpen: ${path.join(outDir, "index.html")}`);
