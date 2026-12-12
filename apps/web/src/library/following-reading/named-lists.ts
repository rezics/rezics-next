import * as v from 'valibot';
import { realmPlace } from '../../community/realm-community/discussion-address';
import { locales } from '../../paraglide/runtime.js';

const slot = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8));
const version = v.pipe(v.string(), v.uuid());
const realm = v.custom<string>(realmPlace);
export function validListTitle(value: string) {
  return (
    value.length > 0 &&
    value === value.trim() &&
    value.isWellFormed() &&
    [...value].length <= 64 &&
    !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)
  );
}
const title = v.pipe(v.string(), v.check(validListTitle));
const payload = v.strictObject({
  title,
  realmIds: v.pipe(
    v.array(realm),
    v.minLength(1),
    v.maxLength(4),
    v.check((ids) => new Set(ids).size === ids.length),
  ),
});
const intent = v.strictObject({
  key: version,
  slot,
  expectedVersion: v.nullable(version),
  list: v.nullable(payload),
});
const source = v.variant('state', [
  v.strictObject({ state: v.literal('unavailable') }),
  v.strictObject({
    state: v.literal('available'),
    id: realm,
    title: v.pipe(
      v.string(),
      v.minLength(1),
      v.check((value) => !!value.trim() && [...value].length <= 1024),
    ),
  }),
]);
const summary = v.strictObject({ slot, version, title });
const selection = v.strictObject({
  slot,
  version,
  sources: v.pipe(v.array(source), v.minLength(1), v.maxLength(4)),
});
export const inventory = v.strictObject({
  items: v.pipe(
    v.array(summary),
    v.maxLength(8),
    v.check((items) => items.every((item, index) => !index || items[index - 1]!.slot < item.slot)),
  ),
  selected: v.nullable(selection),
});
export const listRequest = v.strictObject({
  reader: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  locale: v.picklist(locales),
  operation: v.variant('kind', [
    v.strictObject({ kind: v.literal('all') }),
    v.strictObject({ kind: v.literal('open'), slot, version }),
    v.strictObject({ kind: v.literal('write'), intent }),
  ]),
});
export type NamedIntent = v.InferOutput<typeof intent>;
export type NamedOperation = v.InferOutput<typeof listRequest>['operation'];
export type NamedInventory = v.InferOutput<typeof inventory>;
export type NamedResult =
  | { kind: 'ready'; value: NamedInventory }
  | { kind: 'unavailable'; withdrawn?: number[] }
  | { kind: 'confirmed' | 'denied' | 'conflict' | 'uncertain' };
