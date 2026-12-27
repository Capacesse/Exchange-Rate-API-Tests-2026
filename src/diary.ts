import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { FullConfig, Reporter, Suite, TestCase } from '@playwright/test/reporter';
import { statusPage, type Check, type Entry } from './status-page';

/**
 * Keeps a diary of the runs on the real services.
 *
 * This is a "reporter", which Playwright calls at the end of a run. It adds one line to
 * status/history.json, and makes the status page from all lines.
 */
export default class Diary implements Reporter {
  private readonly folder: string;
  private tests: TestCase[] = [];

  constructor(options?: { folder?: string }) {
    this.folder = options?.folder ?? 'status';
  }

  onBegin(_config: FullConfig, suite: Suite): void {
    this.tests = suite.allTests();
  }

  onEnd(): void {
    if (this.tests.length === 0) return; // Nothing was checked, which is not the same as "all right".
    const file = `${this.folder}/history.json`;
    const history: Entry[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
    const checks = this.tests.map(toCheck);
    history.push({
      time: new Date().toISOString(),
      checks: checks.length,
      failed: checks.filter((c) => c.result === 'failed').map((c) => `${c.group} ${c.name}`),
      ...notes(this.tests),
      run: process.env.GITHUB_RUN_ID,
    });
    mkdirSync(this.folder, { recursive: true });
    writeFileSync(file, `[\n${history.map((entry) => JSON.stringify(entry)).join(',\n')}\n]\n`);
    writeFileSync(`${this.folder}/index.html`, statusPage(history, checks));
  }

  printsToStdio(): boolean {
    return false;
  }
}

/** Everything that did not end as expected counts as failed, also a test that never started. */
function toCheck(test: TestCase): Check {
  const [group, name] = test.titlePath().slice(-2);
  const known = test.expectedStatus === 'failed';
  if (test.outcome() === 'expected') return { group, name, result: known ? 'known fault' : 'right' };
  return { group, name: known ? `${name} (this seems to be fixed)` : name, result: 'failed' };
}

/** The numbers that the tests have left with note(), see src/fixtures.ts. */
function notes(tests: TestCase[]) {
  const annotations = tests.flatMap((test) => test.results.at(-1)?.annotations ?? []);
  return Object.assign({}, ...annotations.filter((a) => a.type === 'status page').map((a) => JSON.parse(a.description!)));
}
