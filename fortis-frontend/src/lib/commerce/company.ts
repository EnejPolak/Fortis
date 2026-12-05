import { ATELIER_ADDRESS_FULL } from "@/lib/commerce/atelier";

/**
 * Legal / footer company details for transactional email.
 * Keep this the single source for order confirmation footers.
 */
export const COMPANY = {
  brandName: "Fortis Niche Atelier",
  legalName: "FORTIS NICHE ATELIER, prodaja in svetovanje, Lan Kraševec s.p.",
  addressLine: ATELIER_ADDRESS_FULL,
  vatId: "SI22587721",
  registrationNumber: "7356340000",
} as const;

/** Prefer an explicit support inbox; otherwise the address part of EMAIL_FROM. */
export function getConfiguredSupportEmail(): string | null {
  const explicit =
    process.env.SUPPORT_EMAIL?.trim() ||
    process.env.ORDER_SUPPORT_EMAIL?.trim();
  if (explicit && explicit.includes("@")) return explicit.toLowerCase();

  for (const key of ["EMAIL_FROM", "ORDER_NOTIFY_FROM", "RESEND_FROM"] as const) {
    const raw = process.env[key]?.trim();
    if (!raw) continue;
    const match = raw.match(/<([^>]+)>/) ?? raw.match(/([^\s<>]+@[^\s<>]+)/);
    const email = match?.[1]?.trim().toLowerCase();
    if (email && email.includes("@") && !email.endsWith("@resend.dev")) {
      return email;
    }
  }
  return null;
}
