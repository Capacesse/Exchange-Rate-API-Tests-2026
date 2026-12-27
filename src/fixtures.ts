import { test as base } from '@playwright/test';
import type { z } from 'zod';
import { Api, CALLER, FRANKFURTER, readRecording, type Source } from './api';
import { LAST_90_DAYS, readEcb } from './ecb';
import { rateTable, type Rate } from './schemas';
import type { Notes } from './status-page';

type Params = Record<string, string>;
type Read = <T extends z.ZodType>(schema: T, service: string, params?: Params) => Promise<z.infer<T>>;

/**
 * What every test can use:
 * - api    gets an answer as it is
 * - read   gets an answer, checks its status and shape, and returns the content
 * - ecb    the European Central Bank's own rates of the last 90 days
 * - today  the date of the run, or of the recording for recorded answers
 */
export const test = base.extend<{ read: Read; ecb: Rate[]; today: string }, { source: Source; api: Api }>({
  source: ['recorded', { option: true, scope: 'worker' }],

  api: [
    async ({ source, playwright }, use) => {
      const http = await playwright.request.newContext({ baseURL: FRANKFURTER, userAgent: CALLER, timeout: 60_000 });
      await use(new Api(source, http));
      await http.dispose();
    },
    { scope: 'worker' },
  ],

  read: async ({ api }, use) => {
    await use(async (schema, service, params) => {
      const { status, body } = await api.get(service, params);
      expect(status, `HTTP status of ${service}`).toBe(200);
      const result = schema.safeParse(body);
      const problems = result.error?.issues.slice(0, 10).map((i) => `${i.path.join('.')}: ${i.message}`) ?? [];
      expect(problems, `shape of ${service}`).toEqual([]);
      return result.data as z.infer<typeof schema>;
    });
  },

  ecb: async ({ api, today }, use) => {
    const { status, body } = await api.get(LAST_90_DAYS);
    expect(status, "HTTP status of the ECB's file").toBe(200);
    const rates = rateTable.parse(readEcb(String(body)));
    expect(rates.length, "rates in the ECB's file").toBeGreaterThan(1000);
    // The ECB publishes in the afternoon, and Frankfurter follows later. So today does not count yet.
    await use(rates.filter((r) => r.date < today));
  },

  today: async ({ source }, use) => {
    const now = source === 'recorded' ? readRecording('currencies').recordedAt : new Date().toISOString();
    await use(now.slice(0, 10));
  },
});

export const expect = test.expect;

/** Leaves a number for the status page. It appears in Playwright's own report as well. */
export function note(notes: Notes): void {
  test.info().annotations.push({ type: 'status page', description: JSON.stringify(notes) });
}
