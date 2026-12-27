import type { Rate } from './schemas';

/** Turns a table in CSV form into rows: date,base,quote,rate and then one line per rate. */
export function readCsv(csv: string): Rate[] {
  const [header, ...lines] = csv.trim().split('\n');
  if (header !== 'date,base,quote,rate') throw new Error(`Unknown CSV header: ${header.slice(0, 100)}`);
  return lines.map((line) => line.split(',')).map(([date, base, quote, rate]) => ({ date, base, quote, rate: Number(rate) }));
}
