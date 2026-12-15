import { expect, test } from 'bun:test';
import { EMPTY_RECOVERY_LIMITS, emptyRecoveryPrefixes, readEmptyRecovery } from '../../src/search/empty-recovery.ts';

test('empty recovery uses at most two native prefixes and returns only bounded near titles at the same cut', async () => {
  expect(emptyRecoveryPrefixes('prejudise')).toEqual(['pre', 'pr']);
  expect(emptyRecoveryPrefixes('星空')).toEqual(['星']);
  let reads = 0;
  const recovery = await readEmptyRecovery({
    query: 'prejudise',
    asOf: '2026-11-04T00:00:00.000Z',
    actions: [{ kind: 'edit-query' }],
    async read(_prefix, limit) {
      reads++;
      expect(limit).toBe(EMPTY_RECOVERY_LIMITS.candidatesPerRead);
      return {
        asOf: '2026-11-04T00:00:00.000Z',
        candidates: Array.from({ length: 8 }, (_, index) => ({ id: `subject-${index}`, label: 'Pride and Prejudice' })),
      };
    },
  });
  expect(reads).toBe(2);
  expect(recovery.status).toBe('ready');
  expect(recovery.alternatives).toHaveLength(3);
  expect(new TextEncoder().encode(JSON.stringify(recovery)).byteLength).toBeLessThanOrEqual(
    EMPTY_RECOVERY_LIMITS.envelopeBytes,
  );
});

test('recovery refuses mismatched freshness and preserves explicit action advice when a source is preparing', async () => {
  const actions = [
    { kind: 'edit-query' as const },
    { kind: 'remove-facet' as const, property: 'schema:genre', value: 'fiction' },
  ];
  const stale = await readEmptyRecovery({
    query: 'prejudise',
    asOf: 'first-cut',
    actions,
    async read() {
      return { asOf: 'replacement-cut', candidates: [{ id: 'stale', label: 'Pride and Prejudice' }] };
    },
  });
  expect(stale).toEqual({ status: 'unavailable', alternatives: [], actions });
  const preparing = await readEmptyRecovery({
    query: 'prejudise',
    asOf: 'first-cut',
    actions,
    async read() {
      throw new Error('index is preparing');
    },
    failureStatus: () => 'preparing',
  });
  expect(preparing.status).toBe('preparing');
  expect(preparing.actions).toEqual(actions);
});

test('recovery compares every caught-up native frontier and preserves both actual observation times', async () => {
  const owner = {};
  const parent = { owner, asOf: '2026-11-28T10:00:00.000Z', digest: 'original' };
  const child = { ...parent, asOf: '2026-11-28T10:00:00.125Z' };
  const actions = [{ kind: 'edit-query' } as const];
  async function read(second: typeof child | undefined, asOf = child.asOf) {
    return readEmptyRecovery({
      query: 'prejudise',
      asOf: parent.asOf,
      cut: parent,
      actions,
      async read(prefix) {
        return {
          asOf: prefix === 'pre' ? child.asOf : asOf,
          cut: prefix === 'pre' ? child : second,
          candidates: [{ id: 'one', label: 'Pride and Prejudice' }],
        };
      },
    });
  }
  expect(await read(child)).toEqual({
    status: 'ready',
    alternatives: [{ query: 'Pride and Prejudice', label: 'Pride and Prejudice' }],
    actions,
  });
  let reads = 0;
  const missing = await readEmptyRecovery({
    query: 'prejudise',
    asOf: parent.asOf,
    cut: null,
    actions,
    async read() {
      reads++;
      return { asOf: parent.asOf, candidates: [{ id: 'one', label: 'Pride and Prejudice' }] };
    },
  });
  expect(reads).toBe(0);
  for (const result of [
    missing,
    await read({ ...child, digest: 'new-frontier' }),
    await read({ ...child, owner: {} }),
    await read(undefined, parent.asOf),
    await read(child, parent.asOf),
  ])
    expect(result).toEqual({ status: 'unavailable', alternatives: [], actions });
});
