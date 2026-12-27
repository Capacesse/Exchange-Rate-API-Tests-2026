import { daysBefore, lastMonth, sundayBefore } from '../src/days';
import { expect, note, test } from '../src/fixtures';
import * as rules from '../src/rules';
import { rateTable, type Rate } from '../src/schemas';

/** Frankfurter's copy of the ECB's rates. The row that says "1 euro is 1 euro" is not in the ECB's file. */
const SERVICE = 'providers/ecb/rates';
const withoutEuro = (table: Rate[]) => table.filter((r) => r.quote !== 'EUR');

/** The ECB's rates that were valid on a day without new ones, such as a Sunday. */
function validOn(day: string, ecb: Rate[]): Rate[] {
  const lastDay = ecb
    .map((r) => r.date)
    .filter((date) => date <= day)
    .sort()
    .at(-1);
  return ecb.filter((r) => r.date === lastDay);
}

test.describe("The European Central Bank's rates", () => {
  test('of the last 90 days are the same as in its own file', async ({ ecb, read }) => {
    const days = ecb.map((r) => r.date).sort();
    const table = await read(rateTable, SERVICE, { from: days[0], to: days.at(-1)! });
    expect(rules.differences(ecb, withoutEuro(table))).toEqual([]);
    note({ ecb: ecb.length });
  });

  test('on a Sunday are those of the last working day', async ({ ecb, read, today }) => {
    const sunday = sundayBefore(today);
    const table = await read(rateTable, SERVICE, { date: sunday });
    expect(rules.differences(validOn(sunday, ecb), withoutEuro(table))).toEqual([]);
  });

  test('for a period that starts on a weekend begin with the last working day', async ({ ecb, read, today }) => {
    const sunday = sundayBefore(today, 4);
    const [saturday, wednesday] = [daysBefore(sunday, 1), daysBefore(sunday, -3)];
    const table = await read(rateTable, SERVICE, { from: saturday, to: wednesday, quotes: 'SGD,USD' });
    const expected = [...validOn(saturday, ecb), ...ecb.filter((r) => r.date > saturday && r.date <= wednesday)];
    expect(
      rules.differences(
        expected.filter((r) => ['SGD', 'USD'].includes(r.quote)),
        table,
      ),
    ).toEqual([]);
  });

  test('of a month are the average of its days', async ({ ecb, read, today }) => {
    const { from, to } = lastMonth(today);
    const table = await read(rateTable, SERVICE, { from, to, group: 'month' });
    const days = ecb.filter((r) => r.date >= from && r.date <= to);
    expect(table.length).toBeGreaterThan(25);
    expect(rules.wrongMonth(days, table)).toEqual([]);
  });

  test('begin on 4 January 1999, when one euro was 1.1789 US dollars', async ({ read }) => {
    const table = await read(rateTable, SERVICE, { date: '1999-01-04', quotes: 'USD' });
    expect(table).toEqual([{ date: '1999-01-04', base: 'EUR', quote: 'USD', rate: 1.1789 }]);
  });
});
