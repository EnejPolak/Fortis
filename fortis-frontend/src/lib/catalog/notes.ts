/** Parse unstructured English notes into pyramid fields when possible. */

export function splitNotesPyramid(notes: string): {
  top: string;
  heart: string;
  base: string;
  unstructured: string;
} {
  const raw = notes.trim();
  if (!raw) {
    return { top: "", heart: "", base: "", unstructured: "" };
  }

  const top =
    matchSection(raw, /(?:TOP\s*NOTES?|Top notes)\s*:?\s*/i) ?? "";
  const heart =
    matchSection(
      raw,
      /(?:MIDDLE\s*NOTES?|HEART\s*NOTES?|Heart notes|Middle notes)\s*:?\s*/i
    ) ?? "";
  const base =
    matchSection(raw, /(?:BASE\s*NOTES?|Base notes)\s*:?\s*/i) ?? "";

  if (top || heart || base) {
    return { top: top.trim(), heart: heart.trim(), base: base.trim(), unstructured: "" };
  }

  return { top: "", heart: "", base: "", unstructured: raw };
}

function matchSection(text: string, startRe: RegExp): string | null {
  const start = text.search(startRe);
  if (start < 0) return null;
  const after = text.slice(start).replace(startRe, "");
  const next = after.search(
    /(?:TOP\s*NOTES?|MIDDLE\s*NOTES?|HEART\s*NOTES?|BASE\s*NOTES?|Top notes|Heart notes|Middle notes|Base notes)\s*:?/i
  );
  return (next >= 0 ? after.slice(0, next) : after).trim();
}

export function composeNotesField(input: {
  top: string;
  heart: string;
  base: string;
  unstructured: string;
}): string {
  if (input.unstructured.trim()) return input.unstructured.trim();
  const parts: string[] = [];
  if (input.top.trim()) parts.push(`Top notes:\n${input.top.trim()}`);
  if (input.heart.trim()) parts.push(`Heart notes:\n${input.heart.trim()}`);
  if (input.base.trim()) parts.push(`Base notes:\n${input.base.trim()}`);
  return parts.join("\n\n");
}
