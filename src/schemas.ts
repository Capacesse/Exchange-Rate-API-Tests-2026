import { z } from 'zod';

/**
 * The fields that each answer must have.
 *
 * Extra fields are allowed: a new one does not break the programs that use this data, but a missing
 * or renamed one does.
 */

const day = z.iso.date(); // 2026-12-26
const code = z.string().regex(/^[A-Z]{3,4}$/); // SGD, and four letters for some crypto assets

/** What one central bank reports for a currency. Its figure is left out of the average if it is excluded. */
const figure = z.object({
  key: z.string().min(1),
  date: day,
  rate: z.number().positive(),
  excluded: z.literal(true).optional(),
});

/** One unit of the base currency costs this much of the quote currency. */
const rate = z.object({ date: day, base: code, quote: code, rate: z.number().positive() });

export const rateTable = z.array(rate).min(1);
export const rateTableWithBanks = z.array(rate.extend({ providers: z.array(figure).min(1).optional() })).min(1);
export const singleRate = rate;

export const currencyList = z
  .array(
    z.object({ iso_code: code, name: z.string().min(1), type: z.enum(['currency', 'metal', 'crypto']), start_date: day, end_date: day }),
  )
  .min(1);

export const errorAnswer = z.object({ status: z.number(), message: z.string().min(1) });

export type Rate = z.infer<typeof rate>;
export type Figure = z.infer<typeof figure>;
export type RateWithBanks = Rate & { providers?: Figure[] };
