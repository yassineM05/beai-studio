// Years of historical figures are signed integers: -570 is 570 BC.

/** -570 → "570 av. J.-C." ; 1643 → "1643". */
export function formatYear(year: number): string {
  return year < 0 ? `${Math.abs(year)} av. J.-C.` : String(year);
}

/** "570 – 495 av. J.-C.", "1643 – 1727", "1867 – ?" ; null when both are unknown. */
export function lifeSpan(birth: number | null, death: number | null): string | null {
  if (birth === null && death === null) return null;
  const plain = (y: number | null) => (y === null ? "?" : String(Math.abs(y)));
  if ((birth ?? -1) < 0 && (death ?? -1) < 0) return `${plain(birth)} – ${plain(death)} av. J.-C.`;
  const mark = (y: number | null) => (y === null ? "?" : formatYear(y));
  return `${mark(birth)} – ${mark(death)}`;
}
