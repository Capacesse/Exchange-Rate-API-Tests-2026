import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';
import type { APIRequestContext } from '@playwright/test';

export const FRANKFURTER = 'https://api.frankfurter.dev/v2/';
export const ECB = 'https://www.ecb.europa.eu/stats/eurofxref/';
export const CALLER = 'exchange-rate-api-tests (student project, github.com/Capacesse)';

/** Frankfurter only asks not to abuse it, without giving a number. One call every 2 seconds is my own limit. */
const PAUSES = { betweenCalls: 2_000, beforeRetry: 10_000 };
const RECORDINGS = 'recordings';

export type Source = 'live' | 'record' | 'recorded';
export type Answer = { recordedAt: string; status: number; body: unknown };

/**
 * Gets answers without being a nuisance: calls are spaced out, and every address is asked for only
 * once per run.
 *
 * There are three sources:
 * - live      the real services
 * - record    the real services, and every answer is saved
 * - recorded  the saved answers, so the same tests also run offline
 */
export class Api {
  private readonly answers = new Map<string, Promise<Answer>>();
  private nextCall = 0;

  constructor(
    private readonly source: Source,
    private readonly http: Pick<APIRequestContext, 'get'>,
    private readonly wait: (milliseconds: number) => Promise<unknown> = pause,
  ) {}

  /** An address at Frankfurter, such as rates, or a full one, such as the ECB's file. */
  async get(service: string, params: Record<string, string> = {}): Promise<Answer> {
    const query = new URLSearchParams(params).toString();
    const address = query ? `${service}?${query}` : service;

    let answer = this.answers.get(address);
    if (!answer) {
      answer = this.source === 'recorded' ? Promise.resolve(readRecording(address)) : this.call(address);
      this.answers.set(address, answer);
    }
    // A copy, so that one test cannot change what the next one sees.
    return structuredClone(await answer);
  }

  private async call(address: string): Promise<Answer> {
    let response = await this.send(address);
    if (response.status() === 429 || response.status() >= 500) {
      await this.wait(PAUSES.beforeRetry); // Too many calls, or a hiccup. Try once more, then report what comes back.
      response = await this.send(address);
    }
    const text = await response.text();
    const isJson = response.headers()['content-type']?.includes('json');
    const answer = { recordedAt: new Date().toISOString(), status: response.status(), body: isJson ? JSON.parse(text) : text };
    if (this.source === 'record') saveRecording(address, answer);
    return answer;
  }

  private async send(address: string) {
    // Reserve a turn first, so that calls made at the same moment still go out one by one.
    const turn = Math.max(Date.now(), this.nextCall);
    this.nextCall = turn + PAUSES.betweenCalls;
    await this.wait(turn - Date.now());
    return this.http.get(address);
  }
}

/** rates?base=USD is saved as recordings/rates_base=USD.json, and the ECB's file under its own name. */
function recordingPath(address: string): string {
  const name = decodeURIComponent(address)
    .replace(ECB, 'ecb_')
    .replace(/[^\w.=-]+/g, '_');
  return `${RECORDINGS}/${name}.json`;
}

export function readRecording(address: string): Answer {
  return JSON.parse(readFileSync(recordingPath(address), 'utf8'));
}

/** Tables are saved with one row per line, which keeps the files small and changes easy to see. */
function saveRecording(address: string, { recordedAt, status, body }: Answer): void {
  const rows = Array.isArray(body) ? `[\n${body.map((row) => JSON.stringify(row)).join(',\n')}\n]` : JSON.stringify(body);
  mkdirSync(RECORDINGS, { recursive: true });
  writeFileSync(recordingPath(address), `{"recordedAt":"${recordedAt}","status":${status},"body":${rows}}\n`);
}
