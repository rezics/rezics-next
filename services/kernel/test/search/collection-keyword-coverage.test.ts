import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { declaredAccountActions } from '../../src/access/action-declarations.ts';
import { systemClock } from '../../src/clock.ts';
import type { VisitorCollectionSource } from '../../src/library/contract/index.ts';
import { routeOf } from '../../src/route/route.ts';
import { CollectionCoverageProgress, openCollectionCoverage } from '../../src/search/collection-coverage.ts';
import { ScopeWork, scopeAllowance, zeroScopeWork } from '../../src/search/scope-work.ts';
import { admittedAccess } from '../support/admitted-access.ts';

const id = (n: number) => '018f0000-0000-7000-8000-' + n.toString(16).padStart(4, '0') + '00000001';
const keyword = id(16);
const excluded = id(32);
const lineage = 'a'.repeat(64);
const restart = { code: 'search_restart_required' };

function visit() {
  const access = admittedAccess({ actions: declaredAccountActions(), clock: systemClock });
  const owner = { partition_no: 1, position: '3', epoch: 1, write_state: 'active' };
  const mapping = {
    subject_id: keyword,
    original: keyword,
    terminal: keyword,
    control_partition: 1,
    control_group: keyword,
    epoch: '1',
    owner_epoch: 1,
    dirty_revision: '1',
    captured_revision: '1',
    closure_state: 'legacy',
    current_target: null,
  };
  const group = {
    partition_no: 1,
    terminal: keyword,
    requested_original: keyword,
    owner_epoch: 1,
    published_epoch: '1',
    generation: id(2),
    closure_state: 'open',
    redirected: false,
  };
  const direct = {
    subjects: [{ id: keyword, visibility: 'visible', security_revision: '1' }],
    group: { generation: group.generation, version: '1', closure_incarnation: id(3), observed_count: '1' },
  };
  const state = { stamp: 1, changes: [] as [string, number, string][], incoming: false };
  const pool = {
    async connect() {
      return {
        release() {},
        getTransactionStatus: () => 'I',
        async query({ text, values }: { text: string; values?: string[] }) {
          const reply = (row: unknown) => ({ command: 'SELECT', rows: [row] });
          if (text.includes('collection_change_barrier()')) return reply({ lineage, stamp: String(state.stamp) });
          const after = Number(values![1]);
          const changes = state.changes.filter(([stamp]) => Number(stamp) > after).slice(0, 101);
          if (!values!.includes(keyword)) return reply({ lineage, reset: false, changes });
          const point = { sources: [mapping], owners: [owner], groups: [group], direct_scope: direct };
          return reply({ lineage, reset: false, changes, keyword_scope: state.incoming ? null : point });
        },
      };
    },
  } as unknown as Pool;
  const receipt = { reservationId: 'visit', used: zeroScopeWork() };
  const source: VisitorCollectionSource = {
    digest: 'members',
    work: receipt,
    affected: async (ids) => ({ affected: ids.includes(excluded), work: receipt }),
    advance: async () => {
      throw Error('No candidate read during coverage');
    },
    prove: async () => receipt,
    close: async () => receipt,
  };
  return {
    owner,
    group,
    direct,
    state,
    edit(subject: string) {
      state.changes.push([String(++state.stamp), routeOf(subject)!, subject]);
    },
    open(previous: string | null = null) {
      state.stamp++;
      const work = new ScopeWork(scopeAllowance(100, 'visit'));
      return openCollectionCoverage({
        pool,
        source,
        work,
        previous,
        access,
        actor: { kind: 'anonymous' },
        deadline: Date.now() + 5000,
        prepared: { properties: new Set(), statements: true, foreign: true, keyword },
      }).then((cut) => ({ ...cut, work }));
    },
  };
}

test('an unrelated suffix can advance the keyword order while an off-page negative and the tag still invalidate', async () => {
  const v = visit();
  const first = await v.open();
  const prior = await first.close();
  expect(first.work.receipt().used).toMatchObject({ statements: 3, identityMetadataRows: 28 });
  v.owner.position = '500';
  for (let i = 0; i < 101; i++) v.edit(id(100 + i));
  const more = await v.open(prior).catch((error: unknown) => error);
  if (!(more instanceof CollectionCoverageProgress)) throw Error('Expected a verified prefix');
  expect(more.watermark).toBe(prior.split('.')[0] + '.102');
  const resumed = await v.open(more.watermark);
  const ready = await resumed.close();
  const check = await v.open(ready);
  v.edit(excluded);
  await expect(check.close()).rejects.toMatchObject(restart);
  v.state.changes = [];
  v.edit(keyword);
  await expect(v.open(ready)).rejects.toMatchObject(restart);
});

test('a singleton proof cannot survive an incoming alias, outgoing redirect or changed group', async () => {
  const v = visit();
  const cut = await v.open();
  const prior = await cut.close();
  const open = await v.open(prior);
  v.state.incoming = true;
  v.edit(id(200));
  await expect(open.close()).rejects.toMatchObject(restart);
  // A new visit without the proof can still use the ordinary quiet cut.
  const quiet = await (await v.open()).close();
  v.state.incoming = false;
  v.edit(id(201));
  await expect(v.open(quiet)).rejects.toMatchObject(restart);
  v.group.redirected = true;
  await expect(v.open(prior)).rejects.toMatchObject(restart);
  v.group.redirected = false;
  v.direct.group.version = '2';
  await expect(v.open(prior)).rejects.toMatchObject(restart);
});
