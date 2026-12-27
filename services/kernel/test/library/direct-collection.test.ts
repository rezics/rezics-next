import { expect, test } from 'bun:test';
import { ProblemError } from '../../src/http/problem-error.ts';
import {
  admitPopulation,
  completeCollection,
  curatedSupports,
  eligiblePopulation,
  publishedSupports,
  visitorWindow,
  type Anchor,
} from '../../src/library/direct-collection-proof.ts';

function fails(operation: () => unknown, code: ProblemError['code']) {
  try {
    operation();
  } catch (error) {
    expect(error).toMatchObject({ code });
    return;
  }
  throw new Error('Expected a refused Collection read');
}

const generation = 'current';
const source = 'curated.1';
const manual = {
  membershipKind: 'curated',
  curatorAccountId: 'curator',
  visibility: 'private',
  authority: 'curated',
  outputPublication: null,
} as const;
const admission = { lostCurator: false, memberCount: 20 };
const point = (allowed: boolean, redirect: string | null = null, version = 1): Anchor => ({
  allowed,
  redirect,
  evidence: [version],
});
const same = (id: string) => ({ generation, occurrence: id, original: id, terminal: id });
const allowance = {
  reservationId: 'one-request',
  remaining: {
    candidateKeys: 43,
    nativeRows: 1024,
    nativePoints: 256,
    bytes: 65536,
    emptySeeks: 16,
    statements: 12,
    witnessKeys: 128,
    identityMetadataRows: 0,
  },
};

test('admission reserves lookahead before enumeration and distinguishes a private rule from a published selection', () => {
  expect(admitPopulation(manual, admission, 41)).toEqual({ manual: true, count: 20 });
  fails(() => admitPopulation(manual, admission, 20), 'unsupported_query');
  fails(() => admitPopulation(manual, { ...admission, lostCurator: true }, 41), 'not_found');
  const dynamic = { ...manual, membershipKind: 'dynamic', authority: 'private_builtin' } as const;
  fails(() => admitPopulation(dynamic, admission, 41), 'unsupported_query');
  const waiting = { ...dynamic, visibility: 'public', authority: 'unavailable_output' } as const;
  fails(() => admitPopulation(waiting, admission, 41), 'dependency_unavailable');
  const frozen = {
    ...waiting,
    curatorAccountId: null,
    authority: 'activated_output',
    outputPublication: {
      members: '3',
      generation,
      position: '2',
      memberFence: '1',
      sourceGeneration: '2',
      nativeXid: '1',
      transactionId: 'publication',
    },
  } as const;
  expect(admitPopulation(frozen, admission, 4)).toEqual({ manual: false, count: 3 });
});

test('empty needs a pinned head, a missing live witness or a truncated range stays unknown', () => {
  const empty = { generation, occurrence: null, original: null, terminal: null };
  expect(curatedSupports([empty], generation, 0)).toEqual([]);
  fails(() => curatedSupports([], generation, 0), 'dependency_unavailable');
  fails(() => curatedSupports([empty], 'successor', 0), 'stale_cursor');
  fails(() => curatedSupports([{ ...same('A'), terminal: null }], generation, 1), 'dependency_unavailable');
  fails(() => curatedSupports([same('A')], generation, 2), 'dependency_unavailable');
  fails(() => curatedSupports([same('A'), same('A')], generation, 2), 'dependency_unavailable');
});

test('manual B can match only via a readable alias, A once, zero and unrated survive, non-Subjects do not expand', () => {
  const rows = [
    same('A'),
    { ...same('A'), occurrence: 'A2' },
    { ...same('alias'), terminal: 'B' },
    { ...same('lost'), terminal: 'B' },
    { ...same('Post'), original: null, terminal: null },
    same('Siege'),
    same('Orchards'),
    same('higher'),
  ];
  const supports = curatedSupports(rows, generation, rows.length);
  const anchors = new Map(['A', 'B', 'Siege', 'Orchards'].map((id) => [id, point(true)]));
  anchors.set('alias', point(true, 'B')).set('lost', point(false, 'B')).set('higher', point(false));
  const read = () => eligiblePopulation({ source, supports }, anchors);
  const first = read();
  expect(first.subjectIds).toEqual(['A', 'B', 'Orchards', 'Siege']);
  anchors.set('alias', point(false, 'B'));
  expect(read().subjectIds).not.toContain('B');
  anchors.set('lost', point(true, 'B'));
  expect(read().subjectIds).toEqual(first.subjectIds);
  expect(read().digest).not.toBe(first.digest);
  anchors.set('B', point(false));
  expect(read().subjectIds).not.toContain('B');
  anchors.set('alias', point(false, 'elsewhere'));
  fails(read, 'dependency_unavailable');
});

test('final observation uses the remainder and catches a change only in excluded evidence on a full page', async () => {
  const supports = Array.from({ length: 21 }, (_, i) => same(String(i)));
  const anchors = new Map(supports.map(({ original }) => [original, point(original !== '20')]));
  const seen: number[] = [];
  const result = await completeCollection(allowance, async (remaining) => {
    seen.push(remaining.remaining.candidateKeys);
    return {
      ...eligiblePopulation({ source, supports }, anchors),
      work: { reservationId: remaining.reservationId, used: { ...remaining.remaining, candidateKeys: 21 } },
    };
  });
  expect(result.subjectIds).toHaveLength(20);
  anchors.set('20', point(false, null, 2));
  await expect(
    result.revalidate({ ...allowance, remaining: { ...allowance.remaining, candidateKeys: 22 } }),
  ).rejects.toMatchObject({ code: 'stale_cursor', work: { used: { candidateKeys: 21 } } });
  expect(seen).toEqual([43, 22]);
});

test('even a proved empty Collection reauthorizes and conceals a revoked read grant', async () => {
  let allowed = true;
  const result = await completeCollection(allowance, async () => {
    if (!allowed) throw new ProblemError('not_found');
    return {
      ...eligiblePopulation({ source, supports: [] }, new Map()),
      work: { reservationId: allowance.reservationId, used: allowance.remaining },
    };
  });
  allowed = false;
  await expect(result.revalidate(allowance)).rejects.toMatchObject({ code: 'not_found' });
});

test('owner overflow is explicit and does not convert unrelated admission failures', () => {
  const full = { ...admission, memberCount: 100 };
  expect(admitPopulation(manual, full, 100, true)).toEqual({ manual: true, count: 100, overflow: true });
  expect(admitPopulation(manual, { ...full, memberCount: 99 }, 100, true)).toEqual({ manual: true, count: 99 });
  fails(() => admitPopulation(manual, full, 100), 'unsupported_query');
  fails(() => admitPopulation(manual, full, 101, true), 'unsupported_query');
  fails(() => admitPopulation({ ...manual, membershipKind: 'dynamic' }, full, 100, true), 'unsupported_query');
  fails(() => admitPopulation(manual, { ...full, lostCurator: true }, 100, true), 'not_found');
});

test('a larger curated visitor seek preserves owner overflow and consistent mappings across packets', () => {
  const full = { ...admission, memberCount: 150 };
  for (const visibility of ['public', 'unlisted'] as const) {
    const list = { ...manual, visibility };
    expect(admitPopulation(list, full, 100, false, 151)).toEqual({ manual: true, count: 150, expanded: true });
    fails(() => admitPopulation(list, full, 100, false, 150), 'unsupported_query');
    const shared = { ...admission, memberCount: 12_000 };
    expect(admitPopulation(list, shared, 100, false, 151, true).visitor).toBe(true);
    expect(admitPopulation(list, shared, 100, true, 151, true).overflow).toBe(true);
    expect(admitPopulation(list, full, 100, false, 151, true).expanded).toBe(true);
    fails(() => admitPopulation(list, shared, 100, false, 151), 'unsupported_query');
  }
  fails(() => admitPopulation(manual, full, 100, false, 151, true), 'unsupported_query');
  const rows = Array.from({ length: 100 }, (_, i) => same(String(i)));
  rows[0] = { ...same('alias'), terminal: 'result' };
  const append = (original: string, terminal: string) =>
    curatedSupports([...rows, { ...same('last'), original, terminal }], generation, 101);
  expect(append('alias', 'result')).toHaveLength(101);
  fails(() => append('alias', 'changed'), 'dependency_unavailable');
  fails(() => append('result', 'changed'), 'dependency_unavailable');
  fails(() => append('new', 'alias'), 'dependency_unavailable');
});

test('a sealed visitor pays both lookaheads and keeps selected keys separate from restored originals', () => {
  const list = {
    ...manual,
    visibility: 'public',
    membershipKind: 'dynamic',
    authority: 'activated_output',
    outputPublication: {
      members: '149',
      generation,
      position: '2',
      memberFence: '1',
      sourceGeneration: '2',
      nativeXid: '1',
      transactionId: 'tx',
    },
  } as const;
  const large = { ...list, outputPublication: { ...list.outputPublication, members: '12000' } };
  expect(admitPopulation(large, admission, 100, true, 150, true)).toEqual({
    manual: false,
    count: 12000,
    visitor: true,
  });
  expect(admitPopulation({ ...large, curatorAccountId: null }, admission, 100, false, 150, true).visitor).toBe(true);
  const bound = visitorWindow(151, 600, true);
  expect(bound).toBe(150);
  expect(visitorWindow(151, 600, false)).toBe(151);
  expect(admitPopulation(list, admission, 100, true, bound)).toEqual({ manual: false, count: 149, expanded: true });
  fails(
    () =>
      admitPopulation(
        { ...list, outputPublication: { ...list.outputPublication, members: '150' } },
        admission,
        100,
        true,
        bound,
      ),
    'unsupported_query',
  );
  fails(() => admitPopulation({ ...list, visibility: 'private' }, admission, 100, true, bound), 'unsupported_query');
  fails(() => admitPopulation(list, admission, 100, true, visitorWindow(151, 597, true)), 'unsupported_query');
  const selected = [
    { original: 'retained', terminal: 'B' },
    { original: 'alias', terminal: 'B' },
  ];
  const restored = [{ original: 'A', terminal: 'B' }, selected[1]!];
  const supports = publishedSupports(selected, restored);
  expect(supports[0]).toEqual({ occurrence: 'retained', original: 'A', terminal: 'B' });
  const anchors = new Map([
    ['A', point(false, 'B')],
    ['B', point(true)],
    ['alias', point(true, 'B')],
  ]);
  expect(eligiblePopulation({ source, supports }, anchors).subjectIds).toEqual(['B']);
  anchors.set('alias', point(false, 'B'));
  expect(eligiblePopulation({ source, supports }, anchors).subjectIds).toEqual([]);
  fails(() => publishedSupports(selected, restored.slice(1)), 'dependency_unavailable');
  fails(() => publishedSupports(selected, [{ original: 'A', terminal: 'X' }, restored[1]!]), 'dependency_unavailable');
  fails(() => publishedSupports([selected[0]!, selected[0]!], restored), 'dependency_unavailable');
});
