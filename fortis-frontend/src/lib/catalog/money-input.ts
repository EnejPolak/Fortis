/** Client-safe EUR text → cents parsing (Slovenian comma decimal). */
export function parseEurToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const euros = Number(cleaned);
  if (!Number.isFinite(euros) || euros <= 0) return null;
  return Math.round(euros * 100);
}
