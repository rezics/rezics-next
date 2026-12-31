import { identityMappingProofKeys } from './account-erasure-stores.ts';
import { classifyUnavailability } from '../access/unavailable.ts';
import type { ContentImportedFieldGroup } from './contract/domain-ports.ts';
import { importedTupleRouteOf } from './adapters/imported-route.ts';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import {
  currentCommand,
  registerCommandCallback,
  noEffect,
  runCommand,
  type CommandTransaction,
} from '../command/command.ts';
import { SOURCE_FENCE_COMMAND_DISPATCH_CONTROLS as FENCE } from '../command/dispatch-lifetime.ts';
import { withReadTransaction } from './read.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import {
  classifyIdentityMappings,
  comparableIdentityEvidence,
  type IdentityControlEvidence,
  type IdentityMappingEvidence,
  type IdentityOwnerEvidence,
  type IdentityPendingEvidence,
  type IdentitySourceEvidence,
} from './identity-core/index.ts';
import type { IdentityMapping } from './identity-adapters/identity-epoch-contract.ts';
import { identitySourceSupportJob } from './identity-source-support-scope.ts';
import { refreshSemanticErasureSourceRecord, semanticErasureProgressEvents } from './account-erasure.ts';
import { subjectErasureSourceAdvanced } from './account-erasure-source-progress.ts';
import { readSemanticSourceDisposition, recordSemanticSourceCommit } from './erasure-producer.ts';
import type {
  PublicFilterCost,
  PublicFilterProjectionObservation,
  PublicFilterReadContext,
} from './public-filter-source-contract.ts';
import type {
  SubjectErasurePageReceipt,
  SubjectErasureSourceFactory,
  SubjectErasureSourcePage,
  SubjectErasureSourceRecord,
  SubjectErasureSourceProof,
} from './account-erasure-source-contract.ts';
import { type HistoryBarrier } from '../history/contract/index.ts';
import {
  CONTROL_GATE_KEYS,
  LOCAL_GATE_KEYS,
  publishedOriginalGate,
  readOriginalGate,
} from './account-erasure-source-gate.ts';
import observeOriginalSql from './account-erasure-source-observe.sql';
import mappingRecheckSql from './account-erasure-source-mapping.sql';
import ownersSql from './identity-epoch-read-owners.sql';
import sourcesSql from './identity-epoch-read-sources.sql';
import pendingSql from './identity-epoch-read-pending.sql';
import currentSql from './identity-terminal-closure-current.sql';

export type { SubjectErasureSourceOverflow, SubjectErasureSourceProof } from './account-erasure-source-contract.ts';

/** Advance a separate Source-owned cursor. Search discovery/consumption cannot mint this proof.
 * Each call transfers at most one native role or a funded run of sealed empty homes under the same 100-input budget.
 */
export async function readSubjectErasureSourceProof(
  deps: Readonly<{ pool: Pool; clock?: () => Date }>,
  barrier: HistoryBarrier,
  context: PublicFilterReadContext,
): Promise<SubjectErasureSourceProof | null> {
  const result = await advanceSubjectErasureSourceProof(deps, barrier, context);
  return result.status === 'complete' ? result.proof : null;
}

/** A committed nonterminal transfer has another runnable page. Only a complete chain carries a proof. */
export async function advanceSubjectErasureSourceProof(
  deps: Readonly<{ pool: Pool; clock?: () => Date }>,
  barrier: HistoryBarrier,
  context: PublicFilterReadContext,
): Promise<{ status: 'progress' | 'pending' } | { status: 'complete'; proof: SubjectErasureSourceProof }> {
  const page = await sourceFactory(deps, true).readPage({
    barrier,
    context,
    frontier: null,
    inputLimit: 100,
    coalesceEmptyHomes: true,
  });
  if (page.status === 'complete')
    return { status: 'complete', proof: { id: page.receipt.id } as SubjectErasureSourceProof };
  return { status: page.status === 'progress' ? 'progress' : 'pending' };
}

async function completedTransfer(
  tx: CommandTransaction,
  barrier: HistoryBarrier,
  id: string,
  table: 'semantic.erasure_source_terminal' | 'semantic.erasure_source_page',
): Promise<boolean> {
  if (!uuid.test(id)) return false;
  const result = await tx.query(
    `SELECT 1 FROM ${table} page
     JOIN semantic.erasure_source_commit native ON native.partition_no=$6 AND native.transaction_id=page.transfer_transaction_id
     JOIN core.partition owner ON owner.partition_no=native.partition_no AND owner.epoch=native.epoch
       AND owner.position>=native.position AND owner.write_state='active'
     WHERE route=$1 AND account_id=$2 AND version=$3 AND at=$4::timestamptz AND id=$5
       AND numeric_cursor_id=id AND complete AND consumed AND source_partition=4095 AND store='' AND record_key=0 AND origin_key=''
       AND source_epoch IS NOT NULL AND source_position>0 AND source_transaction_id IS NOT NULL
       AND role_epoch IS NOT NULL AND role_position>0 AND role_transaction_id IS NOT NULL FOR SHARE OF page,native,owner`,
    [barrier.accountRoute, barrier.accountId, barrier.version, barrier.at, id, partitionOf(barrier.accountRoute)],
  );
  return result.rowCount === 1;
}

/** Resolve the separate Source terminal and, when requested, the receiver's exact consumed terminal. */
export async function verifySubjectErasureSourceProof(
  tx: CommandTransaction,
  barrier: HistoryBarrier,
  proof: SubjectErasureSourceProof,
  consumedPageId?: string,
): Promise<boolean> {
  if (!proof || !(await root(tx, barrier))) return false;
  if (!(await completedTransfer(tx, barrier, proof.id, 'semantic.erasure_source_terminal'))) return false;
  return consumedPageId === undefined || completedTransfer(tx, barrier, consumedPageId, 'semantic.erasure_source_page');
}

const platform = {
  principal: { kind: 'account', id: '00000000-0000-8000-8000-000000000001' },
  basis: { clientId: 'internal-semantic-erasure-source', requestedBy: null },
} as const;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const zeroCost = () => ({
  inputKeys: 0,
  candidates: 0,
  accessPoints: 0,
  dependencyPoints: 0,
  engineSearches: 0,
  engineIteratorSteps: 0,
  outputSlots: 0,
  resultWrites: 0,
  frontierWrites: 0,
});
class BudgetEnded extends Error {
  constructor(
    readonly bound: 'keys' | 'bytes' | 'deadline',
    readonly count: number,
    readonly funding: number,
    readonly deadline: number,
  ) {
    super(`Subject source ${bound} overflow count=${count} funding=${funding} deadline=${deadline}`);
  }
}

const WIRE_BYTES = 65536;
/** fence.sql always writes editorial.write_basis when this producer supplies platform basis. */
const BASIS_CHILD = 1;
// The local Source fence includes a JSONB service basis. Price its encoded
// representation and the longest historyRoles binding in addition to the
// receipt-free dispatch control, whose own basis is null.
const BASIS_BYTES = Buffer.byteLength(
  JSON.stringify(JSON.stringify({ principal: platform.principal, ...platform.basis })),
) + 3;
const SELECT_BODY = 2;
const SEEK_BODY = 2;
const HOLD_EOF_BODY = 3;
// Three live transaction probes and up to three points for a minimized write basis.
const ROLE_POSITION_KEYS = 6;
const HOLD_ROLE_BODY = 6 + ROLE_POSITION_KEYS;
const HOLD_OBSERVE_BODY = 7 + ROLE_POSITION_KEYS;
const HOLD_CROSS_BODY = 4;
const TRANSFER_BODY = 5;
const READ_BODY = 1;
const MAPPING_SOURCE_BODY = 2;
const MAPPING_CONTROL_BODY = 3;
const STATEMENT_BYTES = 256;
const effectFence = () => ({
  keys: FENCE.eventFence.work.nativeRows + BASIS_CHILD,
  bytes:
    BASIS_BYTES +
    FENCE.eventFence.work.bytes +
    FENCE.eventShape.work.bytes +
    FENCE.eventSerialization.work.bytes +
    FENCE.eventValidation.work.bytes,
});
const bodyBytes = (keys: number) => keys * STATEMENT_BYTES;
const wireBytes = (...values: unknown[]) => Math.max(STATEMENT_BYTES, Buffer.byteLength(JSON.stringify(values)));

class PageBudget {
  bytes = 0;
  constructor(
    readonly cost: { -readonly [K in keyof PublicFilterCost]: PublicFilterCost[K] },
    readonly funding: number,
    readonly deadline: number,
  ) {}
  afford(keys: number, bytes: number) {
    if (Date.now() >= this.deadline) throw new BudgetEnded('deadline', Date.now(), this.funding, this.deadline);
    if (this.cost.inputKeys + keys > this.funding)
      throw new BudgetEnded('keys', this.cost.inputKeys + keys, this.funding, this.deadline);
    if (this.bytes + bytes > WIRE_BYTES) throw new BudgetEnded('bytes', this.bytes + bytes, WIRE_BYTES, this.deadline);
  }
  reserve(keys: number, bytes: number) {
    this.afford(keys, bytes);
    this.cost.inputKeys += keys;
    this.cost.dependencyPoints++;
    this.bytes += bytes;
  }
}

function pendingPage(budget: PageBudget, ended?: BudgetEnded): SubjectErasureSourcePage {
  return ended
    ? {
        status: 'pending',
        cost: budget.cost,
        count: ended.count,
        error: ended.bound,
        funding: ended.funding,
      }
    : { status: 'pending', cost: budget.cost, count: budget.cost.inputKeys, error: null, funding: budget.funding };
}

type NativeCustody = { epoch: number; position: bigint; transactionId: string };
type HeldRecord = { ready: boolean; record: SubjectErasureSourceRecord | null; stale?: boolean };
type Cursor = {
  source_partition: number;
  store: string;
  record_key: string;
  role: string;
  delivery_position: string;
  origin_key: string;
};
type PageRow = Cursor &
  StoredObservation & {
    id: string;
    previous_id: string | null;
    numeric_order: boolean | null;
    complete: boolean;
    consumed: boolean;
  };
type Detail = {
  original: string | null;
  previous_terminal: string | null;
  identity_epoch: string | null;
  slot_id: string | null;
  candidate_id: string | null;
  property: string | null;
  release: string | null;
  context_id: string | null;
  source_name: string | null;
  external_id: string | null;
  field_group: ContentImportedFieldGroup | null;
  native_present: boolean;
  state: string;
  custody_pending: boolean;
  source_transaction_id: string | null;
  source_position: string | null;
};
type StoredObservation = {
  original: string | null;
  previous_terminal: string | null;
  current_terminal: string | null;
  source_home: number | null;
  source_epoch: number | null;
  source_position: string | null;
  source_revision: number | null;
  source_security_revision: string | null;
  source_release: string | null;
  slot_id: string | null;
  candidate_id: string | null;
  property: string | null;
  tuple_route: number | null;
  source_name: string | null;
  external_id: string | null;
  field_group: ContentImportedFieldGroup | null;
  disposition: SubjectErasureSourceRecord['disposition'] | null;
};
const observationColumns = `original,previous_terminal,current_terminal,source_home,source_revision,source_security_revision,
 source_release,slot_id,candidate_id,property,tuple_route,source_name,external_id,field_group,disposition`;
const tupleOf = (record: SubjectErasureSourceRecord | null) =>
  record?.repairLocators.flatMap((locator) =>
    locator.dependencies.flatMap((dependency) => (dependency.kind === 'sourceTuple' ? [dependency.tuple] : [])),
  )[0];
const observationValues = (record: SubjectErasureSourceRecord | null) => [
  record?.original ?? null,
  record?.previousTerminal ?? null,
  record?.currentTerminal ?? null,
  record?.source?.partition ?? null,
  record?.source?.revision ?? null,
  record?.source?.securityRevision ?? null,
  record?.source?.currentRelease ?? null,
  record?.repairLocators[0]?.slot ?? null,
  record?.repairLocators[0]?.candidate ?? null,
  record?.repairLocators[0]?.property ?? null,
  tupleOf(record)?.route ?? null,
  tupleOf(record)?.source ?? null,
  tupleOf(record)?.external_id ?? null,
  tupleOf(record)?.field_group ?? null,
  record?.disposition ?? null,
];
function storedRecord(page: PageRow, barrier: HistoryBarrier): SubjectErasureSourceRecord | null {
  if (!page.original) return null;
  if (
    page.source_home === null ||
    page.source_epoch === null ||
    page.source_position === null ||
    page.current_terminal === null ||
    page.previous_terminal === null ||
    page.source_revision === null ||
    page.source_security_revision === null ||
    page.source_release === null ||
    page.disposition === null
  )
    throw new Error('Incomplete native Subject erasure custody');
  return {
    key: cursorValues(page).join(':'),
    original: page.original,
    previousTerminal: page.previous_terminal,
    currentTerminal: page.current_terminal,
    disposition: page.disposition,
    source: {
      partition: page.source_home,
      epoch: page.source_epoch,
      position: BigInt(page.source_position),
      subject: page.original,
      terminal: page.current_terminal,
      revision: page.source_revision,
      securityRevision: page.source_security_revision,
      currentRelease: page.source_release,
    },
    repairLocators:
      page.slot_id && page.candidate_id && page.property
        ? [
            {
              subject: page.original,
              slot: page.slot_id,
              candidate: page.candidate_id,
              property: page.property,
              dependencies: [
                { kind: 'subject', route: routeOf(page.original)!, subject: page.original },
                {
                  kind: 'selection',
                  route: routeOf(page.original)!,
                  subject: page.original,
                  slot: page.slot_id,
                  candidate: page.candidate_id,
                },
                ...(page.current_terminal !== page.original
                  ? [
                      {
                        kind: 'subject' as const,
                        route: routeOf(page.current_terminal)!,
                        subject: page.current_terminal,
                      },
                    ]
                  : []),
                ...(page.store === 'statement_disclosure'
                  ? [
                      {
                        kind: 'consent' as const,
                        route: barrier.accountRoute,
                        account: barrier.accountId,
                        subject: page.original,
                        candidate: page.candidate_id,
                      },
                    ]
                  : []),
                ...(page.tuple_route !== null && page.source_name && page.external_id && page.field_group
                  ? [
                      {
                        kind: 'sourceTuple' as const,
                        tuple: {
                          route: page.tuple_route,
                          source: page.source_name,
                          external_id: page.external_id,
                          field_group: page.field_group,
                        },
                      },
                    ]
                  : []),
              ],
            },
          ]
        : [],
  };
}

type SourceState = {
  epoch: number;
  position: string;
  subject_id: string;
  visibility: string;
  security_revision: string;
  current_release: string;
  revision: number;
  terminal: string;
  identity_epoch: string;
  origin: string;
  owner_epoch: number;
  pending_job: string | null;
  pending_epoch: string | null;
  gate_transaction: string | null;
  gate_creator: string | null;
  dirty_revision: string;
  captured_revision: string;
  projection_pending: boolean;
};

function validBarrier(barrier: HistoryBarrier): boolean {
  return (
    !!barrier &&
    uuid.test(barrier.accountId) &&
    routeOf(barrier.accountId) === barrier.accountRoute &&
    Number.isSafeInteger(barrier.version) &&
    barrier.version > 0 &&
    typeof barrier.at === 'string' &&
    Number.isFinite(Date.parse(barrier.at))
  );
}

/** Resolve the real committed root and the native full-routing local frontier. This is SOURCE
 * closure only: neither shared-history custody nor any participant's final ACK is required.
 */
async function root(tx: CommandTransaction, barrier: HistoryBarrier): Promise<boolean> {
  if (!validBarrier(barrier) || currentCommand(tx).partition !== partitionOf(barrier.accountRoute)) return false;
  const result = await tx.query(
    `SELECT 1 FROM access.erasure e JOIN semantic.erasure_progress p USING(route,account_id)
     JOIN semantic.erasure_fence f USING(route,account_id)
     WHERE e.route=$1 AND e.account_id=$2 AND e.version=$3 AND e.at=$4::timestamptz
       AND p.at=e.at AND f.at=e.at AND p.source_protocol=1 AND p.source_version=e.version
       AND p.partition_no=4096 AND p.state='pending-shared-custody' FOR SHARE OF e,p,f`,
    [barrier.accountRoute, barrier.accountId, barrier.version, barrier.at],
  );
  return result.rowCount === 1;
}

const cursorValues = (cursor: Cursor) => [
  cursor.source_partition,
  cursor.store,
  cursor.record_key,
  cursor.role,
  cursor.delivery_position,
  cursor.origin_key,
];
const sameCursor = (left: Cursor, right: Cursor) =>
  JSON.stringify(cursorValues(left)) === JSON.stringify(cursorValues(right));

/** Receipts are native row locators. No object identity or caller brand participates in verification.
 * Accept custody in Search's existing account-home command before requesting the next page.
 */
export async function verifySubjectErasureSourcePage(
  tx: CommandTransaction,
  barrier: HistoryBarrier,
  receipt: SubjectErasurePageReceipt,
): Promise<boolean> {
  if (!receipt || !uuid.test(receipt.id) || !(await root(tx, barrier))) return false;
  const page = await tx.query(
    `UPDATE semantic.erasure_source_page page SET consumed=true
     FROM semantic.erasure_source_commit native,core.partition owner
     WHERE native.partition_no=$6 AND native.transaction_id=page.transfer_transaction_id
       AND owner.partition_no=native.partition_no AND owner.epoch=native.epoch
       AND owner.position>=native.position AND owner.write_state='active'
       AND route=$1 AND account_id=$2 AND version=$3 AND at=$4::timestamptz AND id=$5
       AND origin_key IS NOT NULL
       AND source_epoch IS NOT NULL AND source_position>0 AND source_transaction_id IS NOT NULL
       AND role_epoch IS NOT NULL AND role_position>0 AND role_transaction_id IS NOT NULL
     RETURNING id`,
    [
      barrier.accountRoute,
      barrier.accountId,
      barrier.version,
      barrier.at,
      receipt.id,
      partitionOf(barrier.accountRoute),
    ],
  );
  return page.rowCount === 1;
}

export const createSubjectErasureSource: SubjectErasureSourceFactory = (config) => sourceFactory(config, false);

function sourceFactory(
  config: Readonly<{ pool: Pool; clock?: () => Date; routeKey?: Uint8Array }>,
  terminalProof: boolean,
): ReturnType<SubjectErasureSourceFactory> {
  // These two private table names share a schema, never a cursor or consumer acknowledgement.
  const pageTable = terminalProof ? 'semantic.erasure_source_terminal' : 'semantic.erasure_source_page';
  return {
    async readPage(input): Promise<SubjectErasureSourcePage> {
      const cost = zeroCost();
      if (!Number.isInteger(input.inputLimit) || input.inputLimit < 1 || input.inputLimit > 100)
        throw new RangeError('Subject source erasure inputLimit must be from 1 through 100');
      if (!validBarrier(input.barrier)) return { status: 'unavailable', cost };
      const deadline = Math.min(Date.now() + 5000, input.context.deadline);
      if (!Number.isFinite(deadline) || deadline <= Date.now()) return { status: 'unavailable', cost };
      if (input.frontier !== null && (!uuid.test(input.frontier) || Buffer.byteLength(input.frontier) > 2048))
        return { status: 'unavailable', cost };
      const { barrier } = input;
      const accountHome = partitionOf(barrier.accountRoute);
      const pool = config.pool;
      const budget = new PageBudget(cost, input.inputLimit, deadline);
      const command = <T>(
        partition: number,
        body: number,
        run: (tx: CommandTransaction) => Promise<import('../command/command.ts').CommandResult<T>>,
      ) => {
        const fence = effectFence();
        budget.reserve(fence.keys + body, fence.bytes + bodyBytes(body));
        return runCommand(pool, { partition, ...platform, clock: config.clock, deadline }, run);
      };
      const mappingOf = async (original: string): Promise<IdentityMapping | undefined> => {
        const originalRoute = routeOf(original);
        if (originalRoute === null) throw new TypeError('Identity original must be a native routed ID');
        const sourceHome = partitionOf(originalRoute);
        const collect = async (): Promise<IdentityMappingEvidence> => {
          const sourceOwners: IdentityOwnerEvidence[] = [];
          const sourceRows: IdentitySourceEvidence[] = [];
          budget.reserve(MAPPING_SOURCE_BODY, wireBytes([[sourceHome]], [[original], [originalRoute]]));
          await withReadTransaction(pool, async (tx) => {
            sourceOwners.push(...(await tx.query(ownersSql.sql, [[sourceHome]])).rows);
            sourceRows.push(...(await tx.query(sourcesSql.sql, [[original], [originalRoute]])).rows);
          });
          const available = sourceRows.filter(
            (row) => row.original && row.control_partition !== null && row.control_group,
          );
          const controlOwners: IdentityOwnerEvidence[] = [];
          const pendingRows: IdentityPendingEvidence[] = [];
          const currentRows: IdentityControlEvidence[] = [];
          for (const home of new Set(available.map((row) => row.control_partition!))) {
            const group = available.filter((row) => row.control_partition === home);
            const owners = [[home]];
            const pending = [group.map(() => home), group.map((row) => row.control_group)];
            const current = [
              group.map(() => home),
              group.map((row) => row.control_group),
              group.map((row) => row.original),
            ];
            budget.reserve(MAPPING_CONTROL_BODY, wireBytes(owners, pending, current));
            await withReadTransaction(pool, async (tx) => {
              controlOwners.push(...(await tx.query(ownersSql.sql, owners)).rows);
              pendingRows.push(...(await tx.query(pendingSql.sql, pending)).rows);
              currentRows.push(...(await tx.query(currentSql.sql, current)).rows);
            });
          }
          return { sourceOwners, sourceRows, controlOwners, pendingRows, currentRows };
        };
        const first = await collect();
        const last = await collect();
        if (comparableIdentityEvidence(first) !== comparableIdentityEvidence(last))
          return { state: 'unavailable', reason: 'bootstrap' };
        return classifyIdentityMappings([{ original, sourceHome }], last, identitySourceSupportJob())[0];
      };
      const gateOf = async (original: string, expected?: Awaited<ReturnType<typeof readOriginalGate>>) => {
        budget.reserve(LOCAL_GATE_KEYS, bodyBytes(LOCAL_GATE_KEYS));
        const gate = await withReadTransaction(pool, (tx) => readOriginalGate(tx, original));
        if (expected !== undefined && !isDeepStrictEqual(expected, gate)) return undefined;
        if (!gate) return gate;
        budget.reserve(CONTROL_GATE_KEYS, bodyBytes(CONTROL_GATE_KEYS));
        return (await withReadTransaction(pool, (tx) => publishedOriginalGate(tx, gate))) ? gate : undefined;
      };
      const mappingStill = async (original: string, expected: NonNullable<IdentityMapping>) => {
        if (expected.state !== 'mapped') return false;
        const originalRoute = routeOf(original);
        budget.reserve(READ_BODY, wireBytes([originalRoute, original]));
        const current = await withReadTransaction(
          pool,
          async (tx) =>
            (await tx.query<{ terminal: string; epoch: string }>(mappingRecheckSql.sql, [originalRoute, original]))
              .rows[0],
        );
        return current?.terminal === expected.terminal && current.epoch === expected.epoch.toString();
      };
      return withRequestDeadline(deadline, async () => {
        try {
          // Snapshot the transferred cursor as a read. Transfer re-takes the account-home share lock.
          budget.reserve(
            SELECT_BODY,
            wireBytes([barrier.accountRoute, barrier.accountId, barrier.version, barrier.at, accountHome]),
          );
          cost.accessPoints++;
          const selected = await withReadTransaction(pool, async (tx) => {
            const rooted = (
              await tx.query(
                `SELECT 1 FROM access.erasure e JOIN semantic.erasure_progress p USING(route,account_id)
                 JOIN semantic.erasure_fence f USING(route,account_id)
                 WHERE e.route=$1 AND e.account_id=$2 AND e.version=$3 AND e.at=$4::timestamptz
                   AND p.at=e.at AND f.at=e.at AND p.source_protocol=1 AND p.source_version=e.version
                   AND p.partition_no=4096 AND p.state='pending-shared-custody'`,
                [barrier.accountRoute, barrier.accountId, barrier.version, barrier.at],
              )
            ).rowCount;
            if (!rooted) return null;
            const page = (
              await tx.query<PageRow>(
                `SELECT id::text,previous_id::text,numeric_cursor_id=id AS numeric_order,complete,consumed,source_partition,store,record_key::text,role,delivery_position::text,origin_key,
               source_epoch,source_position::text,${observationColumns}
             FROM ${pageTable} page WHERE route=$1 AND account_id=$2 AND version=$3 AND at=$4::timestamptz
               AND EXISTS(SELECT 1 FROM semantic.erasure_source_commit c JOIN core.partition p
                 ON p.partition_no=c.partition_no AND p.epoch=c.epoch AND p.position>=c.position AND p.write_state='active'
                 WHERE c.partition_no=$5 AND c.transaction_id=page.transfer_transaction_id)`,
                [barrier.accountRoute, barrier.accountId, barrier.version, barrier.at, accountHome],
              )
            ).rows[0];
            let frontier = input.frontier;
            if (terminalProof) frontier = page?.consumed ? page.id : (page?.previous_id ?? null);
            if (page && !page.consumed && frontier === page.previous_id)
              return { previous: page, frontier, replay: true as const };
            if (frontier !== null && !page && !terminalProof) {
              // A late admission can clear the receiving cursor. A retained
              // row with a temporarily unavailable owner must still block reset.
              budget.reserve(READ_BODY, wireBytes([barrier.accountId, frontier]));
              const retained = await tx.query(
                `SELECT 1 FROM semantic.erasure_source_page WHERE (route,account_id)=($1,$2)`,
                [barrier.accountRoute, barrier.accountId],
              );
              if (!retained.rowCount) return { restart: true as const };
            }
            if (frontier !== null && (!page || frontier !== page.id || !page.consumed)) return null;
            if (frontier === null && page) return null;
            return { previous: page, frontier, replay: false as const };
          });
          if (!selected) return pendingPage(budget);
          if ('restart' in selected) return { status: 'restart', cost };
          if (terminalProof) input = { ...input, frontier: selected.frontier };
          const { previous } = selected;
          // Old transfers did not identify an origin. A current physical locator
          // cannot reconstruct their custody, even when its role name still agrees.
          if (previous && typeof previous.origin_key !== 'string') return { status: 'unavailable', cost };
          if ((selected.replay && previous) || (previous?.complete && previous.numeric_order)) {
            const record = storedRecord(previous!, barrier);
            const records = record ? [record] : [];
            cost.outputSlots += records.length;
            const receipt = { id: previous!.id } as SubjectErasurePageReceipt;
            return previous!.complete && previous!.numeric_order
              ? { status: 'complete', records, frontier: null, receipt, cost }
              : { status: 'progress', records, frontier: previous!.id, receipt, cost };
          }
          // Walk the sealed native role population, never the eventually delivered inbox. Empty
          // homes are explicit committed pages: EOF in one home cannot certify the next home.
          // Keep the retained receipt as the predecessor during an upgrade. A cursor recorded
          // before numeric ordering cannot attest earlier roles, so the new traversal starts at home zero.
          const cursor = previous?.numeric_order ? previous : undefined;
          const sourceHome = cursor ? cursor.source_partition + (cursor.store === '' ? 1 : 0) : 0;
          const after = cursor?.store
            ? [cursor.store, cursor.record_key, cursor.role, cursor.delivery_position, cursor.origin_key]
            : ['', '0', '', '0', ''];
          const eofFence = effectFence();
          budget.afford(
            SEEK_BODY + eofFence.keys + HOLD_EOF_BODY + READ_BODY + eofFence.keys + TRANSFER_BODY,
            eofFence.bytes * 2 + bodyBytes(SEEK_BODY + HOLD_EOF_BODY + TRANSFER_BODY + READ_BODY),
          );
          budget.reserve(SEEK_BODY, wireBytes([sourceHome, barrier.accountId, ...after]));
          const sought = await withReadTransaction(pool, async (tx) => {
            // The snapshot selects a candidate. Its holding command rechecks and locks the seal.
            const seal = await tx.query(
              `SELECT 1 FROM semantic.erasure_source_seal WHERE partition_no=$1 AND account_id=$2 AND version=$3 AND at=$4::timestamptz`,
              [sourceHome, barrier.accountId, barrier.version, barrier.at],
            );
            if (!seal.rowCount) return null;
            const raw = (
              await tx.query<Cursor>(
                `SELECT partition_no AS source_partition,store,record_key::text,role,delivery_position::text,origin_key
             FROM semantic.erasure_source_record r WHERE partition_no=$1 AND account_id=$2
             AND (store,record_key,role,delivery_position,origin_key)>($3,$4::bigint,$5,$6::bigint,$7)
             ORDER BY r.store,r.record_key,r.role,r.delivery_position,r.origin_key LIMIT 1`,
                [sourceHome, barrier.accountId, ...after],
              )
            ).rows[0];
            return { raw };
          });
          if (!sought) return pendingPage(budget);
          const raw = sought.raw;
          // An empty home's seal may already carry an EOF hold from its native command.
          // Visit and release each home separately. Stop at the first missing or changed
          // hold, reserving the account transfer before spending any lookahead.
          let emptyHome = sourceHome;
          let sealedCustody: NativeCustody | null = null;
          const sealedKeys = 5; // seal, hold, native commit, current partition and role absence
          const transferKeys = eofFence.keys + TRANSFER_BODY;
          const transferBytes = eofFence.bytes + bodyBytes(TRANSFER_BODY);
          if (!raw && input.coalesceEmptyHomes) {
            for (let home = sourceHome; home < 4096; home++) {
              // On a legacy seal the first probe can miss. Keep enough funding
              // to acquire and resolve the ordinary single-home EOF hold.
              const fallbackKeys = sealedCustody ? 0 : eofFence.keys + HOLD_EOF_BODY + READ_BODY;
              const fallbackBytes = sealedCustody ? 0 : eofFence.bytes + bodyBytes(HOLD_EOF_BODY + READ_BODY);
              if (
                cost.inputKeys + sealedKeys + transferKeys + fallbackKeys > budget.funding ||
                budget.bytes + bodyBytes(sealedKeys) + transferBytes + fallbackBytes > WIRE_BYTES
              )
                break;
              budget.reserve(sealedKeys, bodyBytes(sealedKeys));
              const held = await withReadTransaction(
                pool,
                async (tx) =>
                  (
                    await tx.query<{ epoch: number; position: string; transaction_id: string }>(
                      `SELECT c.epoch,c.position::text,c.transaction_id FROM semantic.erasure_source_seal s
                   JOIN semantic.erasure_source_hold h ON h.partition_no=s.partition_no AND h.id=s.account_id
                     AND h.account_id=s.account_id AND h.version=s.version AND h.at=s.at AND h.xmin=s.xmin
                   JOIN semantic.erasure_source_commit c ON (c.partition_no,c.transaction_id)=(h.partition_no,h.transaction_id)
                     AND h.xmin=c.xmin
                   JOIN core.partition p ON p.partition_no=c.partition_no AND p.write_state='active'
                     AND p.epoch=c.epoch AND p.position>=c.position
                   WHERE s.partition_no=$1 AND s.account_id=$2 AND s.version=$3 AND s.at=$4::timestamptz
                     AND h.store='' AND h.record_key=0 AND h.role='' AND h.delivery_position=0 AND h.origin_key=''
                     AND NOT EXISTS (SELECT 1 FROM semantic.erasure_source_record r
                                     WHERE r.partition_no=s.partition_no AND r.account_id=s.account_id)`,
                      [home, barrier.accountId, barrier.version, barrier.at],
                    )
                  ).rows[0],
                deadline,
              );
              if (!held) break;
              sealedCustody = {
                epoch: held.epoch,
                position: BigInt(held.position),
                transactionId: held.transaction_id,
              };
              emptyHome = home;
            }
          }
          const next: Cursor = raw ?? {
            source_partition: emptyHome,
            store: '',
            record_key: '0',
            role: '',
            delivery_position: '0',
            origin_key: '',
          };
          const complete = !raw && emptyHome === 4095;
          let record: SubjectErasureSourceRecord | null = null;
          let custody: NativeCustody | null = null;
          let roleCustody: NativeCustody | null = null;
          const digest = createHash('sha256')
            .update(
              JSON.stringify([
                terminalProof,
                barrier.accountId,
                barrier.accountRoute,
                barrier.version,
                barrier.at,
                previous?.id ?? null,
                next,
              ]),
            )
            .digest('hex');
          const id = `${digest.slice(0, 8)}-${digest.slice(8, 12)}-${digest.slice(12, 16)}-${digest.slice(16, 20)}-${digest.slice(20, 32)}`;
          if (raw) {
            // Exact native role/body proof. Read and release this home before any identity control home.
            budget.reserve(
              READ_BODY + ROLE_POSITION_KEYS,
              wireBytes(cursorValues(next)) + bodyBytes(ROLE_POSITION_KEYS),
            );
            const detail = await withReadTransaction(
              pool,
              async (tx) =>
                (
                  await tx.query<Detail>(
                    `SELECT d.original::text,d.previous_terminal::text,d.identity_epoch::text,d.slot_id::text,d.candidate_id::text,
              d.property,d.release,d.context_id::text,d.source_name,d.external_id,d.field_group,d.native_present,l.state,d.source_transaction_id::text,d.source_position::text,
              (d.source_transaction_id IS NOT NULL AND NOT EXISTS(
                SELECT 1 FROM semantic.erasure_shared_custody c WHERE c.partition_no=d.partition_no
                  AND c.account_id=d.account_id AND c.role=d.role AND c.transaction_id=d.source_transaction_id
                  AND c.outbox_position=semantic.erasure_retained_role_position(
                    d.partition_no,d.source_transaction_id,d.source_position,d.delivery_position))) AS custody_pending
             FROM semantic.erasure_source_record d JOIN semantic.erasure_locator l
               USING(partition_no,account_id,role,store,record_key)
             JOIN semantic.erasure_source_disposition proof USING(partition_no,store,record_key)
             WHERE d.partition_no=$1 AND d.account_id=$2 AND d.role=$3 AND d.store=$4 AND d.record_key=$5
               AND d.delivery_position=$6 AND d.origin_key=$7`,
                    [
                      next.source_partition,
                      barrier.accountId,
                      next.role,
                      next.store,
                      next.record_key,
                      next.delivery_position,
                      next.origin_key,
                    ],
                  )
                ).rows[0],
            );
            if (!detail?.native_present) return pendingPage(budget);
            const refresh = () => {
              budget.reserve(ROLE_POSITION_KEYS, bodyBytes(ROLE_POSITION_KEYS));
              return refreshSemanticErasureSourceRecord(pool, barrier.accountId, next.source_partition, {
                store: next.store,
                recordKey: next.record_key,
                role: next.role,
                deliveryPosition: next.delivery_position,
                originKey: next.origin_key,
              });
            };
            if (detail.state !== 'minimized' || detail.custody_pending) {
              await refresh();
              return pendingPage(budget);
            }
            const originalHome = detail.original ? partitionOf(routeOf(detail.original)!) : next.source_partition;
            const cross = !!detail.original && originalHome !== next.source_partition;
            const mapping = detail.original ? await mappingOf(detail.original) : null;
            if (detail.original && mapping?.state !== 'mapped') return pendingPage(budget);
            const gate = detail.original ? await gateOf(detail.original) : null;
            if (
              gate === undefined ||
              (gate && (mapping?.state !== 'mapped' || gate.epoch !== mapping.epoch.toString()))
            )
              return pendingPage(budget);
            const finalGateKeys = detail.original ? LOCAL_GATE_KEYS + (gate ? CONTROL_GATE_KEYS : 0) : 0;
            const observe = !!detail.original && originalHome === next.source_partition;
            // Only derived (v8) originals can probe the native account-erasure index.
            const erasurePoint = detail.original?.[14] === '8' ? 1 : 0;
            const holdBody =
              (observe ? HOLD_OBSERVE_BODY + erasurePoint : HOLD_ROLE_BODY) + identityMappingProofKeys(next.store);
            const crossBody = HOLD_CROSS_BODY + erasurePoint;
            const fence = effectFence();
            budget.afford(
              fence.keys +
                holdBody +
                (cross ? fence.keys + crossBody : 0) +
                READ_BODY * (cross ? 2 : 1) +
                (detail.original ? READ_BODY : 0) +
                finalGateKeys +
                fence.keys +
                TRANSFER_BODY,
              fence.bytes * (cross ? 3 : 2) +
                bodyBytes(holdBody + (cross ? crossBody : 0) + TRANSFER_BODY) +
                bodyBytes(READ_BODY * (cross ? 2 : 1) + (detail.original ? READ_BODY : 0) + finalGateKeys),
            );
            const observeOriginal = async (
              tx: CommandTransaction,
              home: number,
            ): Promise<SubjectErasureSourceRecord | null> => {
              if (!detail.original || mapping?.state !== 'mapped') return null;
              const source = (
                await tx.query<SourceState>(observeOriginalSql.sql, [home, routeOf(detail.original), detail.original])
              ).rows[0];
              if (
                !source ||
                source.owner_epoch !== source.epoch ||
                source.identity_epoch !== mapping.epoch.toString() ||
                source.pending_job !== (gate?.job ?? null) ||
                source.pending_epoch !== (gate?.epoch ?? null) ||
                (gate &&
                  (source.gate_transaction !== gate.transaction_id ||
                    source.gate_creator !== gate.creator ||
                    source.epoch !== gate.native_epoch)) ||
                source.projection_pending ||
                source.dirty_revision !== source.captured_revision ||
                source.terminal !== mapping.terminal
              )
                return null;
              const old = detail.previous_terminal ?? (source.origin === 'creation' ? source.terminal : null);
              if (old === null) return null;
              const observation: PublicFilterProjectionObservation = {
                partition: home,
                epoch: source.epoch,
                position: BigInt(source.position),
                subject: detail.original,
                terminal: source.terminal,
                revision: source.revision,
                securityRevision: source.security_revision,
                currentRelease: source.current_release,
              };
              const output: SubjectErasureSourceRecord = {
                key: cursorValues(next).join(':'),
                original: detail.original,
                previousTerminal: old,
                currentTerminal: source.terminal,
                disposition:
                  source.visibility !== 'visible'
                    ? 'remove'
                    : old === source.terminal
                      ? 'retain_deidentified'
                      : 'replace',
                source: observation,
                repairLocators:
                  detail.slot_id && detail.candidate_id && detail.property
                    ? [
                        {
                          subject: detail.original,
                          slot: detail.slot_id,
                          candidate: detail.candidate_id,
                          property: detail.property,
                          dependencies: [
                            { kind: 'subject', route: routeOf(detail.original)!, subject: detail.original },
                            {
                              kind: 'selection',
                              route: routeOf(detail.original)!,
                              subject: detail.original,
                              slot: detail.slot_id,
                              candidate: detail.candidate_id,
                            },
                            ...(source.terminal !== detail.original
                              ? [
                                  {
                                    kind: 'subject' as const,
                                    route: routeOf(source.terminal)!,
                                    subject: source.terminal,
                                  },
                                ]
                              : []),
                            ...(next.store === 'statement_disclosure'
                              ? [
                                  {
                                    kind: 'consent' as const,
                                    route: barrier.accountRoute,
                                    account: barrier.accountId,
                                    subject: detail.original,
                                    candidate: detail.candidate_id,
                                  },
                                ]
                              : []),
                            ...(config.routeKey && detail.source_name && detail.external_id && detail.field_group
                              ? [
                                  {
                                    kind: 'sourceTuple' as const,
                                    tuple: {
                                      route: importedTupleRouteOf()(
                                        config.routeKey,
                                        detail.source_name,
                                        detail.external_id,
                                      ),
                                      source: detail.source_name,
                                      external_id: detail.external_id,
                                      field_group: detail.field_group,
                                    },
                                  },
                                ]
                              : []),
                          ],
                        },
                      ]
                    : [],
              };
              cost.candidates++;
              return output;
            };
            const hold = (tx: CommandTransaction, home: number, output: SubjectErasureSourceRecord | null) => {
              registerCommandCallback(tx, async (transactionId) => {
                await recordSemanticSourceCommit(tx, transactionId);
                await tx.query(
                  `INSERT INTO semantic.erasure_source_hold(partition_no,id,account_id,version,at,store,record_key,role,delivery_position,
                  transaction_id,${observationColumns},origin_key)
                 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)
                 ON CONFLICT(partition_no,id) DO UPDATE SET transaction_id=EXCLUDED.transaction_id,
                  original=EXCLUDED.original,previous_terminal=EXCLUDED.previous_terminal,current_terminal=EXCLUDED.current_terminal,
                  source_home=EXCLUDED.source_home,source_revision=EXCLUDED.source_revision,source_security_revision=EXCLUDED.source_security_revision,
                  source_release=EXCLUDED.source_release,slot_id=EXCLUDED.slot_id,candidate_id=EXCLUDED.candidate_id,
                  property=EXCLUDED.property,tuple_route=EXCLUDED.tuple_route,source_name=EXCLUDED.source_name,
                  external_id=EXCLUDED.external_id,field_group=EXCLUDED.field_group,disposition=EXCLUDED.disposition
                 WHERE semantic.erasure_source_hold.origin_key=EXCLUDED.origin_key
                   AND semantic.erasure_source_hold.store=EXCLUDED.store
                   AND semantic.erasure_source_hold.record_key=EXCLUDED.record_key
                   AND semantic.erasure_source_hold.role=EXCLUDED.role
                   AND semantic.erasure_source_hold.delivery_position=EXCLUDED.delivery_position`,
                  [
                    home,
                    id,
                    barrier.accountId,
                    barrier.version,
                    barrier.at,
                    next.store,
                    next.record_key,
                    next.role,
                    next.delivery_position,
                    transactionId,
                    ...observationValues(output),
                    next.origin_key,
                  ],
                );
              });
            };
            const held = await command<HeldRecord>(next.source_partition, holdBody, async (tx) => {
              const seal = await tx.query(
                `SELECT 1 FROM semantic.erasure_source_seal WHERE partition_no=$1 AND account_id=$2 AND version=$3 AND at=$4::timestamptz FOR SHARE`,
                [next.source_partition, barrier.accountId, barrier.version, barrier.at],
              );
              const local = await tx.query(
                `SELECT 1 FROM semantic.erasure_source_record d JOIN semantic.erasure_locator l
                  USING(partition_no,account_id,role,store,record_key)
                WHERE d.partition_no=$1 AND d.account_id=$2 AND d.role=$3 AND d.store=$4
                  AND d.record_key=$5 AND l.state='minimized' AND d.source_transaction_id IS NOT DISTINCT FROM $6::uuid
                  AND d.source_position IS NOT DISTINCT FROM $7::bigint AND d.origin_key=$8 AND d.delivery_position=$9
                  AND EXISTS(SELECT 1 FROM semantic.erasure_source_disposition proof WHERE proof.partition_no=$1 AND proof.store=$4 AND proof.record_key=$5)
                  AND (d.source_transaction_id IS NULL OR EXISTS(SELECT 1 FROM semantic.erasure_shared_custody c
                    WHERE c.partition_no=d.partition_no AND c.account_id=d.account_id AND c.role=d.role
                      AND c.transaction_id=d.source_transaction_id AND c.outbox_position=semantic.erasure_retained_role_position(
                        d.partition_no,d.source_transaction_id,d.source_position,d.delivery_position) FOR SHARE OF c))
                FOR SHARE OF d,l`,
                [
                  next.source_partition,
                  barrier.accountId,
                  next.role,
                  next.store,
                  next.record_key,
                  detail.source_transaction_id,
                  detail.source_position,
                  next.origin_key,
                  next.delivery_position,
                ],
              );
              if (!seal.rowCount || !local.rowCount) return noEffect({ ready: false as const, record: null });
              if (!(await readSemanticSourceDisposition(tx, next.store, next.record_key, detail.source_transaction_id)))
                return noEffect({ ready: false as const, record: null, stale: true });
              let output: SubjectErasureSourceRecord | null = null;
              if (detail.original && originalHome === next.source_partition) {
                output = await observeOriginal(tx, originalHome);
                if (!output) return noEffect({ ready: false as const, record: null });
              }
              // The held record is an exact native disposition, not permission to read a terminal's body.
              hold(tx, next.source_partition, output);
              return {
                value: { ready: true as const, record: output },
                events: semanticErasureProgressEvents(),
              };
            });
            if (!held.value.ready) {
              if ('stale' in held.value) await refresh();
              return pendingPage(budget);
            }
            roleCustody = { epoch: held.epoch, position: held.position, transactionId: held.transactionId };
            let sourceHeld = held;
            if (detail.original && originalHome !== next.source_partition) {
              sourceHeld = await command<HeldRecord>(originalHome, crossBody, async (tx) => {
                const seal = await tx.query(
                  `SELECT 1 FROM semantic.erasure_source_seal WHERE partition_no=$1 AND account_id=$2 AND version=$3 AND at=$4::timestamptz FOR SHARE`,
                  [originalHome, barrier.accountId, barrier.version, barrier.at],
                );
                if (!seal.rowCount) return noEffect({ ready: false as const, record: null });
                const output = await observeOriginal(tx, originalHome);
                if (!output) return noEffect({ ready: false as const, record: null });
                hold(tx, originalHome, output);
                return {
                  value: { ready: true as const, record: output },
                  events: semanticErasureProgressEvents(),
                };
              });
              if (!sourceHeld.value.ready) return pendingPage(budget);
            }
            record = sourceHeld.value.record;
            custody = {
              epoch: sourceHeld.epoch,
              position: sourceHeld.position,
              transactionId: sourceHeld.transactionId,
            };
            if (record?.source)
              record = {
                ...record,
                source: { ...record.source, position: sourceHeld.position, epoch: sourceHeld.epoch },
              };
            if (
              detail.original &&
              mapping?.state === 'mapped' &&
              ((await gateOf(detail.original, gate)) === undefined || !(await mappingStill(detail.original, mapping)))
            )
              return pendingPage(budget);
          } else if (sealedCustody) {
            custody = roleCustody = sealedCustody;
          } else {
            // A real native sealed EOF also needs held custody; it is not a caller's empty array.
            const eofFence = effectFence();
            budget.afford(
              eofFence.keys + HOLD_EOF_BODY + READ_BODY + eofFence.keys + TRANSFER_BODY,
              eofFence.bytes * 2 + bodyBytes(HOLD_EOF_BODY + TRANSFER_BODY + READ_BODY),
            );
            const held = await command(sourceHome, HOLD_EOF_BODY, async (tx) => {
              const seal = await tx.query(
                `SELECT 1 FROM semantic.erasure_source_seal WHERE partition_no=$1 AND account_id=$2 AND version=$3 AND at=$4::timestamptz FOR SHARE`,
                [sourceHome, barrier.accountId, barrier.version, barrier.at],
              );
              if (!seal.rowCount) return noEffect(false);
              const still = (
                await tx.query<Cursor>(
                  `SELECT partition_no AS source_partition,store,record_key::text,role,delivery_position::text,origin_key
             FROM semantic.erasure_source_record r WHERE partition_no=$1 AND account_id=$2
             AND (store,record_key,role,delivery_position,origin_key)>($3,$4::bigint,$5,$6::bigint,$7)
             ORDER BY r.store,r.record_key,r.role,r.delivery_position,r.origin_key LIMIT 1`,
                  [sourceHome, barrier.accountId, ...after],
                )
              ).rows[0];
              if (still) return noEffect(false);
              registerCommandCallback(tx, async (transactionId) => {
                await recordSemanticSourceCommit(tx, transactionId);
                await tx.query(
                  `INSERT INTO semantic.erasure_source_hold(partition_no,id,account_id,version,at,store,record_key,role,delivery_position,transaction_id,origin_key)
                 VALUES($1,$2,$3,$4,$5,'',0,'',0,$6,'') ON CONFLICT(partition_no,id) DO UPDATE SET transaction_id=EXCLUDED.transaction_id
                   WHERE semantic.erasure_source_hold.origin_key='' AND semantic.erasure_source_hold.store='' `,
                  [sourceHome, id, barrier.accountId, barrier.version, barrier.at, transactionId],
                );
              });
              return subjectErasureSourceAdvanced();
            });
            if (!held.value) return pendingPage(budget);
            custody = roleCustody = { epoch: held.epoch, position: held.position, transactionId: held.transactionId };
          }
          // Resolve actual durable hold/commit rows while still in their respective homes. The
          // transfer below owns this released custody; account verification never joins homes.
          const resolveHold = async (home: number, native: NativeCustody) => {
            budget.reserve(READ_BODY, wireBytes([home, id, native.transactionId]));
            return withReadTransaction(
              pool,
              async (tx) =>
                (
                  await tx.query(
                    `SELECT 1 FROM semantic.erasure_source_hold h
             JOIN semantic.erasure_source_commit c USING(partition_no,transaction_id)
             JOIN core.partition p ON p.partition_no=c.partition_no AND p.epoch=c.epoch AND p.position>=c.position AND p.write_state='active'
             WHERE h.partition_no=$1 AND h.id=$2 AND h.account_id=$3 AND h.version=$4 AND h.at=$5::timestamptz
               AND c.transaction_id=$6 AND c.epoch=$7 AND c.position=$8 AND h.xmin=c.xmin
               AND h.store=$9 AND h.record_key=$10 AND h.role=$11 AND h.delivery_position=$12 AND h.origin_key=$13`,
                    [
                      home,
                      id,
                      barrier.accountId,
                      barrier.version,
                      barrier.at,
                      native.transactionId,
                      native.epoch,
                      native.position.toString(),
                      next.store,
                      next.record_key,
                      next.role,
                      next.delivery_position,
                      next.origin_key,
                    ],
                  )
                ).rowCount === 1,
            );
          };
          const observedHome = record?.source?.partition ?? next.source_partition;
          if (
            !custody ||
            !roleCustody ||
            (!sealedCustody && !(await resolveHold(next.source_partition, roleCustody))) ||
            (observedHome !== next.source_partition && !(await resolveHold(observedHome, custody)))
          )
            return pendingPage(budget);
          if (
            Buffer.byteLength(
              JSON.stringify(record, (_key, value) => (typeof value === 'bigint' ? value.toString() : value)),
            ) > 3072
          )
            return { status: 'unavailable', cost };
          // Only this private producer can transfer a just-committed native hold. No public boolean,
          // arbitrary receipt constructor, copied body, or current-role count can enter this path.
          const accepted = await command(accountHome, TRANSFER_BODY, async (tx) => {
            cost.accessPoints++;
            if (!(await root(tx, barrier))) return noEffect(false);
            const current = (
              await tx.query<PageRow>(
                `SELECT id::text,consumed,source_partition,store,record_key::text,role,delivery_position::text,origin_key
             FROM ${pageTable} WHERE route=$1 AND account_id=$2 AND version=$3 AND at=$4::timestamptz FOR UPDATE`,
                [barrier.accountRoute, barrier.accountId, barrier.version, barrier.at],
              )
            ).rows[0];
            if (
              (current?.id ?? null) !== (previous?.id ?? null) ||
              (current && (!current.consumed || !sameCursor(current, previous!)))
            )
              return noEffect(false);
            await tx.query(
              `INSERT INTO ${pageTable}(route,account_id,version,at,id,previous_id,source_partition,store,record_key,role,
              delivery_position,source_epoch,source_position,source_transaction_id,role_epoch,role_position,role_transaction_id,complete,consumed,${observationColumns},origin_key,numeric_cursor_id)
             VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$5)
             ON CONFLICT(route,account_id) DO UPDATE SET version=EXCLUDED.version,at=EXCLUDED.at,id=EXCLUDED.id,numeric_cursor_id=EXCLUDED.numeric_cursor_id,previous_id=EXCLUDED.previous_id,
              source_partition=EXCLUDED.source_partition,store=EXCLUDED.store,record_key=EXCLUDED.record_key,role=EXCLUDED.role,
              delivery_position=EXCLUDED.delivery_position,origin_key=EXCLUDED.origin_key,source_epoch=EXCLUDED.source_epoch,source_position=EXCLUDED.source_position,
              source_transaction_id=EXCLUDED.source_transaction_id,role_epoch=EXCLUDED.role_epoch,role_position=EXCLUDED.role_position,
              role_transaction_id=EXCLUDED.role_transaction_id,complete=EXCLUDED.complete,consumed=EXCLUDED.consumed,
              original=EXCLUDED.original,previous_terminal=EXCLUDED.previous_terminal,current_terminal=EXCLUDED.current_terminal,
              source_home=EXCLUDED.source_home,source_revision=EXCLUDED.source_revision,source_security_revision=EXCLUDED.source_security_revision,
              source_release=EXCLUDED.source_release,slot_id=EXCLUDED.slot_id,candidate_id=EXCLUDED.candidate_id,
              property=EXCLUDED.property,tuple_route=EXCLUDED.tuple_route,source_name=EXCLUDED.source_name,
                  external_id=EXCLUDED.external_id,field_group=EXCLUDED.field_group,disposition=EXCLUDED.disposition`,
              [
                barrier.accountRoute,
                barrier.accountId,
                barrier.version,
                barrier.at,
                id,
                previous?.id ?? null,
                ...cursorValues(next).slice(0, 5),
                custody?.epoch ?? null,
                custody?.position.toString() ?? null,
                custody?.transactionId ?? null,
                roleCustody?.epoch ?? null,
                roleCustody?.position.toString() ?? null,
                roleCustody?.transactionId ?? null,
                complete,
                terminalProof,
                ...observationValues(record),
                next.origin_key,
              ],
            );
            cost.frontierWrites++;
            cost.resultWrites++;
            registerCommandCallback(tx, async (transactionId) => {
              await recordSemanticSourceCommit(tx, transactionId);
              await tx.query(
                `UPDATE ${pageTable} SET transfer_transaction_id=$3 WHERE route=$1 AND account_id=$2 AND id=$4`,
                [barrier.accountRoute, barrier.accountId, transactionId, id],
              );
            });
            return subjectErasureSourceAdvanced();
          });
          if (!accepted.value) return pendingPage(budget);
          const records = record ? [record] : [];
          cost.outputSlots += records.length;
          const receipt = { id } as SubjectErasurePageReceipt;
          const result: SubjectErasureSourcePage = !complete
            ? { status: 'progress', records, frontier: id, receipt, cost }
            : { status: 'complete', records, frontier: null, receipt, cost };
          return result;
        } catch (error) {
          if (error instanceof BudgetEnded) return pendingPage(budget, error);
          if (classifyUnavailability(error)) return { status: 'unavailable', cost };
          // An unavailable native home is never evidence of absence. Preserve the real failure for
          // the caller/worker rather than converting arbitrary SQL or infrastructure errors to EOF.
          throw error;
        }
      });
    },
  };
}
