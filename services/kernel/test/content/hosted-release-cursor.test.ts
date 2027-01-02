import { expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { InvalidHostedCursorError } from '../../src/content/hosted-chapters-model.ts';
import { readHostedReleaseCursor, writeHostedReleaseCursor } from '../../src/content/hosted-release-cursor.ts';
import { newId } from '../../src/route/route.ts';
import { decodeCursor, encodeCursor } from '../../src/tokens/cursor.ts';

const issuedAt = Date.parse('2026-11-13T10:00:00.000Z');
const binding = { operation: 'content.hosted-catalogue.languages', parameters: { viewer: 'anonymous', limit: 1 } };
const ring = { current: 1, keys: new Map([[1, randomBytes(32)]]) };

test('language cursors hide the entire seek and its length while preserving the original expiry across rotation', () => {
  const revisionId = newId(9);
  const firstVersion = '9223372036854775807';
  const language = 'en-x-' + Array(6).fill('abcdefgh').join('-') + '-abcd';
  const state = { after: [revisionId, firstVersion, language], epoch: 2, issuedAt };
  const token = writeHostedReleaseCursor(ring, binding, state);
  const envelope = Buffer.from(token.split('.')[0]!, 'base64url').subarray(2).toString('utf8');
  for (const field of state.after) expect(envelope).not.toContain(field);
  expect(writeHostedReleaseCursor(ring, binding, state)).not.toBe(token);
  expect(writeHostedReleaseCursor(ring, binding, { ...state, after: [revisionId, '1', 'en'] })).toHaveLength(
    token.length,
  );

  const rotated = { current: 2, keys: new Map(ring.keys).set(2, randomBytes(32)) };
  const resumed = readHostedReleaseCursor(rotated, binding, token, issuedAt + 14 * 60_000);
  expect(resumed).toEqual(state);
  const next = writeHostedReleaseCursor(rotated, binding, { ...resumed, after: [revisionId, '2', 'de'] });
  expect(() => readHostedReleaseCursor(rotated, binding, next, issuedAt + 15 * 60_000 + 1)).toThrow(
    InvalidHostedCursorError,
  );
  rotated.keys.delete(1);
  expect(() => readHostedReleaseCursor(rotated, binding, token, issuedAt)).toThrow(InvalidHostedCursorError);
  expect(readHostedReleaseCursor(rotated, binding, next, issuedAt).after).toEqual([revisionId, '2', 'de']);
});

test('an internal release cursor keeps microseconds, occurrence, Work and emitted identities confidential', () => {
  const releases = { ...binding, operation: 'content.hosted-chapters.releases' };
  const emitted = Array.from({ length: 19 }, () => newId(9));
  const state = { after: ['2026-11-13T09:59:59.123456Z', newId(9), newId(9), emitted.join(',')], epoch: 7, issuedAt };
  const token = writeHostedReleaseCursor(ring, releases, state);
  const envelope = Buffer.from(token.split('.')[0]!, 'base64url').subarray(2).toString('utf8');
  for (const field of [...state.after, ...emitted]) expect(envelope).not.toContain(field);
  expect(readHostedReleaseCursor(ring, releases, token, issuedAt)).toEqual(state);
  expect(() => readHostedReleaseCursor(ring, binding, token, issuedAt)).toThrow(InvalidHostedCursorError);
});

test('comparison cursors reject a changed selector, a readable tuple and damaged ciphertext even under a valid seal', () => {
  const comparison = { operation: 'content.hosted-catalogue.release-comparison', parameters: { stageId: newId(9) } };
  const state = { after: ['selected', 3, '27', 'fr-CA'], epoch: 9, issuedAt };
  const token = writeHostedReleaseCursor(ring, comparison, state);
  expect(readHostedReleaseCursor(ring, comparison, token, issuedAt)).toEqual(state);
  expect(readHostedReleaseCursor(ring, comparison, token, issuedAt + 16 * 60_000)).toEqual(state);
  expect(() => readHostedReleaseCursor(ring, comparison, token, issuedAt + 24 * 60 * 60_000 + 1)).toThrow(
    InvalidHostedCursorError,
  );
  const changed = { ...comparison, parameters: { stageId: newId(9) } };
  expect(() => readHostedReleaseCursor(ring, changed, token, issuedAt)).toThrow(InvalidHostedCursorError);
  const readable = encodeCursor(ring, comparison, state, issuedAt);
  expect(() => readHostedReleaseCursor(ring, comparison, readable, issuedAt)).toThrow(InvalidHostedCursorError);
  const outer = decodeCursor(ring, comparison, token, issuedAt);
  if (!outer.ok || typeof outer.after[1] !== 'string') throw new Error('Missing encrypted seek');
  const bytes = Buffer.from(outer.after[1], 'base64url');
  bytes[bytes.length - 1] = bytes.at(-1)! ^ 1;
  outer.after[1] = bytes.toString('base64url');
  const damaged = encodeCursor(ring, comparison, outer, issuedAt);
  expect(() => readHostedReleaseCursor(ring, comparison, damaged, issuedAt)).toThrow(InvalidHostedCursorError);
});
