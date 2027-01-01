import {
  type bookGiveawayAccess,
  type BookGiveawayCommand,
  type BookGiveawayDownload,
  type ShopChunk,
} from '@rezics/client';
import * as v from 'valibot';
import { retainedCommand } from '../commands';

export type GiveawayAdmission = NonNullable<Awaited<ReturnType<typeof bookGiveawayAccess>>>;
export type GiveawayRequest = BookGiveawayCommand | BookGiveawayDownload;
export type GiveawayResult =
  | { kind: 'accepted' | 'denied' | 'changed' | 'uncertain' | 'deferred' | 'unavailable' }
  | { kind: 'file'; chunk: ShopChunk };
const reference = {
  id: v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9._-]{0,63}$/)),
  review: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
};
const decision = { ...reference, confirm: v.literal(true), key: v.pipe(v.string(), v.uuid()) };
const ticket = v.pipe(v.string(), v.uuid());
const instant = v.pipe(v.string(), v.isoTimestamp());
export const giveawayRequest = v.variant('kind', [
  v.strictObject({
    ...decision,
    kind: v.literal('publish'),
    copies: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100)),
    startsAt: instant,
    endsAt: instant,
    terms: v.pipe(v.string(), v.minLength(1), v.maxLength(1024)),
  }),
  v.strictObject({ ...decision, kind: v.literal('enter') }),
  v.strictObject({ ...decision, kind: v.literal('withdraw'), ticket }),
  v.strictObject({ ...decision, kind: v.literal('claim'), ticket }),
  v.strictObject({ ...decision, kind: v.literal('draw') }),
  v.strictObject({
    ...reference,
    kind: v.literal('download'),
    offset: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(32 * 1024 ** 2 - 1)),
  }),
]);
export function pendingGiveaway(subject: string, id: string) {
  return retainedCommand<BookGiveawayCommand>(subject, 'giveaway:' + id, (raw) => {
    const parsed = v.safeParse(giveawayRequest, raw);
    return parsed.success && parsed.output.kind !== 'download' && parsed.output.id === id ? parsed.output : null;
  });
}
