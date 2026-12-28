import { boardItemLimit, type SubjectBoard } from '@rezics/document';
import * as v from 'valibot';

export type Answer = { passed: ReadonlySet<string>; reasons: ReadonlyMap<string, string> };
export const reasonLimit = 160;
const reason = v.pipe(
  v.string(),
  v.minLength(1),
  v.maxLength(reasonLimit),
  v.check((text) => text.trim() === text && !/[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]/u.test(text)),
);
export const validReason = (value: string) => v.is(reason, value);
const entries = v.pipe(
  v.array(
    v.strictObject({
      key: v.pipe(v.string(), v.uuid()),
      pass: v.optional(v.literal(true)),
      reason: v.optional(reason),
    }),
  ),
  v.maxLength(boardItemLimit),
);
export type AnswerEntries = v.InferOutput<typeof entries>;

// Keep answer data outside the board. Neither a Post nor an editable copy carries it.
export function readAnswer(board: SubjectBoard, value: unknown): Answer {
  if (board.kind !== 'ranking' && board.kind !== 'tier') throw new Error('Invalid answer layout');
  const items = new Map(board.items.map((item) => [item.key, item]));
  const passed = new Set<string>();
  const reasons = new Map<string, string>();
  for (const { key, pass, reason } of v.parse(entries, value)) {
    const item = items.get(key);
    const unplaced = item?.cell === -1;
    if (!item || passed.has(key) || reasons.has(key) || (!pass && !reason) || Boolean(pass) !== unplaced)
      throw new Error('Invalid answer entry');
    if (pass) passed.add(key);
    if (reason) reasons.set(key, reason);
  }
  return { passed, reasons };
}
