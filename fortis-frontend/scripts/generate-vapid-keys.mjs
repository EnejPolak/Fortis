#!/usr/bin/env node
/**
 * Generate VAPID keys once for admin Web Push.
 * Does not write .env files — copy values manually.
 *
 *   node scripts/generate-vapid-keys.mjs
 */
import { createRequire } from "node:module";

// web-push is CJS — no ESM default export on Node 24+.
const require = createRequire(import.meta.url);
const webpush = require("web-push");

const keys = webpush.generateVAPIDKeys();
console.log("Add these to .env.local / Vercel (generate once, keep private key secret):\n");
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log(`VAPID_SUBJECT=mailto:fortisnicheatelier@gmail.com`);
console.log("\nDo not commit private keys. Do not regenerate on every deploy.");
