import { expect, test } from '../src/fixtures';
import { errorAnswer } from '../src/schemas';

test.describe('A wrong question gets a clear answer:', () => {
  const wrong: { what: string; params: Record<string, string>; message: string }[] = [
    { what: 'a day that does not exist', params: { date: '2026-02-30' }, message: 'invalid date' },
    { what: 'an unknown currency', params: { quotes: 'USD,XYZ' }, message: 'invalid currency: XYZ' },
    { what: 'a day and a period together', params: { date: '2026-12-01', from: '2026-11-01' }, message: 'conflicting params' },
    { what: 'a misspelt option', params: { qoutes: 'USD' }, message: 'unknown parameter: qoutes' },
  ];
  for (const { what, params, message } of wrong) {
    test(`${what} is refused`, async ({ api }) => {
      const { status, body } = await api.get('rates', params);
      expect(status).toBe(422);
      expect(errorAnswer.parse(body)).toEqual({ status: 422, message });
    });
  }

  test('an unknown bank is not found', async ({ api }) => {
    const { status, body } = await api.get('providers/XYZ/rates');
    expect(status).toBe(404);
    expect(errorAnswer.parse(body)).toEqual({ status: 404, message: 'not found' });
  });

  test('a day in the far future has no rates', async ({ api }) => {
    const { status, body } = await api.get('rates', { date: '2099-01-01' });
    expect(status).toBe(200);
    expect(body).toEqual([]);
  });
});
