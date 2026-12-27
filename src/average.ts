import { daysBetween } from './days';
import type { Figure } from './schemas';

/**
 * How Frankfurter turns the figures of many central banks into one rate, written again from its
 * published method: https://frankfurter.dev/methodology/
 */

const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0);

/** A figure counts in full for three days, then less and less. */
const weight = (age: number) => Math.exp(-0.5 * Math.max(age - 3, 0));

/** The average of the figures that count. Their age is measured on the given day. */
export function average(figures: Figure[], day: string): number {
  const counted = figures.filter((f) => !f.excluded);
  const weights = counted.map((f) => weight(daysBetween(f.date, day)));
  return sum(counted.map((f, i) => f.rate * weights[i])) / sum(weights);
}

/** The middle figure. If there are two, the service takes the upper one. */
const middle = (numbers: number[]) => numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)];

/**
 * With four banks or more, a figure is left out if it is too far from the middle one: by more than
 * 5%, and by more than ten times the usual distance.
 *
 * Returns how far each figure is, where 1 is the limit.
 */
export function distances(figures: Figure[]): number[] {
  if (figures.length < 4) return figures.map(() => 0);
  const centre = middle(figures.map((f) => f.rate));
  const usual = middle(figures.map((f) => Math.abs(f.rate - centre)));
  const limit = Math.max(10 * usual, 0.05 * centre);
  return figures.map((f) => Math.abs(f.rate - centre) / limit);
}

/** The last digit that a rate of this size has: 1.2345, 23.456, 123.45 or 5432. Up to 1, it has five digits. */
export function lastDigit(rate: number): number {
  if (rate > 5000) return 1;
  if (rate > 80) return 0.01;
  if (rate > 20) return 0.001;
  if (rate > 1) return 0.0001;
  return 10 ** (Math.floor(Math.log10(rate)) - 4);
}
