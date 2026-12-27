import { ECB } from './api';
import type { Rate } from './schemas';

export const LAST_90_DAYS = `${ECB}eurofxref-hist-90d.xml`;
export const SINCE_1999 = `${ECB}eurofxref-hist.xml`;

/**
 * Turns the European Central Bank's file into a table like Frankfurter's.
 *
 * The file has one <Cube time="2026-12-24"> per working day. Inside are its rates:
 * <Cube currency="SGD" rate="1.3894"/> means that one euro cost 1.3894 Singapore dollars.
 */
export function readEcb(xml: string): Rate[] {
  const days = xml.split('<Cube time=').slice(1);
  return days.flatMap((day) => {
    const date = day.slice(1, 11);
    const rates = day.matchAll(/currency=['"]([A-Z]{3})['"] rate=['"]([\d.]+)['"]/g);
    return [...rates].map(([, quote, rate]) => ({ date, base: 'EUR', quote, rate: Number(rate) }));
  });
}
