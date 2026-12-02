import { expect, test } from 'bun:test';
import {
  MESSAGING_DELIVERY_CURSOR_LENGTH,
  openMessagingDeliveryCursor,
  sealMessagingDeliveryCursor,
} from '../../src/messaging/delivery-cursor.ts';
import type { KeyRing } from '../../src/tokens/seal.ts';

const alice = '0b9f3c1e-5d2a-7e7b-9a41-6c8d2f1e7a35';
const bob = '1c0a4d2f-6e3b-7f8c-8b52-7d9e3a2f8b46';
const first = new Uint8Array(32).fill(1);
const second = new Uint8Array(32).fill(2);
const original = { current: 1, keys: new Map([[1, first]]) } satisfies KeyRing;
const rotated = {
  current: 2,
  keys: new Map([
    [1, first],
    [2, second],
  ]),
} satisfies KeyRing;

test('an account can recover its exact 64-bit position from a fixed-size opaque cursor', () => {
  for (const position of ['0', '1', '9007199254740993', '9223372036854775807']) {
    const cursor = sealMessagingDeliveryCursor(original, alice, position);
    expect(cursor.length).toBe(MESSAGING_DELIVERY_CURSOR_LENGTH);
    expect(openMessagingDeliveryCursor(original, alice, cursor)).toBe(position);
    expect(openMessagingDeliveryCursor(original, bob, cursor)).toBeNull();
    expect(openMessagingDeliveryCursor(original, alice.toUpperCase(), cursor)).toBeNull();
    expect(sealMessagingDeliveryCursor(original, alice, position)).not.toBe(cursor);
  }
});

test('the cursor rejects malformed input and authenticated bytes modified in any field', () => {
  const cursor = sealMessagingDeliveryCursor(original, alice, '49');
  const bytes = Buffer.from(cursor, 'base64url');
  for (let index = 0; index < bytes.length; index++) {
    const changed = Buffer.from(bytes);
    changed[index] = bytes[index]! ^ 1;
    expect(openMessagingDeliveryCursor(rotated, alice, changed.toString('base64url'))).toBeNull();
  }
  for (const invalid of ['', cursor.slice(1), `${cursor}=`, ` ${cursor.slice(1)}`, 'A'.repeat(5_000)])
    expect(openMessagingDeliveryCursor(original, alice, invalid)).toBeNull();
});

test('the current key seals new positions while an old cursor survives until its key is retired', () => {
  const old = sealMessagingDeliveryCursor(original, alice, '32');
  const fresh = sealMessagingDeliveryCursor(rotated, alice, '33');
  const retired = { current: 2, keys: new Map([[2, second]]) } satisfies KeyRing;
  expect(openMessagingDeliveryCursor(rotated, alice, old)).toBe('32');
  expect(openMessagingDeliveryCursor(original, alice, fresh)).toBeNull();
  expect(openMessagingDeliveryCursor(retired, alice, fresh)).toBe('33');
  expect(openMessagingDeliveryCursor(retired, alice, old)).toBeNull();

  const reusedKeyIds = {
    current: 2,
    keys: new Map([
      [1, first],
      [2, first],
    ]),
  } satisfies KeyRing;
  const relabeled = Buffer.from(old, 'base64url');
  relabeled[1] = 2;
  expect(openMessagingDeliveryCursor(reusedKeyIds, alice, relabeled.toString('base64url'))).toBeNull();
});

test('issuance only accepts canonical non-negative PostgreSQL bigint text and routed accounts', () => {
  for (const position of ['', '01', '-1', '+1', '1.0', '1e2', ' 1', '1\n', '9223372036854775808', '1'.repeat(5_000)])
    expect(() => sealMessagingDeliveryCursor(original, alice, position)).toThrow();
  expect(() => sealMessagingDeliveryCursor(original, 'bob', '0')).toThrow(TypeError);
});
