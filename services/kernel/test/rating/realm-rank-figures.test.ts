import { expect, test } from 'bun:test';
import { ProblemError } from '../../src/http/problem-error.ts';
import { createFigureSource, type FigureRow } from '../../src/rating/realm-rank-figures.ts';
import type { SelectionEvidence } from '../../src/rating/realm-rank-observation.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/standard-question.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';

const actor = Object.freeze({
  kind: 'account' as const,
  accountId: '018f0000-0000-7000-8000-00a000000800',
  clientId: '018f0000-0000-7000-8000-00a000000801',
  authnEpoch: 3,
  requestedBy: null,
  scopes: Object.freeze(['realm:read', 'definitions:read']),
});
const context = { deadline: 4200 };
const selected = { realmId: '018f0000-0000-7000-8000-00c000000001', questionId: STANDARD_QUESTION_ID };
const scope: SelectionEvidence = {
  populationId: selected.realmId,
  populationHome: { partition: 12, epoch: 1, position: '1' },
  realmAuthority: 'reader',
  realmRevision: 'public',
  questionPublication: 'caption',
  questionIdentity: 'standard',
  questionProvenance: GLOBAL_CONTEXT,
  questionRevision: 1,
  question: {
    id: selected.questionId,
    revision: 1,
    label: 'Standard',
    grain: 'work',
    scale: { min: 0, max: 10, displayStep: 0.5 },
  },
  priorGeneration: '3',
  priorEpoch: 2,
  priorIdentity: 'standard',
  priorActive: true,
  priorUpdating: false,
};

const mira: FigureRow = {
  subjectId: '018f0000-0000-7000-8000-00a00000cffc',
  partition: 10,
  node: 'one',
  epoch: 1,
  position: '7',
  state: 'active',
  generation: '9',
  publication: '8',
  covered: '9',
  coverageRevision: '4',
  name: 'The Glass Almanac',
  securityRevision: '2',
  count: '5',
  mean: '6.0000',
  score: '3.0000',
  priorEpoch: 2,
  revision: '4',
  asOf: new Date('2026-11-01T00:00:00Z'),
  identity: 'standard',
  priorGeneration: '3',
  pending: false,
  rankScore: '3.0000',
  rankName: 'The Glass Almanac',
  agrees: true,
};
const eric = {
  ...mira,
  subjectId: '018f0000-0000-7000-8000-00b00000def1',
  partition: 11,
  mean: '10.0000',
  score: '5.0000',
  rankScore: '5.0000',
};
const siege = {
  ...mira,
  subjectId: '018f0000-0000-7000-8000-00a100000003',
  name: 'Siege',
  rankName: 'Siege',
  score: '0.0000',
  rankScore: '0.0000',
  mean: '0.0000',
};
const orchards = {
  ...mira,
  subjectId: '018f0000-0000-7000-8000-00a200000004',
  name: 'Orchards',
  rankName: null,
  rankScore: null,
  count: null,
  mean: null,
  score: null,
  priorEpoch: null,
  priorGeneration: null,
  revision: null,
  asOf: null,
  identity: null,
  agrees: false,
};

test('one exact Realm read preserves zero, missing, stale and four-vote answers across two homes', async () => {
  let rows: FigureRow[] = [eric, orchards, siege, mira];
  const calls: number[] = [];
  const source = createFigureSource({
    async selection(reader, _selected, deadline) {
      if (reader !== actor) throw new ProblemError('not_found');
      calls.push(deadline);
      return scope;
    },
    async read(keys, deadline) {
      calls.push(deadline);
      expect(keys).toMatchObject({ question_id: selected.questionId, population_id: selected.realmId });
      expect(keys.routes.toSorted()).toEqual([160, 161, 162, 176]);
      return rows;
    },
  });
  const admitted = await source.observeFigureScope(actor, selected, context);
  await expect(source.observeFigureScope(structuredClone(actor), selected, context)).rejects.toMatchObject({
    code: 'not_found',
  });
  const ids = [siege, mira, orchards, eric].map((row) => row.subjectId);
  const read = () => source.proveFigureBatch(actor, { ...selected, subjectIds: ids }, admitted, context);
  const first = await read();
  expect(calls).toEqual([4200, 4200, 4200, 4200]);
  expect(first.figures.map(({ subjectId }) => subjectId)).toEqual(ids);
  expect(first.figures.map(({ figure }) => figure?.score)).toEqual([0, 3, undefined, 5]);
  expect(first.figures[0]).toMatchObject({ scored: true, figure: { priorEpoch: 2, score: 0 } });
  ids.reverse();
  rows.reverse();
  const next = await read();
  expect(next.basis).toBe(first.basis);
  expect(next.figures).toEqual(first.figures.toReversed());

  rows = [
    { ...eric, count: '4', mean: null, score: null, rankScore: null, rankName: null, agrees: false },
    { ...mira, priorGeneration: '1', priorEpoch: 1 },
    siege,
    orchards,
  ];
  const changed = await read();
  expect(changed.basis).not.toBe(first.basis);
  expect(changed.figures.map(({ scored }) => scored)).toEqual([false, false, false, true]);
  expect(changed.figures[0]!.figure).toBeNull();
  expect(changed.figures[2]!.figure).toMatchObject({ mean: 6, score: null, priorEpoch: null });
});

test('a foreign key, inconsistent tuple or unavailable home withholds the complete batch', async () => {
  const input = { ...selected, subjectIds: [mira.subjectId, eric.subjectId] };
  let rows: readonly FigureRow[] = [mira, eric];
  const source = createFigureSource({ selection: async () => scope, read: async () => rows });
  const read = () => source.proveFigureBatch(actor, input, scope, context);
  const original = await read();
  for (const mismatch of [
    { rankScore: '0.0000' },
    { rankScore: null },
    { rankName: null },
    { agrees: false },
    { priorEpoch: 3 },
    { priorGeneration: '4' },
    { publication: null },
    { covered: '8' },
    { pending: true },
    { securityRevision: null },
    { partition: 10 },
    { subjectId: siege.subjectId },
    { subjectId: mira.subjectId },
  ]) {
    rows = [mira, { ...eric, ...mismatch }];
    await expect(read()).rejects.toMatchObject({ code: 'index_not_ready' });
  }
  for (const mismatch of [{ state: 'moved' }, { node: 'two' }]) {
    rows = [mira, { ...eric, ...mismatch }];
    await expect(read()).rejects.toMatchObject({ code: 'partition_unavailable' });
  }
  rows = [mira, { ...eric, publication: '9' }];
  expect((await read()).basis).not.toBe(original.basis);
});

test('selection changes or withdrawal at close refuse even an empty keyed proof', async () => {
  for (const subjectIds of [[], [mira.subjectId]]) {
    for (const deny of [true, false]) {
      let checks = 0;
      let reads = 0;
      const source = createFigureSource({
        async selection() {
          if (++checks === 1) return scope;
          if (deny) throw new ProblemError('not_found');
          return { ...scope, realmRevision: 'changed' };
        },
        async read() {
          reads++;
          return [mira];
        },
      });
      await expect(source.proveFigureBatch(actor, { ...selected, subjectIds }, scope, context)).rejects.toMatchObject({
        code: deny ? 'not_found' : 'search_restart_required',
      });
      expect(reads).toBe(subjectIds.length);
    }
  }
});
