const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Calendar date in India (YYYY-MM-DD). Application windows open and close on Indian dates. */
export function istDate(now = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** True for a real calendar date written as YYYY-MM-DD (rejects 2026-02-31). */
export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Whole calendar days in India from now until the given date (0 = today). */
export function daysUntil(iso: string, now = new Date()): number {
  return Math.round((Date.parse(iso) - Date.parse(istDate(now))) / 86_400_000);
}
