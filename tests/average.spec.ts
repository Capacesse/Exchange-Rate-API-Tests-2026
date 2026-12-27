import { daysBefore } from '../src/days';
import { expect, note, test } from '../src/fixtures';
import * as rules from '../src/rules';
import { rateTable, rateTableWithBanks } from '../src/schemas';

/** The average of all central banks, together with the figure of each bank. */
const WITH_BANKS = { base: 'USD', expand: 'providers' };

/** Set by law, so these do not depend on the market. One US dollar is always 3.6725 dirhams, for example. */
const FIXED = { AED: 3.6725, BHD: 0.376, JOD: 0.709, OMR: 0.3845, QAR: 3.64, SAR: 3.75 };

test.describe("Today's average of all central banks", () => {
  test('follows from their figures by the published method', async ({ read, today }) => {
    const table = await read(rateTableWithBanks, 'rates', WITH_BANKS);
    const averages = table.filter((r) => r.providers?.some((p) => !p.excluded));
    expect(averages.length, 'rates to recalculate').toBeGreaterThan(150);
    expect(rules.notTheAverage(table, today)).toEqual([]);
    note({ averages: averages.length });
  });

  test('leaves out the figures that are far from the others, and no others', async ({ read }) => {
    const table = await read(rateTableWithBanks, 'rates', WITH_BANKS);
    expect(rules.wrongOutliers(table)).toEqual([]);
  });

  test('uses no figure that is older than 14 days', async ({ read, today }) => {
    const table = await read(rateTableWithBanks, 'rates', WITH_BANKS);
    expect(rules.wrongDays(table, today)).toEqual([]);
  });

  test('gives way to the official rate where a currency is fixed to the US dollar', async ({ read }) => {
    const table = await read(rateTableWithBanks, 'rates', WITH_BANKS);
    const fixed = table.filter((r) => r.quote in FIXED).map((r) => [r.quote, r.rate]);
    expect(Object.fromEntries(fixed)).toEqual(FIXED);
  });
});

// Today's rates can still change between two calls. Those of last week no longer do.
test.describe('A week ago,', () => {
  test('the rates also followed from the figures of the banks if you do not ask for the figures', async ({ read, today }) => {
    const day = daysBefore(today, 7);
    const plain = await read(rateTable, 'rates', { base: 'USD', date: day });
    const withBanks = await read(rateTableWithBanks, 'rates', { base: 'USD', date: day, expand: 'providers' });
    expect(withBanks.map((r) => r.quote)).toEqual(plain.map((r) => r.quote));
    expect(rules.plainNotTheAverage(plain, withBanks)).toEqual([]);
    note({ fault: { day, of: plain.length, ...rules.changes(plain, withBanks) } });
  });
});

test.describe('On Sunday, 15 November 2026,', () => {
  const SUNDAY = { base: 'USD', date: '2026-11-15' };

  test('the averages follow from the figures of that weekend', async ({ read, today }) => {
    const withBanks = await read(rateTableWithBanks, 'rates', { ...SUNDAY, expand: 'providers' });
    expect(rules.notTheAverage(withBanks, today)).toEqual([]);
  });

  test('known defect: asking for the figures of the banks changes the rates', async ({ read }) => {
    const plain = await read(rateTable, 'rates', SUNDAY);
    const withBanks = await read(rateTableWithBanks, 'rates', { ...SUNDAY, expand: 'providers' });

    // Expected to fail until the service is fixed: see "What the tests found" in the README.
    test.fail();
    expect(rules.differences(plain, withBanks)).toEqual([]);
  });
});
