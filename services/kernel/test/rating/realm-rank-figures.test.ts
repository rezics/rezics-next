import { expect, test } from 'bun:test';
import type { PoolClient } from 'pg';
import { readRankFigures } from '../../src/rating/realm-rank-packets.ts';
import { ProblemError } from '../../src/http/problem-error.ts';
import {
  createFigureSource,
  figureKeys,
  proveFigureRows,
  type FigureRow,
  type RealmRankFigureScope,
} from '../../src/rating/realm-rank-figures.ts';
import type { SelectionEvidence } from '../../src/rating/realm-rank-observation.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/standard-question.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';

function fixtureSource(io: Omit<Parameters<typeof createFigureSource>[0], 'scopeSelection'>) {
  return createFigureSource({
    ...io,
    async scopeSelection(...args) {
      const live = await io.selection(...args);
      return {
        live,
        publication: 'caption',
        questionHome: { partition: 0, epoch: 1 },
        rawPrior: { present: true, epoch: live.priorEpoch ?? 0, active: live.priorActive },
      };
    },
  });
}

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
  const source = fixtureSource({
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
  const source = fixtureSource({ selection: async () => scope, read: async () => rows });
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
      const source = fixtureSource({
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

test('one finite scope brackets projection and two complete proofs with the original reader', async () => {
  const events: string[] = [];
  const source = fixtureSource({
    async selection(reader) {
      if (reader !== actor) throw new ProblemError('not_found');
      events.push('selection');
      return scope;
    },
    async read() {
      events.push('keys');
      return [orchards, siege];
    },
  });
  const ids = [siege.subjectId, orchards.subjectId];
  const deadline = Date.now() + 5000;
  const staged = await source.withFigureScope(actor, selected, { deadline }, async ({ basis, read }) => {
    events.push('enumerate');
    const first = await read(ids);
    events.push('project');
    const second = await read(ids.toReversed());
    expect(second.basis).toBe(first.basis);
    expect(first.basis).not.toBe(basis);
    return first.figures.map((item) => item.figure?.score);
  });
  expect(staged).toEqual([0, undefined]);
  expect(events).toEqual(['selection', 'enumerate', 'keys', 'project', 'keys', 'selection']);
});

test('a lost closing grant withholds a staged result and supersedes a private callback error', async () => {
  for (const fail of [false, true]) {
    let granted = true;
    let checks = 0;
    const source = fixtureSource({
      async selection(reader) {
        checks++;
        if (reader !== actor || !granted) throw new ProblemError('not_found');
        return scope;
      },
      async read() {
        return [mira];
      },
    });
    const operation = source.withFigureScope(actor, selected, { deadline: Date.now() + 5000 }, async ({ read }) => {
      const privateRow = await read([mira.subjectId]);
      granted = false;
      if (fail) throw new Error(privateRow.basis);
      await read([mira.subjectId]);
      return privateRow;
    });
    await expect(operation).rejects.toMatchObject({ code: 'not_found', detail: undefined });
    expect(checks).toBe(2);
  }
});

test('finite reads cannot be skipped, replayed outside the operation or replaced after failure', async () => {
  const deadline = Date.now() + 5000;
  const source = fixtureSource({
    async selection() {
      return scope;
    },
    async read() {
      return [mira];
    },
  });
  let retained!: RealmRankFigureScope['read'];
  const common = await source.withFigureScope(actor, selected, { deadline }, async ({ basis, read }) => {
    retained = read;
    await read([]);
    await read([]);
    return basis;
  });
  await expect(retained([])).rejects.toMatchObject({ code: 'index_not_ready' });
  for (const mode of ['skip', 'change', 'catch', 'extra']) {
    const operation = source.withFigureScope(actor, selected, { deadline }, async ({ basis, read }) => {
      expect(basis).toBe(common);
      await read([]);
      if (mode === 'extra') await read([]);
      if (mode === 'change') await read([mira.subjectId]);
      if (mode === 'catch' || mode === 'extra') await read([mira.subjectId]).catch(() => {});
      return basis;
    });
    await expect(operation).rejects.toMatchObject({
      code: mode === 'change' ? 'search_restart_required' : 'index_not_ready',
    });
  }
});

test('prepared equality keeps a raw prior change even if both live selections are inactive', async () => {
  const live = { ...scope, priorActive: false, priorEpoch: null, priorIdentity: 'other' };
  let rawPrior = { present: true, epoch: 2, active: false };
  const source = createFigureSource({
    async selection() {
      return live;
    },
    async scopeSelection() {
      return { live, publication: 'caption', questionHome: { partition: 0, epoch: 1 }, rawPrior };
    },
    async read() {
      throw new Error('Empty scope must not fetch keys');
    },
  });
  const observe = (change?: () => void) =>
    source.withFigureScope(actor, selected, { deadline: Date.now() + 5000 }, async ({ basis, durableBasis, read }) => {
      await read([]);
      change?.();
      await read([]);
      return { basis, durableBasis };
    });
  const inactive = await observe();
  rawPrior = { ...rawPrior, epoch: 3 };
  const replaced = await observe();
  expect(replaced.basis).toBe(inactive.basis);
  expect(replaced.durableBasis).not.toBe(inactive.durableBasis);
  await expect(
    observe(() => {
      rawPrior = { ...rawPrior, active: true };
    }),
  ).rejects.toMatchObject({ code: 'search_restart_required' });
});

test('packed tail proofs accept reordered packets but never replace a key from another packet', async () => {
  const first = figureKeys({ ...selected, subjectIds: [mira.subjectId, siege.subjectId] });
  const second = figureKeys({ ...selected, subjectIds: [eric.subjectId] });
  const m = { ...mira, packet: 1 };
  const s = { ...siege, packet: 1 };
  const e = { ...eric, packet: 2 };
  async function prove(rows: (FigureRow & { packet: number })[]) {
    const client = { query: async () => ({ rows }) } as unknown as PoolClient;
    const proof = await readRankFigures(client, first, [second]);
    return [...proveFigureRows(first, proof.slice(0, 2), scope), ...proveFigureRows(second, proof.slice(2), scope)].map(
      (point) => point.subjectId,
    );
  }
  expect(await prove([e, s, m])).toEqual([mira.subjectId, siege.subjectId, eric.subjectId]);
  await expect(prove([s, m])).rejects.toMatchObject({ code: 'index_not_ready' });
  await expect(prove([e, m, m])).rejects.toMatchObject({ code: 'index_not_ready' });
  await expect(prove([{ ...e, packet: 1 }, { ...s, packet: 2 }, m])).rejects.toMatchObject({ code: 'index_not_ready' });
});
