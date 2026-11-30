import { expect, test } from 'bun:test';
import type pg from 'pg';
import { encodeReceiptKey } from '../../src/command/receipt-key.ts';
import { anchorRoute, derivedId, newId, partitionOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { SUBJECT_CREATE_KIND } from '../../src/semantic/contract/subject-values.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { readSubjectPublicationRoster, type PlannedSubjectPublication } from './support/subject-publication-roster.ts';

const accountId = '00000000-0000-8000-8000-000000000002';
const routeKey = new Uint8Array(32).fill(83);
const routeForKey = (key: string) => anchorRoute(routeKey, `${accountId}\n${SUBJECT_CREATE_KIND}\n${key}`);
const authority = {
  accountId,
  receiptKeys: testReceiptKeys(),
  homeForKey: (key: string) => partitionOf(routeForKey(key)),
};
const release = 'fixture-installed-release';
const plan = [
  { key: 'first-planned-book', title: 'First planned Book' },
  { key: 'second-planned-book', title: 'Second planned Book' },
] as const;

function born(planned: PlannedSubjectPublication) {
  const route = routeForKey(planned.key);
  const id = newId(route);
  return {
    ...planned,
    receipt: {
      accountId: authority.accountId,
      home: partitionOf(route),
      epoch: 2,
      position: '17',
      state: 'present',
      item: {
        id,
        type: 'schema:Book',
        revision: 1,
        release,
        context: GLOBAL_CONTEXT,
        labels: { en: planned.title },
      },
      event: { state: 'present', subject: id, data: { id } },
    },
  };
}

function read(rows: unknown[], roster: readonly PlannedSubjectPublication[] = plan) {
  const queries: { sql: string; args: unknown[] }[] = [];
  const pool = {
    async query(sql: string, args: unknown[]) {
      queries.push({ sql, args });
      return { rows };
    },
  } as unknown as pg.Pool;
  return { result: readSubjectPublicationRoster(pool, roster, release, authority), queries };
}

test('planned roster joins the exact account, home and encoded key and keeps uncommitted members in order', async () => {
  const first = born(plan[0]);
  const second = { ...plan[1], receipt: null };
  const { result, queries } = read([first, second]);
  await expect(result).resolves.toEqual([
    {
      ...plan[0],
      birth: {
        id: first.receipt.item.id,
        home: first.receipt.home,
        epoch: first.receipt.epoch,
        position: first.receipt.position,
      },
    },
    { ...plan[1], birth: null },
  ]);
  expect(queries).toHaveLength(1);
  const { sql, args } = queries[0]!;
  const issuer = { kind: 'account', id: authority.accountId } as const;
  expect(args).toEqual([
    plan.map(({ key }) => key),
    plan.map(({ title }) => title),
    plan.map(({ key }) => authority.homeForKey(key)),
    plan.map(({ key }) => encodeReceiptKey(authority.receiptKeys, SUBJECT_CREATE_KIND, issuer, key)),
    authority.accountId,
    SUBJECT_CREATE_KIND,
  ]);
  expect(sql).toContain("(wanted.home,'account',$5::uuid,$6::text,wanted.storage_key)");
  expect(sql).toContain('(r.partition_no,r.epoch,r.position,0)');
  expect(sql).toContain("b.type='com.rezics.subject.created.v1' AND b.subject=r.response->>'id'");
  expect(sql).toContain('ORDER BY wanted.ordinal');
});

test('a present receipt fails closed without the planned Book and its co-durable birth', async () => {
  const first = born(plan[0]);
  const second = { ...plan[1], receipt: null };
  const { receipt } = first;
  const { item, event } = receipt;
  const otherId = newId((routeForKey(first.key) + 16) % 65_536);
  const derived = derivedId(GLOBAL_CONTEXT, first.key, routeForKey(first.key));
  const invalid = [
    { ...receipt, accountId: derivedId(GLOBAL_CONTEXT, 'foreign account', 0) },
    { ...receipt, state: 'minimized', item: null },
    { ...receipt, position: '0' },
    { ...receipt, epoch: 0 },
    { ...receipt, item: { ...item, type: 'schema:Person' } },
    { ...receipt, item: { ...item, revision: 2 } },
    { ...receipt, item: { ...item, release: 'retired-release' } },
    { ...receipt, item: { ...item, context: item.id } },
    { ...receipt, item: { ...item, labels: { en: 'Foreign title' } } },
    { ...receipt, item: { ...item, id: otherId }, event: { ...event, subject: otherId, data: { id: otherId } } },
    { ...receipt, item: { ...item, id: derived }, event: { ...event, subject: derived, data: { id: derived } } },
    { ...receipt, event: null },
    { ...receipt, event: { ...event, state: 'minimized' } },
    { ...receipt, event: { ...event, subject: otherId } },
    { ...receipt, event: { ...event, data: { id: otherId } } },
  ];
  for (const bad of invalid) await expect(read([{ ...first, receipt: bad }, second]).result).resolves.toBeUndefined();
});

test('incomplete, duplicated or out-of-order rows do not establish a roster', async () => {
  const first = born(plan[0]);
  const second = { ...plan[1], receipt: null };
  for (const rows of [[first], [first, first], [second, first], [first, second, second]]) {
    await expect(read(rows).result).resolves.toBeUndefined();
  }
  const duplicate = read([], [plan[0], { ...plan[1], key: plan[0].key }]);
  await expect(duplicate.result).resolves.toBeUndefined();
  expect(duplicate.queries).toEqual([]);
});

test('two planned Books cannot occupy one confirmed position in the same home and epoch', async () => {
  const sharedHome = [
    { key: 'planned-book-55', title: 'One Book' },
    { key: 'planned-book-69', title: 'Other Book' },
  ] as const;
  const [one, two] = [born(sharedHome[0]), born(sharedHome[1])];
  expect(one.receipt.home).toBe(two.receipt.home);
  await expect(read([one, two], sharedHome).result).resolves.toBeUndefined();
});
