function sloveneCountForm(
  count: number,
  forms: { one: string; dual: string; few: string; other: string }
): string {
  const n = Math.abs(Math.trunc(count));
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 19) return forms.other;
  if (mod10 === 1) return forms.one;
  if (mod10 === 2) return forms.dual;
  if (mod10 === 3 || mod10 === 4) return forms.few;
  return forms.other;
}

/** Slovenian count label for “parfum”. */
export function perfumeCountLabel(count: number): string {
  const n = Math.abs(Math.trunc(count));
  return `${n} ${sloveneCountForm(n, {
    one: "parfum",
    dual: "parfuma",
    few: "parfumi",
    other: "parfumov",
  })}`;
}

/** Unit word for pieces (“kos / kosa / kosi / kosov”). */
export function unitWord(count: number): string {
  return sloveneCountForm(count, {
    one: "kos",
    dual: "kosa",
    few: "kosi",
    other: "kosov",
  });
}

export function unitCountLabel(count: number): string {
  const n = Math.abs(Math.trunc(count));
  return `${n} ${unitWord(n)}`;
}
