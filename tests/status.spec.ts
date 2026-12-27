/**
 * Does the status page tell the truth? Runs offline only, with invented runs.
 */
import { readFileSync } from 'node:fs';
import type { FullConfig, Suite, TestCase } from '@playwright/test/reporter';
import Diary from '../src/diary';
import { expect, test } from '../src/fixtures';
import { statusPage, type Check, type Entry } from '../src/status-page';

type Outcome = ReturnType<TestCase['outcome']>;

/** A stand-in for a test that has run. Its title is one sentence in two parts. */
const ran = (group: string, name: string, outcome: Outcome = 'expected', more: { known?: boolean; notes?: object } = {}) =>
  ({
    titlePath: () => ['', 'live', 'some.spec.ts', group, name],
    outcome: () => outcome,
    expectedStatus: more.known ? 'failed' : 'passed',
    results: outcome === 'skipped' ? [] : [{ annotations: [{ type: 'status page', description: JSON.stringify(more.notes ?? {}) }] }],
  }) as unknown as TestCase;

/** Lets the diary write down a run, and returns what it has written so far. */
function writeDown(folder: string, tests: TestCase[]) {
  const diary = new Diary({ folder });
  diary.onBegin({} as FullConfig, { allTests: () => tests } as Suite);
  diary.onEnd();
  const read = (name: string) => readFileSync(`${folder}/${name}`, 'utf8');
  return { history: JSON.parse(read('history.json')) as Entry[], page: read('index.html') };
}

const RATES = ran('The rates', 'are right', 'expected', { notes: { ecb: 1856 } });
const AVERAGES = ran('The averages', 'are right', 'expected', { notes: { averages: 173 } });

test.describe('The diary', () => {
  test('writes down a good run with its numbers', ({}, { outputDir }) => {
    const { history } = writeDown(outputDir, [RATES, AVERAGES]);
    expect(history).toEqual([
      { time: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/), checks: 2, failed: [], ecb: 1856, averages: 173, ...onGitHub() },
    ]);
  });

  test('adds a line and keeps the earlier ones', ({}, { outputDir }) => {
    writeDown(outputDir, [RATES, AVERAGES]);
    const { history } = writeDown(outputDir, [RATES, ran('The averages', 'are right', 'unexpected')]);
    expect(history.map((entry) => entry.failed)).toEqual([[], ['The averages are right']]);
  });

  test('counts a test that never started as failed', ({}, { outputDir }) => {
    const { history } = writeDown(outputDir, [RATES, ran('The averages', 'are right', 'skipped')]);
    expect(history[0].failed).toEqual(['The averages are right']);
  });

  test('has nothing against a known fault, but notices when it is gone', ({}, { outputDir }) => {
    const fault = (outcome: Outcome) => ran('Known fault:', 'the list changes the rates', outcome, { known: true });
    expect(writeDown(outputDir, [RATES, AVERAGES, fault('expected')]).history[0].failed).toEqual([]);
    const { history } = writeDown(outputDir, [RATES, AVERAGES, fault('unexpected')]);
    expect(history[1].failed).toEqual(['Known fault: the list changes the rates (this seems to be fixed)']);
  });
});

/** On GitHub, the diary also notes the number of the run. */
const onGitHub = () => (process.env.GITHUB_RUN_ID ? { run: process.env.GITHUB_RUN_ID } : {});

test.describe('The status page', () => {
  /** A run on this day, at 05:18 UTC. */
  const run = (day: string, more: Partial<Entry> = {}): Entry => ({
    time: `${day}T05:18:00.000Z`,
    checks: 23,
    failed: [],
    ecb: 1856,
    averages: 173,
    ...more,
  });
  /** The page without its font, which is a long text of random letters. */
  const pageFor = (history: Entry[], checks: Check[] = []) => statusPage(history, checks).replace(/base64,[^)]+/, '');
  /** The stamps in the calendar, such as "right 27". */
  const stamps = (page: string) =>
    [...page.matchAll(/<a class="(right|failed)"[^>]*>(\d+)<\/a>/g)].map(([, result, day]) => `${result} ${day}`);

  test('says yes after a good run, and what that is based on', () => {
    const page = pageFor([run('2026-12-27')]);
    expect(page).toContain('<body class="right">');
    expect(page).toContain('Yes. 1,856 rates of the European Central Bank');
    expect(page).toContain('Sunday, 27 December 2026, 05:18 UTC');
    expect(page).toContain('>27 DEC 2026</text>');
  });

  test('names the checks that failed, with the way to the details', () => {
    const page = pageFor([run('2026-12-27', { failed: ['The averages are right'], run: '123' })]);
    expect(page).toContain('<body class="failed">');
    expect(page).toContain('1 of 23 checks failed');
    expect(page).toContain('<li>The averages are right</li>');
    expect(page).toContain('/actions/runs/123"');
    expect(page).not.toContain('Yes.');
  });

  test('has a stamp for every day with a run, and none for a day without', () => {
    const page = pageFor([run('2026-12-30'), run('2026-12-31'), run('2027-01-02')]);
    expect(stamps(page)).toEqual(['right 2', 'right 30', 'right 31']);
    expect(page.match(/January 2027<\/h3>[^]*December 2026<\/h3>/), 'the newest month comes first').not.toBeNull();
    expect(page).toContain('<ol style="--start: 5">'); // 1 January 2027 is a Friday.
  });

  test('does not hide a failed run behind a good one on the same day', () => {
    const page = pageFor([run('2026-12-27', { failed: ['The averages are right'] }), run('2026-12-27')]);
    expect(stamps(page)).toEqual(['failed 27']);
    expect(page).toContain('<body class="right">');
  });

  test('sums up the known fault for weekends and working days', () => {
    const fault = { day: '2026-12-20', of: 200, rates: 21, most: 0.7 };
    expect(pageFor([run('2026-12-27')])).toContain(
      'On the 8 days at weekends, 4 to 15 of 200 rates changed, by up to 0.41%. On the 20 working days, no rate changed.',
    );
    expect(pageFor([run('2026-12-27', { fault })])).toContain('On the 9 days at weekends, 4 to 21 of 200 rates changed, by up to 0.7%.');
  });

  test('is complete, and shows text as text', () => {
    const page = pageFor([run('2026-12-27')], [{ group: 'A <script>', name: '& "more"', result: 'right' }]);
    expect(page).toContain('A &#60;script&#62;');
    expect(page).not.toMatch(/{{|undefined|NaN|\[object/);
  });
});
