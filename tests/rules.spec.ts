/**
 * Do the checks notice anything? Each test takes a saved answer, breaks it in one way, and expects
 * the matching check to complain about exactly that. Runs offline only.
 */
import { readRecording } from '../src/api';
import { average, distances } from '../src/average';
import { daysBefore, lastMonth } from '../src/days';
import { LAST_90_DAYS, readEcb } from '../src/ecb';
import { expect, test } from '../src/fixtures';
import * as rules from '../src/rules';
import { currencyList, rateTable, rateTableWithBanks, type Figure, type Rate, type RateWithBanks } from '../src/schemas';

/** The day on which the answers were saved, and what the tests asked for on that day. */
const TODAY = readRecording('currencies').recordedAt.slice(0, 10);
const LAST_WEEK = daysBefore(TODAY, 7);
const MONTH = lastMonth(TODAY);

const ecb = () => readEcb(String(readRecording(LAST_90_DAYS).body));
const month = () => rateTable.parse(readRecording(`providers/ecb/rates?from=${MONTH.from}&to=${MONTH.to}&group=month`).body);
const withBanks = () => rateTableWithBanks.parse(readRecording('rates?base=USD&expand=providers').body);
const perDollar = () => rateTable.parse(readRecording(`rates?base=USD&date=${LAST_WEEK}`).body);
const perSingaporeDollar = () => rateTable.parse(readRecording(`rates?base=SGD&date=${LAST_WEEK}`).body);

const row = <T extends Rate>(table: T[], quote: string): T => table.find((r) => r.quote === quote)!;
const figures = (table: RateWithBanks[], quote: string): Figure[] => row(table, quote).providers!;
/** The figure of the Monetary Authority of Singapore. */
const mas = (table: RateWithBanks[]) => figures(table, 'SGD').find((f) => f.key === 'MAS')!;

/** Breaks a copy of an answer, and checks that the rule is silent before and speaks up after. */
function notices<T>(fault: string, answer: () => T, breakIt: (answer: T) => void, rule: (answer: T) => string[], complaint: RegExp) {
  test(`notices ${fault}`, () => {
    const good = answer();
    expect(rule(good)).toEqual([]);
    breakIt(good);
    expect(rule(good).join('\n')).toMatch(complaint);
  });
}

test.describe('Against the ECB, the check', () => {
  const compare = (table: Rate[]) => rules.differences(ecb(), table);
  notices('one changed digit', ecb, (t) => (row(t, 'SGD').rate += 0.0001), compare, /^[\d-]+ EUR to SGD: expected 1\.\d+, got 1\.\d+$/);
  notices('a missing rate', ecb, (t) => t.splice(0, 1), compare, /^[\d-]+ EUR to USD: expected 1\.\d+, got no rate$/);
  notices(
    'a rate on a holiday',
    ecb,
    (t) => t.push({ ...t[0], date: '2026-12-25' }),
    compare,
    /^2026-12-25 EUR to USD: expected no rate, got 1\.\d+$/,
  );

  const days = () => ecb().filter((r) => r.date >= MONTH.from && r.date <= MONTH.to);
  const monthOf = (table: Rate[]) => rules.wrongMonth(days(), table);
  notices(
    'a month that is not the average of its days',
    month,
    (t) => (row(t, 'SGD').rate += 0.0001),
    monthOf,
    /^SGD: the month has 1\.\d+, but its days/,
  );
});

test.describe('In the average of all banks, the check', () => {
  const onAverage = (table: RateWithBanks[]) => rules.notTheAverage(table, TODAY);
  notices(
    'a rate that is a little off',
    withBanks,
    (t) => (row(t, 'SGD').rate += 0.0002),
    onAverage,
    /^SGD: the rate is 1\.\d+, but the average is 1\.\d+$/,
  );
  notices('a wrong figure', withBanks, (t) => (mas(t).rate *= 1.03), onAverage, /^SGD: the rate is/);
  notices(
    'an outlier that counts',
    withBanks,
    (t) => figures(t, 'JPY').forEach((f) => delete f.excluded),
    rules.wrongOutliers,
    /^JPY: .* counts, but it is far/,
  );
  notices(
    'a good figure that is left out',
    withBanks,
    (t) => (mas(t).excluded = true),
    rules.wrongOutliers,
    /^SGD: the figure from MAS was left out/,
  );

  test('does not count the days until a figure for tomorrow', () => {
    const table = withBanks();
    figures(table, 'SGD').push({ key: 'NEW', date: daysBefore(TODAY, -1), rate: row(table, 'SGD').rate });
    expect(onAverage(table)).toEqual([]);
  });

  test('forgives one digit of rounding, but not two', () => {
    // The service said 63.81 metical on 12 December 2026, while the only figure that counted was 63.809.
    const metical = (rate: number) => [
      { date: TODAY, base: 'USD', quote: 'MZN', rate, providers: [{ key: 'BANK', date: TODAY, rate: 63.809 }] },
    ];
    expect(onAverage(metical(63.81))).toEqual([]);
    expect(onAverage(metical(63.811))).toEqual(['MZN: the rate is 63.811, but the average is 63.8090']);
  });

  const onDay = (table: RateWithBanks[]) => rules.wrongDays(table, TODAY);
  notices(
    'a figure that is too old',
    withBanks,
    (t) => (mas(t).date = daysBefore(TODAY, 15)),
    onDay,
    /^SGD from MAS: [\d-]+ is 15 days old$/,
  );
  notices(
    'a rate from the future',
    withBanks,
    (t) => (row(t, 'SGD').date = daysBefore(TODAY, -2)),
    onDay,
    /^SGD: [\d-]+ is in the future$/,
  );
});

test.describe('The two ways to measure the age of a figure', () => {
  const sunday = (rest = '') => readRecording(`rates?base=USD&date=2026-11-15${rest}`).body;
  const plain = () => rateTable.parse(sunday());
  const listed = () => rateTableWithBanks.parse(sunday('&expand=providers'));

  test('are told apart', () => {
    expect(rules.plainNotTheAverage(plain(), listed())).toEqual([]);
    const mixedUp = rules.plainNotTheAverage(listed(), listed());
    expect(mixedUp).toContain('VUV: the rate is 120.21, but the average is 120.953');
    expect(mixedUp.length).toBeGreaterThan(10);
  });

  test('change 15 rates, and the vatu the most', () => {
    expect(rules.changes(plain(), listed())).toEqual({ rates: 15, most: 0.612 });
    expect(rules.changes(plain(), plain())).toEqual({ rates: 0, most: 0 });
  });
});

test.describe('The recalculation', () => {
  /** Made-up figures from as many banks, all from the same day unless a date is given. */
  const from = (rates: number[], dates: string[] = []) => rates.map((rate, i) => ({ key: `BANK${i}`, date: dates[i] ?? TODAY, rate }));

  test('counts a figure in full for three days, and then less', () => {
    expect(average(from([1, 2], [TODAY, daysBefore(TODAY, 3)]), TODAY)).toBe(1.5);
    // On the fourth day it counts for exp(-0.5) = 0.6065, so the average is (1 + 2 x 0.6065) / 1.6065.
    expect(average(from([1, 2], [TODAY, daysBefore(TODAY, 4)]), TODAY)).toBeCloseTo(1.3775, 4);
  });

  test('allows ten times the usual distance from the middle', () => {
    // The middle is 101 and the usual distance is 1, so the limit is 10.
    expect(distances(from([100, 102, 98, 101, 121]))).toEqual([0.1, 0.1, 0.3, 0, 2]);
  });

  test('allows at least 5% from the middle', () => {
    expect(distances(from([100, 100, 100, 100, 110]))).toEqual([0, 0, 0, 0, 2]);
  });

  test('takes the upper one of two middle figures', () => {
    expect(distances(from([100, 100, 200, 200]))).toEqual([0.1, 0.1, 0, 0]);
  });

  test('leaves no figure out if there are fewer than four', () => {
    expect(distances(from([1, 1, 5]))).toEqual([0, 0, 0]);
    expect(distances(from([1, 1, 1, 5]))[3]).toBeGreaterThan(1);
  });
});

test.describe('In one table, the check', () => {
  const fromDollar = (table: Rate[]) => rules.mixedUpRows(table, 'USD');
  notices('a currency that is listed twice', perDollar, (t) => t.push(row(t, 'SGD')), fromDollar, /^SGD: listed twice$/);
  notices('a row from another table', perDollar, (t) => (row(t, 'SGD').base = 'EUR'), fromDollar, /^SGD: starts from EUR, not from USD$/);
  notices('a digit too many', perDollar, (t) => (row(t, 'JPY').rate += 0.001), rules.wrongDigits, /^JPY: .* has too many digits$/);

  const converted = (table: Rate[]) => rules.wrongConversions(perDollar(), table);
  notices('a wrong conversion', perSingaporeDollar, (t) => (row(t, 'EUR').rate *= 1.0005), converted, /^1 SGD is .* EUR, but it should be/);
  notices(
    'an unknown currency',
    perSingaporeDollar,
    (t) => (row(t, 'EUR').quote = 'EURO'),
    converted,
    /^EURO: not in the table for the US dollar$/,
  );
});

test.describe('An answer is refused if it has', () => {
  type Row = Record<string, unknown>;
  const refused = (what: string, change: (table: Row[]) => void) =>
    test(what, () => {
      const table: Row[] = perDollar();
      change(table);
      expect(rateTable.safeParse(table).success).toBe(false);
    });

  refused('a rate as text', ([first]) => (first.rate = '1.2997'));
  refused('a rate of zero', ([first]) => (first.rate = 0));
  refused('a missing field', ([first]) => delete first.rate);
  refused('a day that does not exist', ([first]) => (first.date = '2026-02-30'));
  refused('a currency in small letters', ([first]) => (first.quote = 'sgd'));
  refused('no rows', (table) => table.splice(0));

  test('a currency without a name', () => {
    const list = currencyList.parse(readRecording('currencies').body);
    list[0].name = '';
    expect(currencyList.safeParse(list).success).toBe(false);
  });
});

test('A new field is fine, because it breaks nothing', () => {
  expect(rateTable.safeParse(perDollar().map((r) => ({ ...r, source: 'new' }))).success).toBe(true);
});
