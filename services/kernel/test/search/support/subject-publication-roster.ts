import type pg from 'pg';
import { encodeReceiptKey } from '../../../src/command/receipt-key.ts';
import { PARTITIONS, partitionOf, routeOf } from '../../../src/route/contract.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/contract/global-context.ts';
import { SUBJECT_CREATE_KIND } from '../../../src/semantic/contract/subject-values.ts';
import type { KeyRing } from '../../../src/tokens/seal.ts';

export type PlannedSubjectPublication = Readonly<{ key: string; title: string }>;
export type SubjectPublicationRosterEntry = PlannedSubjectPublication & {
  birth: Readonly<{ id: string; home: number; epoch: number; position: string }> | null;
};

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Read fresh fixture creates by their exact native receipt identities in one PostgreSQL snapshot. */
export async function readSubjectPublicationRoster(
  pool: pg.Pool,
  plan: readonly PlannedSubjectPublication[],
  release: string,
  {
    accountId,
    receiptKeys,
    homeForKey,
  }: Readonly<{
    accountId: string;
    receiptKeys: KeyRing;
    homeForKey: (key: string) => number;
  }>,
): Promise<SubjectPublicationRosterEntry[] | undefined> {
  if (
    !plan.length ||
    typeof release !== 'string' ||
    !release ||
    plan.some(
      ({ key, title }) => typeof key !== 'string' || !key || key.length > 255 || typeof title !== 'string' || !title,
    ) ||
    new Set(plan.map(({ key }) => key)).size !== plan.length
  )
    return;
  const principal = { kind: 'account' as const, id: accountId.toLowerCase() };
  const wanted = plan.map(({ key, title }) => ({
    key,
    title,
    home: homeForKey(key),
    storageKey: encodeReceiptKey(receiptKeys, SUBJECT_CREATE_KIND, principal, key),
  }));
  if (wanted.some(({ home }) => !Number.isInteger(home) || home < 0 || home >= PARTITIONS)) return;
  const { rows } = await pool.query<{ key: string; title: string; receipt: unknown }>(
    `SELECT wanted.key,wanted.title,
            CASE WHEN r.principal_id IS NOT NULL THEN jsonb_build_object(
              'accountId',r.principal_id,'home',r.partition_no,'epoch',r.epoch,'position',r.position::text,
              'state',r.payload_state,'item',r.response,
              'event',CASE WHEN b.id IS NOT NULL THEN jsonb_build_object(
                'state',b.payload_state,'subject',b.subject,'data',b.data
              ) END
            ) END AS receipt
     FROM unnest($1::text[],$2::text[],$3::integer[],$4::text[]) WITH ORDINALITY
          AS wanted(key,title,home,storage_key,ordinal)
     LEFT JOIN core.receipt AS r ON
          (r.partition_no,r.principal_kind,r.principal_id,r.command_kind,r.idempotency_key)=
          (wanted.home,'account',$5::uuid,$6::text,wanted.storage_key)
     LEFT JOIN core.outbox AS b ON (b.partition_no,b.epoch,b.position,b.event_seq)=
          (r.partition_no,r.epoch,r.position,0)
          AND b.type='com.rezics.subject.created.v1' AND b.subject=r.response->>'id'
     ORDER BY wanted.ordinal`,
    [
      wanted.map(({ key }) => key),
      wanted.map(({ title }) => title),
      wanted.map(({ home }) => home),
      wanted.map(({ storageKey }) => storageKey),
      principal.id,
      SUBJECT_CREATE_KIND,
    ],
  );
  if (rows.length !== wanted.length) return;
  const roster: SubjectPublicationRosterEntry[] = [];
  const ids = new Set<string>();
  const positions = new Set<string>();
  for (const [index, { key, title, receipt }] of rows.entries()) {
    const planned = wanted[index]!;
    if (key !== planned.key || title !== planned.title) return;
    if (receipt === null) {
      roster.push({ key, title, birth: null });
      continue;
    }
    if (!record(receipt) || receipt.accountId !== principal.id || receipt.state !== 'present') return;
    const { home, epoch, position, item, event } = receipt;
    if (
      home !== planned.home ||
      typeof epoch !== 'number' ||
      !Number.isSafeInteger(epoch) ||
      epoch < 1 ||
      typeof position !== 'string' ||
      !/^[1-9]\d{0,18}$/.test(position) ||
      BigInt(position) > 9_223_372_036_854_775_807n ||
      !record(item) ||
      item.type !== 'schema:Book' ||
      item.revision !== 1 ||
      item.release !== release ||
      item.context !== GLOBAL_CONTEXT ||
      !record(item.labels) ||
      Object.keys(item.labels).length !== 1 ||
      item.labels.en !== title
    )
      return;
    const id = item.id;
    if (typeof id !== 'string' || id[14] !== '7' || ids.has(id)) return;
    const route = routeOf(id);
    if (route === null || partitionOf(route) !== planned.home) return;
    if (
      !record(event) ||
      event.state !== 'present' ||
      event.subject !== id ||
      !record(event.data) ||
      event.data.id !== id
    )
      return;
    const point = `${planned.home}/${epoch}/${position}`;
    if (positions.has(point)) return;
    ids.add(id);
    positions.add(point);
    roster.push({ key, title, birth: { id, home: planned.home, epoch, position } });
  }
  return roster;
}
