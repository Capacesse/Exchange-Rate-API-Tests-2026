/**
 * Is the client as polite as the README promises?
 *
 * These tests use a stand-in for the service. They do not really wait, but note how long the client
 * wanted to wait. That makes them quick, and a slow computer cannot make them fail.
 */
import type { APIResponse } from '@playwright/test';
import { Api } from '../src/api';
import { LAST_90_DAYS } from '../src/ecb';
import { expect, test } from '../src/fixtures';

/** Answers with the given statuses in turn, then with 200. */
function standIn(...statuses: number[]) {
  const calls: string[] = [];
  const seconds: number[] = [];
  const http = {
    get: async (address: string) => {
      calls.push(address);
      const status = statuses.shift() ?? 200;
      const headers = { 'content-type': 'application/json' };
      return {
        status: () => status,
        headers: () => headers,
        text: async () => JSON.stringify({ asked: address }),
      } as unknown as APIResponse;
    },
  };
  const wait = async (milliseconds: number) => seconds.push(Math.round(milliseconds / 1000));
  return { calls, seconds, api: new Api('live', http, wait) };
}

test.describe('The client', () => {
  test('leaves two seconds between calls, even if they are made together', async () => {
    const { api, seconds } = standIn();
    await Promise.all([api.get('rates'), api.get('currencies'), api.get(LAST_90_DAYS)]);
    expect(seconds).toEqual([0, 2, 4]);
  });

  test('asks for the same address only once', async () => {
    const { api, calls } = standIn();
    await Promise.all([api.get('rates', { base: 'SGD' }), api.get('rates', { base: 'SGD' })]);
    await api.get('rates', { base: 'SGD' });
    await api.get('rates');
    expect(calls).toEqual(['rates?base=SGD', 'rates']);
  });

  test('waits ten seconds and tries once more when it is told to slow down', async () => {
    const { api, calls, seconds } = standIn(429);
    expect((await api.get('rates')).status).toBe(200);
    expect(calls).toEqual(['rates', 'rates']);
    expect(seconds).toContain(10);
  });

  test('gives up after the second try', async () => {
    const { api, calls } = standIn(503, 503, 503);
    expect((await api.get('rates')).status).toBe(503);
    expect(calls).toHaveLength(2);
  });

  test('gives every test its own copy of an answer', async () => {
    const { api } = standIn();
    const first = await api.get('rates');
    first.body = 'changed by a test';
    expect((await api.get('rates')).body).toEqual({ asked: 'rates' });
  });
});
