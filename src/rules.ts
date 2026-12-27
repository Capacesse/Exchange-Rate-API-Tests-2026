import { average, distances, lastDigit } from './average';
import { daysBetween } from './days';
import type { Rate, RateWithBanks } from './schemas';

/**
 * Rules that every table must follow, whatever the rates are today.
 *
 * Each function returns a list of problems in plain English. An empty list means that all is well.
 */

/** The rows of two tables that are not the same. */
export function differences(expected: Rate[], actual: Rate[]): string[] {
  const byRow = (table: Rate[]) => new Map(table.map((r) => [`${r.date} ${r.base} to ${r.quote}`, r.rate]));
  const [left, right] = [byRow(expected), byRow(actual)];
  return [...new Set([...left.keys(), ...right.keys()])]
    .filter((row) => left.get(row) !== right.get(row))
    .map((row) => `${row}: expected ${left.get(row) ?? 'no rate'}, got ${right.get(row) ?? 'no rate'}`);
}

/** Every currency appears once, and all rows start from the same currency. */
export function mixedUpRows(table: Rate[], base: string): string[] {
  const seen = new Set<string>();
  return table.flatMap((r) => {
    const problems = r.base === base ? [] : [`${r.quote}: starts from ${r.base}, not from ${base}`];
    if (seen.has(r.quote)) problems.push(`${r.quote}: listed twice`);
    seen.add(r.quote);
    return problems;
  });
}

/** A rate is at most 14 days old. Some banks publish a day ahead, so tomorrow is allowed. */
export function wrongDays(table: RateWithBanks[], today: string): string[] {
  const check = (name: string, date: string) => {
    const age = daysBetween(date, today);
    if (age > 14) return [`${name}: ${date} is ${age} days old`];
    return age < -1 ? [`${name}: ${date} is in the future`] : [];
  };
  return table.flatMap((r) => [
    ...check(r.quote, r.date),
    ...(r.providers ?? []).flatMap((p) => check(`${r.quote} from ${p.key}`, p.date)),
  ]);
}

/** The number of digits depends on the size of the rate. */
export function wrongDigits(table: Rate[]): string[] {
  return table.flatMap(({ quote, rate }) => {
    const steps = rate / lastDigit(rate);
    return Math.abs(steps - Math.round(steps)) < 1e-6 ? [] : [`${quote}: ${rate} has too many digits`];
  });
}

/**
 * Every rate must be the average of the central banks' figures.
 *
 * The age of a figure is measured on the newest day in the table, but never on a day in the future.
 */
export function notTheAverage(table: RateWithBanks[], today: string): string[] {
  const newest = table
    .flatMap((r) => r.providers ?? [])
    .map((p) => p.date)
    .sort()
    .at(-1)!;
  return offAverage(table, () => (newest < today ? newest : today));
}

/**
 * The same for rates that were asked for without the figures of the banks. There, the age of a figure
 * is measured on the day of the rate.
 */
export function plainNotTheAverage(plain: Rate[], withBanks: RateWithBanks[]): string[] {
  const figures = new Map(withBanks.map((r) => [r.quote, r.providers]));
  return offAverage(
    plain.map((r) => ({ ...r, providers: figures.get(r.quote) })),
    (r) => r.date,
  );
}

/** Currencies with a fixed rate do not use the average, and all their figures are marked as excluded. */
function offAverage(table: RateWithBanks[], dayFor: (row: Rate) => string): string[] {
  return table.flatMap((row) => {
    const { quote, rate, providers = [] } = row;
    if (providers.every((p) => p.excluded)) return [];
    const expected = average(providers, dayFor(row));
    // The figures are rounded, so the last digit may be off by one. The little extra is for the computer's
    // own arithmetic, which says that 63.81 - 63.809 is 0.0010000000000047748.
    const tolerance = lastDigit(Math.max(rate, ...providers.filter((p) => !p.excluded).map((p) => p.rate))) * 1.001;
    return Math.abs(rate - expected) <= tolerance ? [] : [`${quote}: the rate is ${rate}, but the average is ${expected.toPrecision(6)}`];
  });
}

/** How many rates change if the figures of the banks are asked for, and by how many percent at most. */
export function changes(plain: Rate[], withBanks: Rate[]): { rates: number; most: number } {
  const other = new Map(withBanks.map((r) => [r.quote, r.rate]));
  const percent = plain.map((r) => Math.abs(other.get(r.quote)! / r.rate - 1) * 100).filter((p) => p > 0);
  return { rates: percent.length, most: Number(Math.max(0, ...percent).toFixed(3)) };
}

/** A figure is left out if, and only if, it is too far from the others. Within 1% of the limit, either is fine. */
export function wrongOutliers(table: RateWithBanks[]): string[] {
  return table.flatMap(({ quote, providers = [] }) => {
    if (providers.every((p) => p.excluded)) return [];
    const far = distances(providers);
    return providers.flatMap((p, i) => {
      if (p.excluded && far[i] < 0.99) return [`${quote}: the figure from ${p.key} was left out, but it is close to the others`];
      return !p.excluded && far[i] > 1.01 ? [`${quote}: the figure from ${p.key} counts, but it is far from the others`] : [];
    });
  });
}

/** The table for another currency must follow from the one for the US dollar, apart from rounding. */
export function wrongConversions(perDollar: Rate[], other: Rate[]): string[] {
  const dollar = new Map(perDollar.map((r) => [r.quote, r.rate]));
  const rounding = (rate: number) => lastDigit(rate) / 2 / rate; // for example 0.00005 / 1.2997
  return other.flatMap(({ base, quote, rate }) => {
    const [from, to] = [dollar.get(base), dollar.get(quote)];
    if (!from || !to) return [`${quote}: not in the table for the US dollar`];
    const tolerance = rounding(rate) + rounding(from) + rounding(to);
    return Math.abs(rate / (to / from) - 1) <= tolerance
      ? []
      : [`1 ${base} is ${rate} ${quote}, but it should be ${(to / from).toPrecision(6)}`];
  });
}

/** The rate of a month is the average of its days. */
export function wrongMonth(days: Rate[], month: Rate[]): string[] {
  return month.flatMap(({ quote, rate }) => {
    const rates = days.filter((r) => r.quote === quote).map((r) => r.rate);
    if (rates.length === 0) return quote === days[0].base ? [] : [`${quote}: has a month, but no days`];
    const mean = rates.reduce((a, b) => a + b) / rates.length;
    return Math.abs(rate - mean) <= lastDigit(rate) * 0.501
      ? []
      : [`${quote}: the month has ${rate}, but its days average ${mean.toPrecision(6)}`];
  });
}
