/** Detect Supabase plan / cached-egress restriction errors. */
export function isSupabaseQuotaRestriction(
  message: string | null | undefined
): boolean {
  const text = message ?? "";
  return /exceed_cached_egress_quota|exceed_[a-z_]*quota|restricted due to the following violations|\b402\b/i.test(
    text
  );
}

export const CATALOG_PREVIEW_NOTICE =
  "Katalog je trenutno na voljo samo za ogled. Naročila so začasno onemogočena.";
