const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** "2022-01-19" → "19 JAN 2022" (date line on a stamp). */
export function stampDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const [y, m, d] = iso.split("-");
  const mi = Number(m) - 1;
  return y && MONTHS[mi] && d ? `${d} ${MONTHS[mi]} ${y}` : null;
}

export function spacedNumber(n: string) {
  const m = /^EP(\d{7})([AB]\d)?$/.exec(n);
  return m ? `EP ${m[1]}${m[2] ? ` ${m[2]}` : ""}` : n;
}
