# Exchange Rate API Tests

[![Tests](https://github.com/Capacesse/Exchange-Rate-API-Tests-2026/actions/workflows/tests.yml/badge.svg)](https://github.com/Capacesse/Exchange-Rate-API-Tests-2026/actions/workflows/tests.yml)
[![Live rates](https://github.com/Capacesse/Exchange-Rate-API-Tests-2026/actions/workflows/live.yml/badge.svg)](https://github.com/Capacesse/Exchange-Rate-API-Tests-2026/actions/workflows/live.yml)

This repository contains automated tests for [Frankfurter](https://frankfurter.dev), a free service for exchange rates, written with Playwright and TypeScript.

**The question: are the rates right today?** [This page](https://capacesse.github.io/Exchange-Rate-API-Tests-2026/) knows. The tests run on the real service every day, and make the page again from the result.

**The obstacle:** exchange rates change every day, so a test cannot compare them with a fixed number. These tests compare them with the European Central Bank's own file instead. They also recalculate the service's average from the figures of more than 100 central banks and other official sources.

## What is checked

| Subject                            | Checks                                                                                                                                                                                                                                                                                                    |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rates of the European Central Bank | Every rate of the last 90 days is the same as in [the bank's own file](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html). A Sunday has the rates of the last working day. The rate of a month is the average of its days.                       |
| Average of all banks               | About 170 rates are recalculated from the figures of the banks by [the published method](https://frankfurter.dev/methodology/): older figures count less, and figures far from the others do not count. A currency that is fixed to the US dollar, such as the UAE dirham, has exactly the official rate. |
| Table of all currencies            | It has every currency once. It says the same whether it starts from the US dollar or the Singapore dollar, and as JSON or as CSV.                                                                                                                                                                         |
| Wrong questions                    | A day that does not exist, an unknown currency or a misspelt option is refused with a clear message.                                                                                                                                                                                                      |

Every answer must also have the documented fields, with the right types.

## What the tests found

**Asking for details changes the rate.** With the option `expand=providers`, the service also lists the figure of each bank. That should not change the rate itself, but for some currencies it does. For Sunday, 15 November 2026, 15 of the 200 rates differ, by up to 0.6%:

| One US dollar in           | Without the list | With the list |
| -------------------------- | ---------------- | ------------- |
| Vanuatu vatu (VUV)         | 120.95           | 120.21        |
| South Sudanese pound (SSP) | 5808             | 5779          |
| Tongan paʻanga (TOP)       | 2.4237           | 2.4127        |

The cause is the age of the figures: after three days, a figure counts less and less. Three banks report the vatu, and one of their figures is from Tuesday.

- **Without the list,** the age is measured on Friday, the day of the newest figure for the vatu. The figure from Tuesday is three days old and counts in full.
- **With the list,** the age is measured on Sunday, the newest day in the whole table. Now the figure is five days old and only counts for 37%.

Calculating the rates in these two ways gives exactly the numbers above.

**It only happens at weekends.** On a working day, every currency has a figure from the day itself, so both ways measure from the same day. In the four weeks from 22 November to 19 December 2026, 4 to 15 rates changed on every Saturday and Sunday, and none on the 20 working days.

**The first rate seems to be the intended one.** If you ask for the Friday with the list, you get the same three figures and 120.95. [Version 2.4.0](https://github.com/lineofflight/frankfurter/blob/main/CHANGELOG.md) of the service also switched from the second way to the first, but only for questions without the list.

The test for this is marked as expected to fail, so it does not turn the badge red. Once the service is fixed, the test passes, and Playwright reports that the mark can go.

**One more fault was found by hand.** With every answer, the service sends a mark, the ETag. A program can send it back later and ask whether anything has changed. On 26 December 2026, one row of the table changed between 10:27 and 14:18 UTC, but the mark stayed the same. So the service still answered "not modified" (status 304). Its source code shows why: the mark is made from the newest day in the table, so new figures for the same day do not change it.

**Everything else agreed.** All 222,833 rates that the European Central Bank has published since 1999 were compared as well. Only four differ, and there the service is right: in December 2008, the bank's file repeats an old rate for the Icelandic króna.

## Two ways to run

- **On the real services,** every day. The [status page](https://capacesse.github.io/Exchange-Rate-API-Tests-2026/) shows the result, and every day before it.
- **On saved answers,** with every push. The answers were saved on 26 December 2026, so this needs no connection and always gives the same result. If the "Tests" badge is red, the fault is in this project.

## The status page

`src/diary.ts` is a small add-on for Playwright, a "reporter". At the end of a run, it adds one line to a diary and makes the page from all lines. `live.yml` does this every day, in two jobs:

- **The first one runs the tests.** It executes code from others, such as Playwright, so it isn't allowed to change anything.
- **The second one saves the diary and publishes the page.** It has the right to write, but runs no code from outside GitHub. It also runs if a check has failed, because that is when the page matters most.

A page like this must not indicate "all right" for the wrong reason. So a test that never started counts as failed, a good run doesn't hide a failed one on the same day, and the page says so itself if nobody has checked for two days.

## Testing the tests

A check that never complains is worthless. So 47 more tests are about this project's own code. Most of them take a saved answer, break it in one way and expect the matching check to say so. For example, they change one digit, remove a rate or let an outlier count.

A check that complains for no reason is not any better. So the rules were also tried on the answers for 28 past days. That revealed a false alarm waiting to happen: a rate may be off by one digit, because the figures are rounded. But for a computer, 63.81 − 63.809 is slightly more than 0.001. Now the rule leaves room for that.

## Being a good guest

The services are free, so the tests are written to go easy on them:

- They only read public data. There are no load tests and no security tests.
- A full run makes 21 calls, two seconds apart.
- Every address is asked for once per run, and the answer is shared between tests.
- Every call says who is asking.

`tests/api.spec.ts` checks these promises with a stand-in for the services.

## Run it

Only needs Node.js 20 or later (no browser or key required).

```bash
npm ci
npm test              # check the types, then run everything on saved answers
npm run test:live     # run on the real services (about 40 seconds)
npm run status        # the same, and make the status page (status/index.html)
npm run test:history  # look back: all rates since 1999, nine days since 1973, the known fault on 28 days
npm run record        # run on the real services and replace the saved answers
```

## Files

| Path                 | What it is                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------- |
| `src/api.ts`         | Gets answers: spaces out the calls, or reads saved answers                                   |
| `src/ecb.ts`         | Reads the file of the European Central Bank                                                  |
| `src/average.ts`     | Recalculates the average of all banks                                                        |
| `src/rules.ts`       | The rules, each returning a list of problems in plain English                                |
| `src/schemas.ts`     | The fields that each answer must have                                                        |
| `src/fixtures.ts`    | What every test can use, such as `read`, `ecb` and `today`                                   |
| `src/diary.ts`       | Writes down the result of a run                                                              |
| `src/status-page.ts` | Makes the status page, from the template in `src/page/`                                      |
| `tests/`             | The tests. `rules.spec.ts`, `api.spec.ts` and `status.spec.ts` test this project's own code. |
| `recordings/`        | The saved answers                                                                            |

## Choices

- **A second source, not only the service itself.** If a service gave the same wrong rate everywhere, comparing it with itself would not show it.
- **The average is written again, not copied.** `src/average.ts` follows the published method. Only one detail comes from [the service's source code](https://github.com/lineofflight/frankfurter): which of two middle figures is used.
- **Only rounding is forgiven.** The figures of the banks are rounded, so the last digit of an average may be off by one.
- **Fixed values are only used for the past.** On 4 January 1999, the first day with rates, one euro was 1.1789 US dollars. If that number changes, old data has been altered.

## Limits

- Only the rates of the European Central Bank are compared with their source. For the other banks, the tests show that the average is calculated correctly, not that each figure is.
- A red "Live rates" badge can mean that a service has changed, has a fault or is down, not only that something is wrong here.
- One run a day says nothing about the other hours.
- Metals and crypto assets are only checked as part of the tables.

## Data

The saved answers are from 26 December 2026. Sources: [Frankfurter](https://frankfurter.dev), and the European Central Bank for the [euro foreign exchange reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html), which are unchanged. The averages are Frankfurter's own calculation, not official rates.

This is a student project. It is not connected with or endorsed by Frankfurter or any central bank.

## Credits

I wanted a project with automated API tests on public data. I was on exchange and dealing with foreign currency at the time, so I figured exchange rates would be a good dataset. I then asked Claude to write the code and the tests.
