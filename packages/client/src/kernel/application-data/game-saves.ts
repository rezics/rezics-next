import { Type, type Static } from 'typebox';
import { Value } from 'typebox/value';

export const gameSaveLimits = Object.freeze({ slots: 16, name: 48, bytes: 96 * 1024 });
export const gameSaveKeySchema = Type.String({
  minLength: 36,
  maxLength: 36,
  pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$',
});
const closed = { additionalProperties: false } as const;
const slot = Type.Object(
  {
    name: Type.String({ minLength: 1, maxLength: gameSaveLimits.name, pattern: '^[a-zA-Z0-9_-]+$' }),
    data: Type.String({
      maxLength: 4 * Math.ceil(gameSaveLimits.bytes / 3),
      pattern: '^[A-Za-z0-9+/]*={0,2}$',
      description: 'Canonical padded RFC 4648 base64. All slots together may contain at most 96 KiB decoded.',
    }),
  },
  closed,
);
export const gameSaveValueSchema = Type.Object(
  {
    slots: Type.Array(slot, {
      minItems: 1,
      maxItems: gameSaveLimits.slots,
      description: 'Slot names are unique and case-sensitive.',
    }),
  },
  closed,
);
export type GameSaveValue = Static<typeof gameSaveValueSchema>;
export type GameSaveReceipt = { generation: number; revision: number };
export type GameSaveRecord = GameSaveReceipt & { value: GameSaveValue | null; writable: boolean };

export function isGameSaveKey(input: unknown): input is string {
  return Value.Check(gameSaveKeySchema, input);
}

export function isGameSaveValue(input: unknown): input is GameSaveValue {
  if (!Value.Check(gameSaveValueSchema, input)) return false;
  const names = new Set<string>();
  let bytes = 0;
  for (const { name, data } of input.slots) {
    if (names.has(name) || data.length % 4 !== 0) return false;
    names.add(name);
    // RFC 4648 requires zero unused bits in the last sextet. Count bytes without decoding private content.
    const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
    if (padding === 2 && !'AQgw'.includes(data.at(-3)!)) return false;
    if (padding === 1 && !'AEIMQUYcgkosw048'.includes(data.at(-2)!)) return false;
    bytes += (data.length / 4) * 3 - padding;
    if (bytes > gameSaveLimits.bytes) return false;
  }
  return true;
}
