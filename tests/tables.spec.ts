import { readCsv } from '../src/csv';
import { daysBefore } from '../src/days';
import { expect, test } from '../src/fixtures';
import * as rules from '../src/rules';
import { currencyList, rateTable, singleRate } from '../src/schemas';

/** A week ago, because today's rates can still change between two calls. */
const lastWeek = (today: string) => ({ date: daysBefore(today, 7) });

test.describe('The table of all currencies', () => {
  test('has every currency of the list once', async ({ read }) => {
    const table = await read(rateTable, 'rates', { base: 'USD', expand: 'providers' });
    const list = await read(currencyList, 'currencies');
    expect(rules.mixedUpRows(table, 'USD')).toEqual([]);
    expect(table.map((r) => r.quote).sort()).toEqual(list.map((c) => c.iso_code).sort());
  });

  test('gives each rate as many digits as its size needs', async ({ read, today }) => {
    const table = await read(rateTable, 'rates', { base: 'USD', ...lastWeek(today) });
    expect(rules.wrongDigits(table)).toEqual([]);
  });

  test('says the same when it starts from the Singapore dollar', async ({ read, today }) => {
    const dollar = await read(rateTable, 'rates', { base: 'USD', ...lastWeek(today) });
    const singapore = await read(rateTable, 'rates', { base: 'SGD', ...lastWeek(today) });
    expect(rules.mixedUpRows(singapore, 'SGD')).toEqual([]);
    expect(singapore).toHaveLength(dollar.length);
    expect(rules.wrongConversions(dollar, singapore)).toEqual([]);
  });

  test('is the same as CSV', async ({ api, read, today }) => {
    const table = await read(rateTable, 'rates', { base: 'USD', ...lastWeek(today) });
    const { status, body } = await api.get('rates.csv', { base: 'USD', ...lastWeek(today) });
    expect(status).toBe(200);
    expect(readCsv(String(body))).toEqual(table);
  });

  test('agrees with the answer for a single pair, also in small letters', async ({ read, today }) => {
    const table = await read(rateTable, 'rates', { base: 'USD', ...lastWeek(today) });
    const pair = await read(singleRate, 'rate/usd/sgd', lastWeek(today));
    expect(table).toContainEqual(pair);
  });
});
