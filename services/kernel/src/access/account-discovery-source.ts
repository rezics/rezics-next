import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Pool, PoolClient } from 'pg';
import type { AccountKind } from './account-data.ts';
import { classifyUnavailability, CommandUnavailableError, requireAccessDeadline } from './unavailable.ts';
import { accountDiscoverySemantic, tryAccessApplication } from './adapters/bind.ts';
import type { AvatarSummary } from './contract/index.ts';
import { readPartitions, type WriteState } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { withReadTransaction } from './read-snapshot.ts';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import {
  readAccountDiscoveryReductionBinding,
  type AccountDiscoveryReductionHead,
} from './account-discovery-reduction.ts';
import type { SubjectSummary, SummaryReaderDependencies } from '../semantic/summaries.ts';
import {
  ACCOUNT_CONTEXT_LIMITS,
  type AccountContext,
  type AccountDiscoverySource,
  type AccountDiscoverySummary,
} from './contract/discovery.ts';
import { accountBiography } from './account-context.ts';
import { readAccountContextBindings } from './account-context-native.ts';

type AccountRow = {
  route: number;
  id: string;
  accountKind: AccountKind;
  handle: string | null;
  displayName: string | null;
  revision: string;
  automated: boolean;
  operatorId: string | null;
  avatar: string | null;
  agent: string | null;
  agentReceipt: string | null;
  biography?: string | null;
};
type ClaimRow = { route: number; handle: string; id: string; revision: string };
const columns = `route, account_id::text AS id, kind AS "accountKind", handle,
  display_name AS "displayName", discovery_revision::text AS revision,
  (main_automated OR (main_source_position IS NULL AND operator_account_id IS NOT NULL)) AS automated,
  CASE WHEN main_source_position IS NULL THEN operator_account_id::text END AS "operatorId", avatar::text,
  CASE WHEN agent_verified AND NOT main_automated AND (main_source_position IS NOT NULL OR operator_account_id IS NULL)
       THEN agent_subject_id::text END AS agent,
  CASE WHEN agent_verified AND NOT main_automated AND (main_source_position IS NOT NULL OR operator_account_id IS NULL)
       THEN agent_verification_receipt_id::text END AS "agentReceipt"`;

function partitionKey(partition: number): void {
  if (!Number.isInteger(partition) || partition < 0 || partition > 4095)
    throw new RangeError('Account discovery partition must be an integer from 0 to 4095');
}
function keys(ids: readonly string[], partition?: number) {
  if (ids.length > 100) throw new RangeError('Account discovery accepts at most 100 ids');
  const result = [...new Set(ids)].map((id) => {
    const route = routeOf(id);
    if (route === null || (partition !== undefined && partitionOf(route) !== partition))
      throw new TypeError('Account discovery requires full routable keys in the requested partition');
    return { route, id };
  });
  if (result.length > 100) throw new RangeError('Account discovery accepts at most 100 distinct ids');
  return result;
}
function claimRoute(handle: string): number {
  return createHash('sha256').update(handle, 'utf8').digest().readUInt16BE(0);
}
function requireOwner(home: number, state: WriteState | null, movedTo: string | null) {
  if (state === null) throw new CommandUnavailableError('contention', home);
  if (state !== 'active') throw new CommandUnavailableError(state === 'moved' ? 'moved' : 'fenced', home, movedTo);
}
async function requireHomes(client: Pick<PoolClient, 'query'>, routes: readonly number[]) {
  const homes = [...new Set(routes.map(partitionOf))];
  const owners = new Map((await readPartitions(client, homes)).map((owner) => [owner.partitionNo, owner]));
  for (const home of homes) {
    const owner = owners.get(home);
    requireOwner(home, owner?.writeState ?? null, owner?.movedTo ?? null);
  }
}
async function accounts(client: Pick<PoolClient, 'query'>, requested: ReturnType<typeof keys>, context = false) {
  if (!requested.length) return [];
  await requireHomes(
    client,
    requested.map(({ route }) => route),
  );
  return (
    await client.query<AccountRow>(
      `SELECT ${columns}${context ? ', left(biography, 1025) AS biography' : ''} FROM access.account
     WHERE (route, account_id) IN (SELECT * FROM unnest($1::integer[], $2::uuid[]))
       AND state = 'active' AND NOT authn_fenced`,
      [requested.map(({ route }) => route), requested.map(({ id }) => id)],
    )
  ).rows;
}
async function claims(client: Pick<PoolClient, 'query'>, rows: readonly AccountRow[]) {
  const handles = [...new Set(rows.flatMap(({ handle }) => (handle === null ? [] : [handle])))];
  if (!handles.length) return new Map<string, ClaimRow>();
  // An unavailable exact-claim home cannot turn a named Account into an
  // apparently handleless identity. Account and claim reads share this DB snapshot.
  await requireHomes(client, handles.map(claimRoute));
  const found = await client.query<ClaimRow>(
    `SELECT route, normalized_handle AS handle, account_id::text AS id,
       discovery_revision::text AS revision FROM access.handle_claim
     WHERE (route, normalized_handle) IN (SELECT * FROM unnest($1::integer[], $2::text[]))
       AND state = 'active'`,
    [handles.map(claimRoute), handles],
  );
  return new Map(found.rows.map((row) => [row.handle, row]));
}
// The installed target and claim owners share this read snapshot. Retain a
// witness for each requested home, including homes with no eligible Account.
function pageOwners(source: 'requested' | 'handles') {
  return `SELECT h.home,p.position::text AS position,p.write_state,p.moved_to
    FROM (SELECT DISTINCT route / 16 AS home FROM ${source}) h
    LEFT JOIN LATERAL (
      SELECT position,write_state,moved_to FROM core.partition WHERE partition_no=h.home LIMIT 1
    ) p ON true`;
}
function pageStatement(context: boolean) {
  return `/* access.account-discovery-page */
  WITH requested AS MATERIALIZED (
    SELECT * FROM unnest($1::integer[],$2::uuid[]) WITH ORDINALITY AS k(route,id,slot)
  ), owners AS MATERIALIZED (
    ${pageOwners('requested')}
  ), live AS MATERIALIZED (
    SELECT k.id::text AS requested,k.slot,h.position,h.write_state,h.moved_to,a.handle,
           CASE WHEN a.id IS NOT NULL THEN row_to_json(a) END AS account
    FROM requested k JOIN owners h ON h.home=k.route/16
    LEFT JOIN LATERAL (
      SELECT ${columns}${context ? ', left(biography, 1025) AS biography' : ''} FROM access.account
      WHERE (route,account_id)=(k.route,k.id) AND state='active' AND NOT authn_fenced
        AND h.write_state='active' LIMIT 1
    ) a ON true
  ), handles AS MATERIALIZED (
    SELECT handle,get_byte(sha256(convert_to(handle,'UTF8')),0)*256+
           get_byte(sha256(convert_to(handle,'UTF8')),1) AS route
    FROM (SELECT DISTINCT handle FROM live WHERE handle IS NOT NULL) d
  ), claim_owners AS MATERIALIZED (
    ${pageOwners('handles')}
  ), claimed AS MATERIALIZED (
    SELECT k.handle,k.route,h.write_state,h.moved_to,
           CASE WHEN c.id IS NOT NULL THEN row_to_json(c) END AS claim
    FROM handles k JOIN claim_owners h ON h.home=k.route/16
    LEFT JOIN LATERAL (
      SELECT route,normalized_handle AS handle,account_id::text AS id,discovery_revision::text AS revision
      FROM access.handle_claim WHERE (route,normalized_handle)=(k.route,k.handle)
        AND state='active' AND h.write_state='active' LIMIT 1
    ) c ON true
  )
  SELECT l.requested,l.position,l.write_state,l.moved_to,l.account,
         c.route AS claim_route,c.write_state AS claim_state,c.moved_to AS claim_moved_to,c.claim
  FROM live l LEFT JOIN claimed c USING(handle) ORDER BY l.slot`;
}
const sourcePage = { name: 'access_discovery_source_page_v1', text: pageStatement(false) };
const contextPage = { name: 'access_discovery_context_page_v1', text: pageStatement(true) };

async function accountPage(
  client: Pick<PoolClient, 'query'>,
  requested: ReturnType<typeof keys>,
  context = false,
) {
  if (!requested.length || requested.length > 100) throw new RangeError('Invalid Account discovery page size');
  const page = await client.query<{
    requested: string;
    position: string | null;
    write_state: WriteState | null;
    moved_to: string | null;
    account: AccountRow | null;
    claim_route: number | null;
    claim_state: WriteState | null;
    claim_moved_to: string | null;
    claim: ClaimRow | null;
  }>({
    ...(context ? contextPage : sourcePage),
    values: [requested.map(({ route }) => route), requested.map(({ id }) => id)],
  });
  const positions = new Map<number, bigint>();
  const rows: AccountRow[] = [];
  const found = new Map<string, ClaimRow>();
  if (page.rows.length !== requested.length)
    throw new CommandUnavailableError('contention', partitionOf(requested[0]!.route));
  // Resolve all source owners before any claim refusal, including missing keys.
  for (const [index, key] of requested.entries()) {
    const item = page.rows[index]!;
    const home = partitionOf(key.route);
    requireOwner(home, item.write_state, item.moved_to);
    if (item.requested !== key.id || item.position === null) throw new CommandUnavailableError('contention', home);
    positions.set(home, BigInt(item.position));
    if (item.account) {
      if (item.account.id !== key.id || item.account.route !== key.route)
        throw new CommandUnavailableError('contention', home);
      rows.push(item.account);
    }
  }
  for (const item of page.rows) {
    const handle = item.account?.handle;
    if (handle === null || handle === undefined) continue;
    const route = claimRoute(handle);
    const home = partitionOf(route);
    requireOwner(home, item.claim_state, item.claim_moved_to);
    if (item.claim_route !== route || (item.claim && (item.claim.handle !== handle || item.claim.route !== route)))
      throw new CommandUnavailableError('contention', home);
    // Keep the active claim revision even if another Account owns this spelling.
    if (item.claim) found.set(handle, item.claim);
  }
  return { positions, rows, found };
}

function exactHandle(row: AccountRow, found: ReadonlyMap<string, ClaimRow>) {
  return row.handle !== null && found.get(row.handle)?.id === row.id ? row.handle : null;
}
async function position(client: Pick<PoolClient, 'query'>, partition: number) {
  const result = await client.query<{ position: string }>(
    'SELECT position::text FROM core.partition WHERE partition_no = $1',
    [partition],
  );
  if (!result.rows[0]) throw new Error('Account discovery partition is unavailable');
  return BigInt(result.rows[0].position);
}
function indexed(row: AccountRow, found: Awaited<ReturnType<typeof claims>>) {
  return {
    id: row.id,
    accountKind: row.accountKind,
    handle: exactHandle(row, found),
    displayName: row.displayName,
    revision: BigInt(row.revision),
  };
}

/** Native source only; neither routing text keys nor caller policy belong in this factory. */
export function accountDiscoverySource(pool: Pool): AccountDiscoverySource {
  async function countPartitions(
    partitions: readonly number[],
    { includeRawAbsence = false }: { includeRawAbsence?: boolean } = {},
  ) {
    if (partitions.length > 100) throw new RangeError('Account discovery counts at most 100 partitions');
    for (const partition of partitions) partitionKey(partition);
    return withReadTransaction(pool, async (client) => {
      const { rows } = await client.query<{
        partition: number;
        position: string;
        population: string | null;
        rawEmpty: boolean | null;
      }>(
        `SELECT p.partition_no AS partition,p.position::text,a.population::text,
           CASE WHEN $2::boolean THEN p.write_state='active' AND NOT EXISTS (
             SELECT 1 FROM access.account raw
             WHERE raw.route>=p.partition_no*16 AND raw.route<(p.partition_no+1)*16
           ) END AS "rawEmpty"
         FROM core.partition p LEFT JOIN access.account_discovery_population a USING (partition_no)
         WHERE p.partition_no=ANY($1::integer[])`,
        [partitions, includeRawAbsence],
      );
      const byPartition = new Map(rows.map((row) => [row.partition, row]));
      return new Map(
        partitions.map((partition) => {
          const row = byPartition.get(partition);
          if (!row) throw new Error('Account discovery partition is unavailable');
          if (row.population === null) throw new Error('Account discovery census is not installed');
          const count = Number(row.population);
          if (!Number.isSafeInteger(count)) throw new RangeError('Account discovery census exceeds safe integer range');
          return [
            partition,
            {
              position: BigInt(row.position),
              count,
              ...(includeRawAbsence && { rawEmpty: row.rawEmpty === true }),
            },
          ] as const;
        }),
      );
    });
  }
  return {
    async readHomes(homes) {
      if (!homes.length || homes.length > 16 || new Set(homes.map(({ partition }) => partition)).size !== homes.length)
        throw new RangeError('Account discovery requires at most sixteen distinct native homes');
      const groups = homes.map(({ partition, ids }) => {
        partitionKey(partition);
        if (!ids.length) throw new RangeError('Account discovery home requires an exact key');
        return { partition, requested: keys(ids, partition) };
      });
      const requested = groups.flatMap(({ requested }) => requested);
      if (requested.length > 100) throw new RangeError('Account discovery requires at most one hundred native keys');
      return withReadTransaction(pool, async (client) => {
        const { positions, rows, found } = await accountPage(client, requested);
        const byId = new Map(rows.map((row) => [row.id, indexed(row, found)]));
        return groups.map(({ partition, requested }) => {
          const position = positions.get(partition);
          if (position === undefined) throw new CommandUnavailableError('contention', partition);
          return {
            partition,
            position,
            accounts: requested.flatMap(({ id }) => (byId.has(id) ? [byId.get(id)!] : [])),
          };
        });
      });
    },
    async read(partition: number, ids: readonly string[]) {
      partitionKey(partition);
      const requested = keys(ids, partition);
      return withReadTransaction(pool, async (client) => {
        const at = await position(client, partition);
        const rows = await accounts(client, requested);
        const found = await claims(client, rows);
        const byId = new Map(rows.map((row) => [row.id, row]));
        return {
          partition,
          position: at,
          accounts: requested.flatMap(({ id }) => {
            const row = byId.get(id);
            return row ? [indexed(row, found)] : [];
          }),
        };
      });
    },
    countPartitions,
    async count(partition: number) {
      return { partition, ...(await countPartitions([partition])).get(partition)! };
    },
    async readEmptyFirstPages(partitions) {
      if (partitions.length > 100) throw new RangeError('Account discovery reads at most 100 partitions');
      for (const partition of partitions) partitionKey(partition);
      return withReadTransaction(pool, async (client) => {
        const { rows } = await client.query<{ partition: number; position: string }>(
          `SELECT p.partition_no AS partition,p.position::text FROM core.partition p
           WHERE p.partition_no=ANY($1::integer[]) AND p.write_state='active'
             AND NOT EXISTS (
               SELECT 1 FROM access.account a WHERE a.route>=p.partition_no*16 AND a.route<(p.partition_no+1)*16
                 AND a.state='active' AND NOT a.authn_fenced
             )`,
          [partitions],
        );
        return new Map(rows.map(({ partition, position }) => [partition, BigInt(position)]));
      });
    },
    async page(partition: number, after: { route: number; id: string } | null, limit: number) {
      partitionKey(partition);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100)
        throw new RangeError('Account discovery page limit must be an integer from 1 to 100');
      if (after !== null && keys([after.id], partition)[0]!.route !== after.route)
        throw new TypeError('Account discovery frontier must carry its full native route');
      return withReadTransaction(pool, async (client) => {
        const at = await position(client, partition);
        const rows = (
          await client.query<AccountRow>(
            `SELECT ${columns} FROM access.account
           WHERE route >= $1 AND route < $2 AND state = 'active' AND NOT authn_fenced
             AND (route, account_id) > ($3::integer, $4::uuid)
           ORDER BY route, account_id LIMIT $5`,
            [
              partition * 16,
              (partition + 1) * 16,
              after?.route ?? -1,
              after?.id ?? '00000000-0000-0000-0000-000000000000',
              limit + 1,
            ],
          )
        ).rows;
        const selected = rows.slice(0, limit);
        const found = await claims(client, selected);
        const last = selected.at(-1);
        return {
          partition,
          position: at,
          accounts: selected.map((row) => indexed(row, found)),
          next: rows.length > limit && last ? { route: last.route, id: last.id } : null,
        };
      });
    },
  };
}

/** Current writer witness only. Immutable query admission must retain the complete
 * native reduction binding in its registered Source, including ownership epochs.
 */
export async function readAccountDiscoveryWitness(pool: Pool, partitions: readonly number[]) {
  if (partitions.length === 0) return new Map<number, Omit<AccountDiscoveryReductionHead, 'partition'>>();
  const binding = await readAccountDiscoveryReductionBinding(pool, partitions, {
    deadline: deadlineFor(DEFAULT_REQUEST_DEADLINE_MS),
  });
  return new Map(binding.heads.map(({ partition, ...head }) => [partition, head]));
}

/** Source bindings for the index writer. An unconsumed exact claim is never
 * certified for publication: redrive its native intent, then resnapshot.
 */
export async function readAccountDiscoveryBindings(
  pool: Pool,
  partition: number,
  ids: readonly string[],
  snapshotClient?: PoolClient,
) {
  partitionKey(partition);
  const requested = keys(ids, partition);
  // Canonical targets collect presentation flags in this same native snapshot.
  const read = async (client: PoolClient) => {
    const rows = await accounts(client, requested);
    const found = await claims(client, rows);
    return readAccountBindings(client, rows, found);
  };
  return snapshotClient ? read(snapshotClient) : withReadTransaction(pool, read);
}

async function readAccountBindings(
  client: PoolClient,
  rows: readonly AccountRow[],
  found: ReadonlyMap<string, ClaimRow>,
) {
  const dependencies = rows.flatMap((row) => {
    const claim = row.handle === null ? undefined : found.get(row.handle);
    return claim?.id === row.id ? [{ route: row.route, id: row.id, partition: partitionOf(claim.route) }] : [];
  });
  const cursors = dependencies.length
    ? (
        await client.query<{ id: string; partition: number; revision: string }>(
          `SELECT account_id::text AS id, claim_partition AS partition, revision::text
     FROM access.account_discovery_claim_cursor
     WHERE (route, account_id, claim_partition) IN (SELECT * FROM unnest($1::integer[], $2::uuid[], $3::integer[]))`,
          [
            dependencies.map(({ route }) => route),
            dependencies.map(({ id }) => id),
            dependencies.map(({ partition }) => partition),
          ],
        )
      ).rows
    : [];
  return new Map(
    rows.map((row) => {
      const claim = row.handle === null ? undefined : found.get(row.handle);
      const exact = claim?.id === row.id ? claim : undefined;
      const consumed = exact
        ? cursors.find((cursor) => cursor.id === row.id && cursor.partition === partitionOf(exact.route))
        : undefined;
      return [
        row.id,
        {
          revision: BigInt(row.revision),
          handle: exactHandle(row, found),
          // Native reciprocal-link facts only, not publication or Subject eligibility.
          agent: row.agent && row.agentReceipt ? { subjectId: row.agent, receiptId: row.agentReceipt } : null,
          claim: exact ? { route: exact.route, revision: BigInt(exact.revision) } : null,
          consumedClaimRevision: BigInt(consumed?.revision ?? '0'),
        },
      ];
    }),
  );
}

/** Original Account repair input. The core snapshot position is a writer floor;
 * revision and claimRevision remain independent native Account domains. None of
 * these fields is a Semantic privacy-log position or a population ACK.
 */
export type AccountDiscoveryRepairObservation = Readonly<{
  id: string;
  head: AccountDiscoveryReductionHead;
  claimHead: AccountDiscoveryReductionHead | null;
  position: bigint;
  account: Awaited<ReturnType<AccountDiscoverySource['read']>>['accounts'][number] | null;
  binding: Awaited<ReturnType<typeof readAccountDiscoveryBindings>> extends Map<string, infer B> ? B | null : never;
}>;

/** A retained keyed receipt can survive changes elsewhere in its Account or claim home. */
export function retainedAccountDiscoveryRepairCurrent(
  original: AccountDiscoveryRepairObservation,
  current: AccountDiscoveryRepairObservation,
): boolean {
  const covers = (before: AccountDiscoveryReductionHead, after: AccountDiscoveryReductionHead) =>
    after.partition === before.partition &&
    after.epoch === before.epoch &&
    after.revision >= before.revision &&
    after.claimRevision >= before.claimRevision;
  return (
    current.id === original.id &&
    current.position >= original.position &&
    covers(original.head, current.head) &&
    (original.claimHead === null
      ? current.claimHead === null
      : current.claimHead !== null && covers(original.claimHead, current.claimHead)) &&
    isDeepStrictEqual(current.account, original.account) &&
    isDeepStrictEqual(current.binding, original.binding)
  );
}

/** Compare two native Account/claim snapshots under the same caller deadline. */
export async function readAccountDiscoveryRepairObservations(
  pool: Pool,
  ids: readonly string[],
  context: Readonly<{ deadline: number }>,
): Promise<ReadonlyMap<string, AccountDiscoveryRepairObservation>> {
  const requested = keys(ids);
  if (requested.length === 0 || requested.length > 50)
    throw new RangeError('Account repair requires 1 to 50 native keys');
  requireAccessDeadline(context.deadline);
  const observe = () =>
    withReadTransaction(
      pool,
      async (client) => {
        const rows = await accounts(client, requested);
        const found = await claims(client, rows);
        const bindings = await readAccountBindings(client, rows, found);
        const byId = new Map(rows.map((row) => [row.id, row]));
        const partitions = [
          ...new Set([
            ...requested.map(({ route }) => partitionOf(route)),
            ...rows.flatMap(({ handle }) => (handle === null ? [] : [partitionOf(claimRoute(handle))])),
          ]),
        ];
        const native = await readAccountDiscoveryReductionBinding(pool, partitions, context);
        const heads = new Map(native.heads.map((head) => [head.partition, head]));
        const positions = new Map(
          (await readPartitions(client, partitions)).map(({ partitionNo, position }) => [partitionNo, position]),
        );
        const result = new Map<string, AccountDiscoveryRepairObservation>();
        for (const { id, route } of requested) {
          const partition = partitionOf(route);
          const row = byId.get(id);
          const account = row ? indexed(row, found) : null;
          const binding = bindings.get(id) ?? null;
          const head = heads.get(partition);
          const position = positions.get(partition);
          const claimHead = binding?.claim ? heads.get(partitionOf(binding.claim.route)) : null;
          if (
            !head ||
            position === undefined ||
            claimHead === undefined ||
            (account === null
              ? binding !== null
              : binding === null ||
                binding.revision !== account.revision ||
                binding.handle !== account.handle ||
                (binding.claim !== null && binding.consumedClaimRevision < binding.claim.revision))
          )
            throw new CommandUnavailableError('contention', partition);
          result.set(id, Object.freeze({ id, head, claimHead, position, account, binding }));
        }
        return { result, heads };
      },
      context.deadline,
    );
  return withRequestDeadline(context.deadline, async () => {
    const before = await observe();
    const after = await observe();
    const sameHeads = isDeepStrictEqual(before.heads, after.heads);
    for (const [id, original] of before.result) {
      if (!sameHeads || !isDeepStrictEqual({ ...after.result.get(id), position: original.position }, original))
        throw new CommandUnavailableError('contention', original.head.partition);
    }
    requireAccessDeadline(context.deadline);
    return before.result;
  });
}

/** Keep the same native proof for ordinary single-key repair. */
export async function readAccountDiscoveryRepairObservation(
  pool: Pool,
  id: string,
  context: Readonly<{ deadline: number }>,
): Promise<AccountDiscoveryRepairObservation> {
  return (await readAccountDiscoveryRepairObservations(pool, [id], context)).get(id)!;
}

function summary(
  row: AccountRow,
  handle: string | null,
  avatar: AvatarSummary | null,
  verifiedAgent: { id: string; label: string; type: string } | null,
): AccountDiscoverySummary {
  return {
    id: row.id,
    accountKind: row.accountKind,
    handle,
    displayName: row.displayName,
    automated: row.automated,
    operatorId: row.operatorId,
    avatar,
    verifiedAgent,
  };
}

/** An unavailable optional owner cannot hide the otherwise eligible Account.
 * Preserve unexpected failures and the caller's overall deadline; native Account
 * revalidation below still has to succeed before any summary can be disclosed.
 */
async function optionalSummaries<T>(deadline: number, read: () => Promise<Map<string, T | null>>) {
  try {
    return await read();
  } catch (error) {
    requireAccessDeadline(deadline);
    if (classifyUnavailability(error) === undefined) throw error;
    return new Map<string, T | null>();
  }
}

/** Current owner hydration; linked Subject disclosure is exclusively Semantic's. */
export async function readAccountDiscoverySummaries(
  deps: SummaryReaderDependencies,
  ids: readonly string[],
  options: {
    languages?: readonly string[];
    context?: boolean | 'verified-agent';
    /** The native Search caller owns a pool covering every source and control home. */
    coLocatedHomes?: true;
  } = {},
) {
  const requested = keys(ids);
  if (!(deps.routeKey instanceof Uint8Array) || deps.routeKey.byteLength < 32)
    throw new TypeError('Account summaries require the server route key');
  requireAccessDeadline(deps.deadline);
  const result = new Map<string, ReturnType<typeof summary> | null>(requested.map(({ id }) => [id, null]));
  if (!requested.length) return result;
  const fullContext = options.context === true;
  // Only full context needs biography. All three projections can share the same owner checks.
  const usePage = options.coLocatedHomes === true && !deps.work;
  const observe = <T>(project: (rows: AccountRow[], found: Map<string, ClaimRow>) => T) =>
    withReadTransaction(
      deps.pool,
      async (client) => {
        requireAccessDeadline(deps.deadline);
        if (usePage) {
          const { rows, found } = await accountPage(client, requested, fullContext);
          return project(rows, found);
        }
        const rows = await accounts(client, requested, fullContext);
        return project(rows, await claims(client, rows));
      },
      usePage ? Math.min(deps.deadline, deadlineFor(DEFAULT_REQUEST_DEADLINE_MS)) : undefined,
    );
  const initial = await observe((rows, found) =>
    rows.map((row) => ({
      row,
      handle: exactHandle(row, found),
      claimRevision: row.handle === null ? null : (found.get(row.handle)?.revision ?? null),
    })),
  );
  // No Account transaction/custody remains open during foreign owner reads.
  const mediaIds = [...new Set(initial.flatMap(({ row }) => (row.avatar ? [row.avatar] : [])))];
  // Home needs the same reciprocal proof for a displayed verified agent.
  // Ordinary Accounts need no biography or follow-target lookup for this card.
  const bindingInputs = options.context
    ? initial.flatMap(({ row, handle }) => (fullContext || row.agent ? [{ ...row, handle }] : []))
    : [];
  const readBindings = () =>
    bindingInputs.length
      ? optionalSummaries(deps.deadline, () =>
          readAccountContextBindings(
            { pool: deps.pool, deadline: deps.deadline, ...(options.coLocatedHomes && { coLocatedHomes: true as const }) },
            bindingInputs,
          ),
        )
      : Promise.resolve(new Map<string, { id: string; source: string }>());
  const contextBindings = await readBindings();
  const subjectIds = [
    ...new Set(
      initial.flatMap(({ row }) => {
        const target = contextBindings.get(row.id);
        return [...(row.agent ? [row.agent] : []), ...(target ? [target.id] : [])];
      }),
    ),
  ];
  const avatars = mediaIds.length
    ? await optionalSummaries(deps.deadline, () =>
        withReadTransaction(deps.pool, async (client) => {
          const application = tryAccessApplication();
          if (!application) throw new TypeError('Access application is not bound');
          return new Map(await application.readAvatarSummaries(client, mediaIds));
        }),
      )
    : new Map<string, AvatarSummary | null>();
  requireAccessDeadline(deps.deadline);
  const subjects = subjectIds.length
    ? await optionalSummaries(deps.deadline, () =>
        accountDiscoverySemantic().readSubjectSummaries(
          options.context ? { ...deps, actor: { kind: 'anonymous' } } : deps,
          subjectIds,
          options,
        ),
      )
    : new Map<string, SubjectSummary | null>();
  requireAccessDeadline(deps.deadline);
  const finalBindings = await readBindings();
  // Whole candidates, not just their handle, are withheld on a fence, rename or
  // profile revision during hydration. A bad claim alone leaves a handleless hit.
  await observe((rows, found) => {
    const current = new Map(rows.map((row) => [row.id, row]));
    for (const before of initial) {
      const row = current.get(before.row.id);
      if (
        !row ||
        row.revision !== before.row.revision ||
        exactHandle(row, found) !== before.handle ||
        (row.handle === null ? null : (found.get(row.handle)?.revision ?? null)) !== before.claimRevision
      )
        continue;
      const subject =
        row.agent &&
        (!options.context ||
          (contextBindings.get(row.id)?.id === row.agent &&
            isDeepStrictEqual(contextBindings.get(row.id), finalBindings.get(row.id))))
          ? subjects.get(row.agent)
          : null;
      const value = summary(
        row,
        before.handle,
        row.avatar ? (avatars.get(row.avatar) ?? null) : null,
        subject?.label ? { id: subject.id, label: subject.label.value, type: subject.type } : null,
      );
      if (fullContext) {
        const binding = contextBindings.get(row.id);
        const target =
          binding && isDeepStrictEqual(binding, finalBindings.get(row.id)) ? subjects.get(binding.id) : null;
        const context: AccountContext = {
          biography: before.handle === null ? { state: 'withheld' } : accountBiography(row.biography),
          followTarget:
            target?.label && target.label.value.length <= 160 && target.type.length <= 256 && binding
              ? {
                  state: 'available',
                  id: target.id,
                  label: target.label.value,
                  type: target.type,
                  source: binding.source,
                }
              : { state: 'unavailable' },
        };
        // Optional oversized native labels cannot disqualify the Account itself.
        value.context =
          Buffer.byteLength(JSON.stringify(context)) <= ACCOUNT_CONTEXT_LIMITS.contextBytes
            ? context
            : { biography: context.biography, followTarget: { state: 'unavailable' } };
      }
      result.set(row.id, value);
    }
    requireAccessDeadline(deps.deadline);
  });
  return result;
}
