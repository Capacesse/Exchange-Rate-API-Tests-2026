/** Days are written as in the answers of the services, such as 2026-12-26. */

const DAY = 24 * 60 * 60 * 1000;
export const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY;

/** The date that many days before, or after for a negative number. */
export function daysBefore(day: string, days: number): string {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

/** The last Sunday before this day, at least so many days ago. */
export function sundayBefore(day: string, atLeast = 1): string {
  const latest = daysBefore(day, atLeast);
  return daysBefore(latest, new Date(latest).getUTCDay());
}

/** The first and the last day of the month before this day. */
export function lastMonth(day: string): { from: string; to: string } {
  const to = daysBefore(`${day.slice(0, 7)}-01`, 1);
  return { from: `${to.slice(0, 7)}-01`, to };
}
