/**
 * Looks far back, with some big answers. So this only runs by hand: npm run test:history
 */
import { readFileSync } from 'node:fs';
import { readCsv } from '../src/csv';
import { readEcb, SINCE_1999 } from '../src/ecb';
import { expect, test } from '../src/fixtures';
import * as rules from '../src/rules';
import { rateTable, rateTableWithBanks } from '../src/schemas';
import type { Fault } from '../src/status-page';

/** Romania and Turkey have cut zeros from their money since. The service gives the old rates in new money. */
const NEW_MONEY: Record<string, { quote: string; zeros: number }> = {
  ROL: { quote: 'RON', zeros: 10_000 },
  TRL: { quote: 'TRY', zeros: 1_000_000 },
};

test('All rates since 1999 are the same as in the file of the ECB', async ({ api, today }) => {
  const file = await api.get(SINCE_1999);
  expect(file.status).toBe(200);
  const ecb = readEcb(String(file.body))
    .filter((r) => r.date < today)
    .map((r) => (r.quote in NEW_MONEY ? { ...r, quote: NEW_MONEY[r.quote].quote, rate: r.rate / NEW_MONEY[r.quote].zeros } : r));
  expect(ecb.length).toBeGreaterThan(200_000);

  const days = ecb.map((r) => r.date).sort();
  const table = await api.get('providers/ecb/rates.csv', { from: days[0], to: days.at(-1)! });
  expect(table.status).toBe(200);

  // The service has more currencies and earlier years than the file, so only the rows of the file are compared.
  const inFile = new Set(ecb.map((r) => `${r.date} ${r.quote}`));
  const problems = rules.differences(
    ecb,
    readCsv(String(table.body)).filter((r) => inFile.has(`${r.date} ${r.quote}`)),
  );

  // The ECB last set a rate for the Icelandic króna on 3 December 2008. Its file repeats that rate for four
  // more days, and the service rightly leaves them out:
  // https://www.ecb.europa.eu/stats/exchange/eurofxref/shared/pdf/2008/12/20081205.pdf
  expect(problems).toEqual(['09', '08', '05', '04'].map((day) => `2008-12-${day} EUR to ISK: expected 290, got no rate`));
  console.log(`${ecb.length.toLocaleString('en')} rates compared.`);
});

// Among them the first working day of the euro and a day in the financial crisis of 2008.
const DAYS = ['1973-02-13', '1985-02-26', '1995-03-08', '1999-01-04', '2008-10-10', '2015-01-16', '2022-03-09', '2026-10-14', '2026-11-15'];
for (const date of DAYS) {
  test(`The averages of ${date} follow from the figures of the banks`, async ({ read, today }) => {
    const table = await read(rateTableWithBanks, 'rates', { base: 'USD', date, expand: 'providers' });
    expect(rules.notTheAverage(table, today)).toEqual([]);
    expect(rules.wrongOutliers(table)).toEqual([]);
    console.log(`${table.filter((r) => r.providers?.some((p) => !p.excluded)).length} rates recalculated.`);
  });
}

// The status page starts with these four weeks. If the service is fixed one day, this test fails.
test('The known fault appeared at weekends, and never on a working day', async ({ read }) => {
  test.setTimeout(300_000);
  const weeks: Fault[] = JSON.parse(readFileSync('src/page/first-weeks.json', 'utf8'));
  expect(weeks).toHaveLength(28);
  for (const saved of weeks) {
    const plain = await read(rateTable, 'rates', { base: 'USD', date: saved.day });
    const withBanks = await read(rateTableWithBanks, 'rates', { base: 'USD', date: saved.day, expand: 'providers' });
    expect(rules.plainNotTheAverage(plain, withBanks), saved.day).toEqual([]);
    expect({ day: saved.day, of: plain.length, ...rules.changes(plain, withBanks) }).toEqual(saved);

    const isWeekend = [0, 6].includes(new Date(saved.day).getUTCDay());
    expect(saved.rates > 0, saved.day).toBe(isWeekend);
  }
});
