// Which month a menu sheet is about, read from the dates printed on it.
export function dominantMenuMonth(text: string): number | null {
  const normalized = text.normalize('NFKC').replace(/\s/g, '');
  const counts = new Map<number, number>();
  for (const match of normalized.matchAll(/(1[0-2]|0?[1-9])月(?:3[01]|[12]\d|0?[1-9])日/g)) {
    const month = Number(match[1]);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** The sheet prints no year: take the one that puts the month closest to today. */
export function menuMonthValue(month: number, today: Date): string {
  const distance = (year: number) => Math.abs((year - today.getFullYear()) * 12 + month - 1 - today.getMonth());
  const year = [today.getFullYear(), today.getFullYear() + 1, today.getFullYear() - 1].sort((a, b) => distance(a) - distance(b))[0];
  return year + '-' + String(month).padStart(2, '0');
}
