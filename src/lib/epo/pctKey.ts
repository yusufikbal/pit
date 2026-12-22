/** "EP2014068913", "2014EP68913", "WO2014EP068913" → "EP2014-68913" (office, year, serial without leading zeros). */
export function pctKey(s: string): string | null {
  const u = s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(WO|PCT)(?=\d{4}[A-Z]{2}|[A-Z]{2}\d)/, "");
  const a = /^([A-Z]{2})(\d{4})(\d+)$/.exec(u);
  if (a) return `${a[1]}${a[2]}-${Number(a[3])}`;
  const b = /^(\d{4})([A-Z]{2})(\d+)$/.exec(u);
  if (b) return `${b[2]}${b[1]}-${Number(b[3])}`;
  return null;
}
