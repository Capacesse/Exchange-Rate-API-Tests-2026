import { readFileSync } from 'node:fs';
import { daysBefore, daysBetween } from './days';

/** How many rates changed on one day because the figures of the banks were asked for, and by how many percent at most. */
export type Fault = { day: string; of: number; rates: number; most: number };

/** Numbers that the tests leave for this page: rates compared with the ECB's file, averages recalculated, the known fault. */
export type Notes = { ecb?: number; averages?: number; fault?: Fault };

/** One line of the diary. The number of the run leads to its details on GitHub. */
export type Entry = Notes & { time: string; checks: number; failed: string[]; run?: string };

export type Check = { group: string; name: string; result: 'right' | 'known fault' | 'failed' };

const PROJECT = 'https://github.com/Capacesse/Exchange-Rate-API-Tests-2026';
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const WEEKDAYS = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');

const weekday = (day: string) => new Date(day).getUTCDay();
const isWeekend = (day: string) => [0, 6].includes(weekday(day));
const month = (day: string) => MONTHS[Number(day.slice(5, 7)) - 1];
const inWords = (day: string) => `${Number(day.slice(8))} ${month(day)} ${day.slice(0, 4)}`;
const number = (n: number) => n.toLocaleString('en');
const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/'/g, '’');
const list = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;

/** Makes the page from the whole diary and the checks of the last run. */
export function statusPage(history: Entry[], checks: Check[]): string {
  const last = history.at(-1)!;
  const day = last.time.slice(0, 10);
  const parts: Record<string, string> = {
    font: readFileSync('src/page/libre-franklin.woff2', 'base64'),
    state: last.failed.length > 0 ? 'failed' : 'right',
    word: last.failed.length > 0 ? 'NOT RIGHT' : 'ALL RIGHT',
    stampDay: `${Number(day.slice(8))} ${month(day).slice(0, 3)} ${day.slice(0, 4)}`.toUpperCase(),
    answer: answer(last),
    time: last.time,
    when: `${WEEKDAYS[weekday(day)]}, ${inWords(day)}, ${last.time.slice(11, 16)} UTC`,
    calendar: calendar(history),
    faults: faults(history),
    checks: checkList(checks),
    count: String(checks.length),
    project: PROJECT,
    // The pattern behind the stamp, as on banknotes: one ellipse, turned again and again.
    rosette: Array.from({ length: 36 }, (_, i) => `<ellipse rx="212" ry="112" transform="rotate(${i * 5})" />`).join(''),
  };
  return readFileSync('src/page/template.html', 'utf8').replace(/{{(\w+)}}/g, (_, name) => parts[name]);
}

function answer({ checks, failed, ecb, averages, run }: Entry): string {
  if (failed.length > 0) {
    const details = run ? ` <a href="${PROJECT}/actions/runs/${run}">See what happened</a>.` : '';
    return `<p>Not everything. ${failed.length} of ${checks} checks failed:</p>${list(failed.map(escape))}
      <p class="small">A check also fails if a service is down or has changed its answers.${details}</p>`;
  }
  return `<p>Yes. ${number(ecb!)} rates of the European Central Bank are the same as in the bank’s own file, and ${averages}
    averages of all banks follow from their figures.</p>`;
}

/** Every month with a stamp for each day that was checked, the newest month first. */
function calendar(history: Entry[]): string {
  const [first, last] = [history[0].time.slice(0, 7), history.at(-1)!.time.slice(0, 7)];
  const months: string[] = [];
  for (let m = first; m <= last; m = daysBefore(`${m}-01`, -31).slice(0, 7)) months.unshift(m);

  const pages = months.map((m) => {
    const length = daysBetween(`${m}-01`, `${daysBefore(`${m}-01`, -31).slice(0, 7)}-01`);
    const days = Array.from({ length }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`);
    const start = ((weekday(days[0]) + 6) % 7) + 1; // 1 is Monday
    return `<section class="month">
      <h3>${month(days[0])} ${m.slice(0, 4)}</h3>
      <div class="weekdays" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 0].map((w) => `<span>${WEEKDAYS[w][0]}</span>`).join('')}</div>
      <ol style="--start: ${start}">${days
        .map((d) =>
          stamp(
            d,
            history.filter((entry) => entry.time.startsWith(d)),
          ),
        )
        .join('')}</ol>
    </section>`;
  });
  const older = pages.splice(3);
  return pages.join('') + (older.length > 0 ? `<details><summary>Earlier months</summary>${older.join('')}</details>` : '');
}

/** If a day has several runs, one that failed is not hidden by the others. */
function stamp(day: string, runs: Entry[]): string {
  const entry = runs.find((r) => r.failed.length > 0) ?? runs.at(-1);
  const date = Number(day.slice(8));
  if (!entry) return `<li>${date}</li>`;
  const { checks, failed, run } = entry;
  const text = `${inWords(day)}: ${failed.length > 0 ? `${failed.length} of ${checks} checks failed` : `all ${checks} checks passed`}`;
  const link = run ? ` href="${PROJECT}/actions/runs/${run}"` : '';
  return `<li><a class="${failed.length > 0 ? 'failed' : 'right'}"${link} title="${text}" aria-label="${text}">${date}</a></li>`;
}

/** The known fault by weekday and week. The first four weeks were measured in one go, before the daily runs began. */
function faults(history: Entry[]): string {
  const firstWeeks: Fault[] = JSON.parse(readFileSync('src/page/first-weeks.json', 'utf8'));
  const measured = [...firstWeeks, ...history.flatMap((entry) => entry.fault ?? [])];
  const byDay = new Map(measured.map((f) => [f.day, f]));
  const days = [...byDay.keys()].sort();

  const mondayOf = (day: string) => daysBefore(day, (weekday(day) + 6) % 7);
  const lastMonday = mondayOf(days.at(-1)!);
  const weeks = Array.from({ length: daysBetween(mondayOf(days[0]), lastMonday) / 7 + 1 }, (_, i) => daysBefore(lastMonday, i * 7))
    .slice(0, 26)
    .reverse();
  const heading = (monday: string, i: number) =>
    i === 0 || Number(monday.slice(8)) <= 7 ? `<th scope="col">${month(monday).slice(0, 3)}</th>` : '<td></td>';
  const cell = (day: string) => {
    const fault = byDay.get(day);
    if (!fault) return '<td></td>';
    const text = `${inWords(day)}: ${fault.rates} of ${fault.of} rates changed${fault.rates ? `, by up to ${fault.most}%` : ''}`;
    return `<td class="${fault.rates ? 'some' : 'none'}" style="--part: ${Math.min(fault.rates / 20, 1)}" title="${text}">${fault.rates}</td>`;
  };
  const rows = [1, 2, 3, 4, 5, 6, 0].map(
    (w, i) => `<tr><th scope="row">${WEEKDAYS[w]}</th>${weeks.map((monday) => cell(daysBefore(monday, -i))).join('')}</tr>`,
  );
  return `<p>${inOneSentence([...byDay.values()])}</p>
    <div class="scroll" tabindex="0" role="region" aria-label="Number of rates that changed, by day">
      <table><thead><tr><td></td>${weeks.map(heading).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>
    </div>`;
}

/** Such as: "On the 8 days at weekends, 4 to 15 of 200 rates changed, by up to 0.41%. On the 20 working days, none did." */
function inOneSentence(measured: Fault[]): string {
  const [weekend, working] = [measured.filter((f) => isWeekend(f.day)), measured.filter((f) => !isWeekend(f.day))];
  const range = (faults: Fault[]) => {
    const rates = faults.map((f) => f.rates);
    const [least, most] = [Math.min(...rates), Math.max(...rates)];
    if (most === 0) return 'no rate changed';
    const share = least === most ? `${most}` : `${least} to ${most}`;
    return `${share} of ${faults[0].of} rates changed, by up to ${Math.max(...faults.map((f) => f.most))}%`;
  };
  return `On the ${weekend.length} days at weekends, ${range(weekend)}. On the ${working.length} working days, ${range(working)}.`;
}

function checkList(checks: Check[]): string {
  return [...new Set(checks.map((c) => c.group))]
    .map((group) => {
      const rows = checks.filter((c) => c.group === group).map((c) => `<li class="${c.result.replace(' ', '-')}">${escape(c.name)}</li>`);
      return `<section><h3>${escape(group.replace(/[,:]$/, ''))}</h3><ul>${rows.join('')}</ul></section>`;
    })
    .join('');
}
