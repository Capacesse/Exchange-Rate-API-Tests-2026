import { defineConfig } from '@playwright/test';
import type { Source } from './src/api';

/** Tests of this project's own code. They need no service. */
const OWN_CODE = ['rules.spec.ts', 'api.spec.ts', 'status.spec.ts'];
/** All rates since 1999: two big answers, so only by hand. */
const HISTORY = 'history.spec.ts';

export default defineConfig<{}, { source: Source }>({
  testDir: 'tests',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',

  // One test at a time, so that calls to the real services stay spaced out.
  workers: 1,

  projects: [
    // Saved answers: fast, works offline, same result every time.
    { name: 'recorded', use: { source: 'recorded' }, testIgnore: HISTORY },
    // The real services.
    { name: 'live', use: { source: 'live' }, testIgnore: [...OWN_CODE, HISTORY], timeout: 90_000 },
    // The same, and every answer is saved in recordings/.
    { name: 'record', use: { source: 'record' }, testIgnore: [...OWN_CODE, HISTORY], timeout: 90_000 },
    { name: 'history', use: { source: 'live' }, testMatch: HISTORY, timeout: 180_000 },
  ],
});
