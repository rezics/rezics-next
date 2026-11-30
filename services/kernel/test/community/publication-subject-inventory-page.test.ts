import { expect, test } from 'bun:test';
import {
  decodePublicationInventoryCursor,
  encodePublicationInventoryCursor,
  provePublicationInventoryPage,
  publicationInventoryCursorBinding,
} from '../../src/community/publication-subject-inventory-page.ts';
import type { AccountActor } from '../../src/request/access.ts';

const actor: AccountActor = {
  kind: 'account',
  accountId: '01940000-0000-7000-8000-000000000001',
  clientId: 'web',
  authnEpoch: 3,
  requestedBy: null,
  scopes: ['realm:publish', 'subject:read'],
};
const work = '01940000-0000-7000-8000-000000000002';
const otherWork = '01940000-0000-7000-8000-000000000003';
const generation = 'bb425091-28b3-4252-9fbd-ac3ef66a1432';
const otherGeneration = '35696f88-b595-4204-b4a5-e37b127415ef';
const now = new Date('2026-11-26T20:00:00Z');
const ring = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(9)]]) };
const rows = Array.from({ length: 21 }, (_, i) => ({
  seekKey: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  title: `Admitted Realm ${i + 1}`,
}));
const binding = (as = actor, subjectId = work, id = generation, languages = ['en', 'zh-Hant']) =>
  publicationInventoryCursorBinding(as, subjectId, id, languages);

test('a private raw lookahead never gives a prefix, cursor, count, or progress for a sparse publication window', () => {
  // The exact caller may only provide admitted observations, so protected rows do not occupy output slots.
  const manageable = [rows[0]!, rows[2]!];
  expect(provePublicationInventoryPage(manageable, true)).toEqual({
    kind: 'certified',
    rows: manageable,
    anchor: null,
  });
  expect(provePublicationInventoryPage(manageable, false)).toEqual({ kind: 'undetermined' });
  expect(provePublicationInventoryPage([], false)).toEqual({ kind: 'undetermined' });
  expect(provePublicationInventoryPage([], true)).toEqual({ kind: 'certified', rows: [], anchor: null });
  expect(provePublicationInventoryPage(rows.slice(0, 20), false)).toEqual({ kind: 'undetermined' });
  expect(provePublicationInventoryPage(rows.slice(0, 20), true)).toMatchObject({ anchor: null });
});

test('a proven continuation uses the last disclosed key, never the lookahead or hidden row', () => {
  expect(provePublicationInventoryPage(rows, false)).toEqual({
    kind: 'certified',
    rows: rows.slice(0, 20),
    anchor: rows[19]!.seekKey,
  });
  expect(provePublicationInventoryPage(rows, true)).toEqual(provePublicationInventoryPage(rows, false));
  expect(() => provePublicationInventoryPage([...rows, rows[0]!], true)).toThrow(
    'Unbounded publication inventory observations',
  );
});

test('a disclosure cursor is encrypted, expiring and bound to the original Work and exact viewer authority', async () => {
  const step = { epoch: 7, seekKey: rows[19]!.seekKey };
  const first = await encodePublicationInventoryCursor(ring, binding(), step, now);
  const second = await encodePublicationInventoryCursor(ring, binding(), step, now);
  expect(first).not.toBe(second);
  expect(Buffer.from(first, 'base64url').includes(step.seekKey)).toBe(false);
  expect(Buffer.from(first, 'base64url').includes(rows[20]!.seekKey)).toBe(false);
  expect(await decodePublicationInventoryCursor(ring, binding(), first, now)).toEqual(step);

  for (const wrongBinding of [
    binding({ ...actor, accountId: otherWork }),
    binding({ ...actor, clientId: 'other-client' }),
    binding({ ...actor, requestedBy: otherWork }),
    binding({ ...actor, scopes: ['subject:read'] }),
    binding({ ...actor, authnEpoch: 4 }),
    binding(actor, otherWork),
    binding(actor, work, otherGeneration),
    binding(actor, work, generation, ['zh-Hant', 'en']),
  ])
    expect(await decodePublicationInventoryCursor(ring, wrongBinding, first, now)).toBeNull();
  expect(
    await decodePublicationInventoryCursor(
      ring,
      binding({ ...actor, scopes: [...actor.scopes].reverse() }),
      first,
      now,
    ),
  ).toEqual(step);
  const changed = first.slice(0, 24) + (first[24] === 'A' ? 'B' : 'A') + first.slice(25);
  expect(await decodePublicationInventoryCursor(ring, binding(), changed, now)).toBeNull();
  expect(
    await decodePublicationInventoryCursor(ring, binding(), first, new Date(now.getTime() + 16 * 60_000)),
  ).toBeNull();
});
