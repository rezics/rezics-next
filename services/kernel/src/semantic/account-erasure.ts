import { semanticLocatorTypes, subjectCreated } from './effect-types.ts';
import { coordinateSemanticEffect } from './effect-source.ts';
import { admitIdentityTerminalCapture, runIdentityTerminalCommand } from './identity-terminal-closure-command.ts';
import { canonicalGenerationAnnouncement } from './canonical-generation-delivery.ts';
import { minimizeSemanticRecordPayload } from './retention-payload.ts';
import { eraseBookCardPublicationPage } from './book-card-publication-store.ts';
import type { Pool } from 'pg';
import {
  authoritativeTimeValue,
  currentCommand,
  registerCommandCallback,
  noEffect,
  runCommand,
  type CommandTransaction,
  type CommandEvent,
} from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { recordLateErasureItem, resolveLateErasureItem } from '../access/erasure.ts';
import { minimizeAccountErasureZone } from '../zones/account-erasure-zone.ts';
import { erasureRecordPredicate, identityMappingProofKeys, isKnownErasureStore } from './account-erasure-stores.ts';
import {
  IDENTITY_EPOCH_BOOTSTRAP_SCHEDULED,
  SEMANTIC_ERASURE_CHECKPOINT,
  SEMANTIC_ERASURE_PROGRESS,
} from './events.ts';
import {
  SEMANTIC_LOCATOR_ADMITTED,
  SEMANTIC_LOCATOR_ADVANCED,
  SEMANTIC_LOCATOR_SCHEDULED,
} from './erasure-locator-receipt.ts';
import type { Effect, EffectCoordinates } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import {
  mappingRetentionReady,
  readSemanticSourceDisposition,
  readSourceMemberVersion,
  recordSemanticSourceCommit,
  recordSemanticSourceDisposition,
} from './erasure-producer.ts';
import { transferLocatorSources } from './erasure-locator-admission.ts';

export const SEMANTIC_ERASURE_SCHEDULED = 'com.rezics.semantic.erasure.scheduled.v1';
export { SEMANTIC_LOCATOR_ADVANCED, SEMANTIC_LOCATOR_SCHEDULED };
export { SEMANTIC_ERASURE_PROGRESS };

const platform = {
  principal: { kind: 'account', id: '00000000-0000-8000-8000-000000000001' },
  basis: { clientId: 'internal-semantic-erasure', requestedBy: null },
} as const;
export const SEMANTIC_ERASURE_LIMITS = Object.freeze({
  rawKeys: 100,
  bytes: 65536,
  locatorBytes: 1024,
});
export type SemanticErasureProgress = {
  jobId: string;
  at: string;
  state: 'local' | 'pending-shared-custody';
  partition: number;
  applied: boolean;
  sourceProtocol: number;
  sourceVersion: number | null;
};
export type SemanticErasureStep = {
  changed: boolean;
  localComplete: boolean;
  rawKeys: number;
  bytes: number;
};
type Locator = {
  store: string;
  record_key: string;
  role: string;
  source_transaction_id: string | null;
  source_position: string | null;
  delivery_position: string;
};

/** One indexed read transaction, released before any other authoritative home. */
async function indexedRead<T>(pool: Pool, read: (client: import('pg').PoolClient) => Promise<T>): Promise<T> {
  return withConnection(pool, async (client) => {
    await client.query('BEGIN READ ONLY');
    try {
      await client.query('SET LOCAL enable_seqscan=off');
      const value = await read(client);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

/** Keep ordered discovery on the role-first partial index, including fresh producer batches. */
async function inspectHome(pool: Pool, partition: number, accountId: string) {
  return indexedRead(pool, async (client) => {
    await client.query('SET LOCAL enable_bitmapscan=off');
    await client.query('SET LOCAL enable_sort=off');
    const result = await client.query<Locator & { home_applied: boolean; original: string | null }>(
      `SELECT l.store,l.record_key::text,l.role,l.source_transaction_id::text,l.source_position::text,
        l.delivery_position::text,coalesce(h.applied,false) AS home_applied,
        (SELECT transaction_id::text FROM semantic.erasure_original
         WHERE partition_no=$1 AND account_id=$2 ORDER BY position LIMIT 1) AS original
      FROM (VALUES(1)) seed(n)
      LEFT JOIN semantic.erasure_home h ON h.partition_no=$1 AND h.account_id=$2
      LEFT JOIN LATERAL (
        SELECT store,record_key,role,source_transaction_id,source_position,delivery_position
        FROM semantic.erasure_locator WHERE partition_no=$1 AND account_id=$2 AND state='pending'
        ORDER BY priority,store,semantic.erasure_locator.record_key,role LIMIT 1
      ) l ON true`,
      [partition, accountId],
    );
    const { home_applied, original, ...locator } = result.rows[0]!;
    return { applied: home_applied, original, locator: locator.store ? locator : undefined };
  });
}

/** One part of a locked original is expanded before child selection. No payload,
 * account cursor, participant ACK or late resolution can move in this step. */
async function prepareOriginal(
  pool: Pool,
  partition: number,
  accountId: string,
  transactionId: string,
  jobId: string,
  continuation: 'event' | 'workflow',
): Promise<SemanticErasureStep> {
  const result = await runCommand<SemanticErasureStep>(pool, { partition, maintenance: true }, async (tx) => {
    const {
      rows: [expanded],
    } = await tx.query<{ roles: number; bytes: number }>(
      'SELECT roles,bytes FROM semantic.expand_original_roles($1,$2,$3)',
      [partition, transactionId, accountId],
    );
    if (!expanded) return noEffect({ changed: false, localComplete: false, rawKeys: 2, bytes: 0 });
    // Charge both the immutable and live records, and their retirement checks.
    const rawKeys = 4 * expanded.roles + 4;
    if (rawKeys > SEMANTIC_ERASURE_LIMITS.rawKeys || expanded.bytes > SEMANTIC_ERASURE_LIMITS.bytes)
      throw new TypeError('Semantic original role bound exceeded');
    return {
      value: { changed: true, localComplete: false, rawKeys, bytes: expanded.bytes },
      events: continuation === 'event' ? wake(jobId) : event(jobId),
    };
  });
  return result.value;
}

/** Recover a payload commit whose account-home receipt was interrupted, without scanning resolved receipts. */
async function unsettledLocator(pool: Pool, partition: number, accountId: string) {
  const { route } = home(accountId);
  const inbox = (
    await indexedRead(pool, (client) =>
      client.query<Pick<Locator, 'store' | 'record_key' | 'role' | 'delivery_position'>>(
        `SELECT store,record_key::text,role,delivery_position::text FROM semantic.erasure_inbox
    WHERE route=$1 AND account_id=$2 AND source_partition=$3 AND late AND state IN ('pending','minimized')
    ORDER BY store,semantic.erasure_inbox.record_key,role,semantic.erasure_inbox.delivery_position LIMIT 1`,
        [route, accountId, partition],
      ),
    )
  ).rows[0];
  if (!inbox) return;
  const native = (
    await indexedRead(pool, (client) =>
      client.query<Locator & { state: string }>(
        `SELECT store,record_key::text,role,source_transaction_id::text,source_position::text,delivery_position::text,state
    FROM semantic.erasure_locator WHERE partition_no=$1 AND account_id=$2 AND role=$3 AND store=$4 AND record_key=$5`,
        [partition, accountId, inbox.role, inbox.store, inbox.record_key],
      ),
    )
  ).rows[0];
  if (!native) throw new TypeError('Missing unsettled native Semantic locator');
  return { ...native, delivery_position: inbox.delivery_position };
}

function home(accountId: string) {
  const route = routeOf(accountId);
  if (route === null) throw new TypeError('Erasure requires a routed account id');
  return { route, partition: partitionOf(route) };
}
const wake = (jobId: string) => [{ type: SEMANTIC_ERASURE_SCHEDULED, data: { jobId } }];
const event = (jobId?: string) => [
  { type: SEMANTIC_ERASURE_CHECKPOINT, data: jobId ? { jobId } : {} },
];
export { event as semanticErasureProgressEvents };

export async function readSemanticErasure(pool: Pool, accountId: string): Promise<SemanticErasureProgress | null> {
  const { route } = home(accountId);
  const result = await indexedRead(pool, (client) =>
    client.query(
      `SELECT job_id,at::text,state,partition_no,applied,source_protocol,source_version FROM semantic.erasure_progress WHERE route=$1 AND account_id=$2`,
      [route, accountId],
    ),
  );
  const row = result.rows[0];
  return row
    ? {
        jobId: row.job_id,
        at: row.at,
        state: row.state,
        partition: row.partition_no,
        applied: row.applied,
        sourceProtocol: row.source_protocol,
        sourceVersion: row.source_version,
      }
    : null;
}

/** Close the actual account-home participant fence before any local paging or effect inbox discovery. */
export async function beginSemanticErasure(pool: Pool, accountId: string): Promise<void> {
  const { route, partition } = home(accountId);
  await runCommand(pool, { partition, maintenance: true }, async (tx) => {
    const obligation = await tx.query(
      'SELECT at::text,version FROM access.erasure WHERE route=$1 AND account_id=$2 FOR SHARE',
      [route, accountId],
    );
    if (!obligation.rowCount) throw new TypeError('No committed account erasure obligation');
    const prior = await tx.query('SELECT at FROM semantic.erasure_progress WHERE route=$1 AND account_id=$2', [
      route,
      accountId,
    ]);
    if (prior.rowCount) return noEffect(null);
    await tx.query(
      `INSERT INTO semantic.erasure_fence(route,account_id,at) VALUES($1,$2,$3)
      ON CONFLICT(route,account_id) DO UPDATE SET at=EXCLUDED.at`,
      [route, accountId, obligation.rows[0].at],
    );
    const created = await tx.query<{ job_id: string }>(
      'INSERT INTO semantic.erasure_progress(route,account_id,at,source_protocol,source_version) VALUES($1,$2,$3,1,$4) RETURNING job_id',
      [route, accountId, obligation.rows[0].at, obligation.rows[0].version],
    );
    return { value: null, events: wake(created.rows[0]!.job_id) };
  });
}

/** Published eligibility is checked on original local source keys, never on stale projection presence. */
const publicCandidate = `EXISTS (SELECT 1 FROM semantic.subject s WHERE s.route=c.route AND s.subject_id=c.subject_id AND s.visibility='visible')
 AND NOT EXISTS (SELECT 1 FROM semantic.hidden_candidate h WHERE h.route=c.route AND h.subject_id=c.subject_id AND h.candidate_id=c.candidate_id)
 AND NOT EXISTS (SELECT 1 FROM semantic.retraction r WHERE r.route=c.route AND r.subject_id=c.subject_id AND r.candidate_id=c.candidate_id)
 AND NOT EXISTS (SELECT 1 FROM semantic.statement_disclosure d WHERE d.route=c.route AND d.subject_id=c.subject_id AND d.candidate_id=c.candidate_id AND NOT d.disclosed)
 AND EXISTS (SELECT 1 FROM semantic.acceptance_current a WHERE a.route=c.route AND a.subject_id=c.subject_id AND a.candidate_id=c.candidate_id
   AND a.context_id='00000000-0000-8000-8000-000000000000' AND a.verdict='accept')
 AND EXISTS (SELECT 1 FROM semantic.adoption a WHERE a.route=c.route AND a.subject_id=c.subject_id AND a.slot_id=c.slot_id
   AND a.context_id='00000000-0000-8000-8000-000000000000'
   AND NOT EXISTS (SELECT 1 FROM semantic.adoption newer WHERE newer.route=a.route AND newer.subject_id=a.subject_id AND newer.slot_id=a.slot_id AND newer.context_id=a.context_id AND newer.head>a.head)
   AND a.selection @> jsonb_build_array(jsonb_build_object('candidate',c.candidate_id::text)))`;

/** Two exact source points, each released before the receiving native command. No payload leaves either point. */
async function retainProjection(pool: Pool, partition: number, locator: Locator | undefined): Promise<boolean> {
  if (!locator || !['inbound_link', 'outbound_link'].includes(locator.store)) return false;
  const source = locator.store === 'inbound_link' ? 'source_subject_id' : 'subject_id';
  const row = (
    await pool.query(
      `SELECT ${source}::text AS subject,statement_id::text AS candidate
    FROM semantic.${locator.store} WHERE route BETWEEN $1 AND $2 AND erasure_key=$3
    AND present AND context_id='00000000-0000-8000-8000-000000000000'`,
      [partition * 16, partition * 16 + 15, locator.record_key],
    )
  ).rows[0];
  if (!row) return false;
  const result = await pool.query(
    `SELECT 1 FROM semantic.candidate c WHERE c.route=$1 AND c.subject_id=$2 AND c.candidate_id=$3 AND NOT c.erasure_private AND (${publicCandidate})`,
    [routeOf(row.subject), row.subject, row.candidate],
  );
  return !!result.rowCount;
}

async function minimizeProjection(tx: CommandTransaction, partition: number, locator: Locator): Promise<void> {
  const table = locator.store;
  const outbound = table === 'outbound_link';
  await tx.query(
    `WITH removed AS (
    DELETE FROM semantic.${table} WHERE route BETWEEN $1 AND $2 AND erasure_key=$3
    RETURNING route,subject_id,context_id,property,filter_value,present${outbound ? ',relation' : ''}
  )
  UPDATE semantic.${table}_count c SET value=c.value-1 FROM removed r WHERE c.route=r.route
    AND c.subject_id=r.subject_id AND c.property=r.property AND c.filter_value=r.filter_value
    AND r.context_id='00000000-0000-8000-8000-000000000000' AND r.present${outbound ? ' AND r.relation' : ''}`,
    [partition * 16, partition * 16 + 15, locator.record_key],
  );
}

/** One physical record only. No account graph, payload search, cascade or implicit child page. */
async function minimizePayload(
  tx: CommandTransaction,
  partition: number,
  accountId: string,
  locator: Locator,
  retain: boolean,
  nativePresent: boolean,
  events: CommandEvent[],
): Promise<{ defer: boolean; rawKeys: number; bytes: number } | undefined> {
  const { store, record_key: key, role } = locator;
  if (!isKnownErasureStore(store)) throw new TypeError('Unknown Semantic erasure store');
  const proofKeys = identityMappingProofKeys(store);
  if (proofKeys) {
    const ready = nativePresent
      ? await mappingRetentionReady(tx, store, key, locator.source_transaction_id)
      : (await readSemanticSourceDisposition(tx, store, key, locator.source_transaction_id)) === 'removed';
    if (!ready) return { defer: true, rawKeys: proofKeys, bytes: 0 };
  }
  const low = partition * 16;
  const high = low + 15;
  const values = [low, high, key];
  // Acting humans retain no delegation provenance, but do not acquire ownership of an organization's data.
  if (locator.source_transaction_id) {
    await tx.query(
      `INSERT INTO semantic.erasure_shared_custody(partition_no,account_id,role,transaction_id,outbox_position)
      SELECT $1,$2,$3,$4,position FROM semantic.erasure_retained_role_position($1,$4,$5,$6) AS position
      ON CONFLICT ON CONSTRAINT erasure_shared_custody_origin DO NOTHING`,
      [partition, accountId, role, locator.source_transaction_id, locator.source_position, locator.delivery_position],
    );
  }
  if (proofKeys && store !== 'identity_epoch_job') return { defer: false, rawKeys: proofKeys, bytes: 0 };
  if (role === 'acting-human' && store !== 'write_basis' && store !== 'context_directory_entry') return;
  if (store === 'record_source_set' || store === 'record_source_set_member') return;
  if (store === 'write_basis') {
    const original = await tx.query(
      `SELECT p.transaction_id, $3 <> 'acting-human' AND EXISTS (
         SELECT FROM editorial.write_basis b WHERE (b.partition_no,b.transaction_id)=(p.partition_no,p.transaction_id)
           AND b.principal_kind='account' AND b.principal_id=$4
           AND NOT core.subject_cleanup_allowed_v1(b.partition_no,b.epoch,b.position,'command')
       ) AS held FROM semantic.erasure_provenance p WHERE p.partition_no=$1 AND p.record_key=$2`,
      [partition, key, role, accountId],
    );
    if (!original.rowCount) return;
    if (original.rows[0].held) return { defer: true, rawKeys: 1, bytes: 0 };
    const transactionId = original.rows[0].transaction_id;
    if (role === 'acting-human') {
      await tx.query(
        "UPDATE editorial.write_basis SET requested_by=NULL WHERE partition_no=$1 AND transaction_id=$2 AND split_part(requested_by,':',4)=$3",
        [partition, transactionId, accountId],
      );
    } else {
      // No false anonymous principal is written. Source IDs survive in the owned provenance tombstone.
      await tx.query(
        'UPDATE semantic.erasure_provenance SET minimized=true WHERE partition_no=$1 AND transaction_id=$2',
        [partition, transactionId],
      );
      await tx.query(
        "DELETE FROM editorial.write_basis WHERE partition_no=$1 AND transaction_id=$2 AND principal_kind='account' AND principal_id=$3",
        [partition, transactionId, accountId],
      );
    }
    return;
  }
  if (store === 'zone') {
    const found = await tx.query<{ route: number; zone_id: string }>(
      // A moderator or delegated actor can be the latest editor of another
      // owner's Zone. Only its primary owner may trigger the terminal branch.
      `SELECT route, zone_id FROM zones.zone
       WHERE route BETWEEN $1 AND $2 AND erasure_key=$3 AND owner_id=$4 FOR UPDATE`,
      [...values, accountId],
    );
    if (!found.rowCount) return;
    const command = currentCommand(tx);
    const outcome = await minimizeAccountErasureZone(tx, {
      route: found.rows[0]!.route,
      id: found.rows[0]!.zone_id,
      accountId,
      at: authoritativeTimeValue(command.time),
      transactionId: command.transactionId,
      limit: 32,
      pages: 2,
    });
    // At most two grant pages plus their lookahead, leaving room for the
    // parent, cursor, branch evidence and locator within a single step.
    return { defer: outcome !== 'minimized', rawKeys: 67, bytes: 0 };
  }
  const where = 'route BETWEEN $1 AND $2 AND erasure_key=$3';
  if (store === 'candidate') {
    // Discard this account's private directory entry even when public attribution is retained.
    const candidate = (
      await tx.query(
        `WITH candidate AS MATERIALIZED (
          SELECT route,subject_id,candidate_id,slot_id FROM semantic.candidate WHERE ${where}
        ), cleared AS (
          DELETE FROM semantic.withdrawn_proposal located USING candidate
          WHERE located.route=candidate.route AND located.subject_id=candidate.subject_id
            AND located.candidate_id=candidate.candidate_id AND located.account_id=$4
        ) SELECT * FROM candidate`,
        [...values, accountId],
      )
    ).rows[0];
    if (!candidate) return;
    const nativeKey = [candidate.route, candidate.subject_id, candidate.candidate_id, candidate.slot_id];
    // Resolve the native candidate and slot prefix before reading current publication eligibility.
    const eligible = await tx.query(
      `SELECT 1 FROM semantic.candidate c WHERE c.route=$1 AND c.subject_id=$2 AND c.candidate_id=$3
        AND c.slot_id=$4 AND (${publicCandidate})`,
      nativeKey,
    );
    if (eligible.rowCount) return;
    await minimizeSemanticRecordPayload(tx, 'candidate', {
      low: candidate.route,
      high: candidate.route,
      recordKey: key,
    });
  } else if (store === 'fact') {
    // Historical values are removed; a private latest slot keeps an empty retract marker so older values cannot reappear.
    const removed = await tx.query(
      `DELETE FROM semantic.fact f WHERE ${erasureRecordPredicate('fact')} AND EXISTS
      (SELECT 1 FROM semantic.fact newer WHERE newer.route=f.route AND newer.subject_id=f.subject_id AND newer.slot_id=f.slot_id AND newer.log_seq>f.log_seq)`,
      [partition, key],
    );
    const retracted = await tx.query(
      `WITH changed AS (
      UPDATE semantic.fact f SET body='{}',operation='retract',release=NULL WHERE ${erasureRecordPredicate('fact')} AND f.operation='assert' AND (
       NOT EXISTS(SELECT 1 FROM semantic.subject s WHERE s.route=f.route AND s.subject_id=f.subject_id AND s.visibility='visible')
       OR EXISTS(SELECT 1 FROM semantic.statement_disclosure d WHERE d.route=f.route AND d.subject_id=f.subject_id AND d.candidate_id=f.statement_id AND NOT d.disclosed)
       OR EXISTS(SELECT 1 FROM semantic.retraction r WHERE r.route=f.route AND r.subject_id=f.subject_id AND r.candidate_id=f.statement_id)
       OR EXISTS(SELECT 1 FROM semantic.account_agent_subject a WHERE a.account_route=f.route AND a.agent_id=f.subject_id AND a.account_id=$3))
      RETURNING route,subject_id)
      UPDATE semantic.subject s SET current_facts=greatest(0,current_facts-1) FROM changed c WHERE s.route=c.route AND s.subject_id=c.subject_id`,
      [partition, key, accountId],
    );
    // Fact triggers can change the canonical name, and retraction also updates the Subject.
    if (removed.rowCount || retracted.rowCount)
      events.push(...(await canonicalGenerationAnnouncement(tx, partition, true)));
  } else if (store === 'revision') {
    await minimizeSemanticRecordPayload(tx, 'revision', { low, high, recordKey: key });
  } else if (store === 'moderation') {
    await minimizeSemanticRecordPayload(tx, 'moderation', { low, high, recordKey: key });
  } else if (store === 'context') {
    const context = (
      await tx.query(
        `SELECT route,context_id FROM semantic.context WHERE ${where} AND kind='community'
      AND NOT EXISTS(SELECT 1 FROM access.resource_role_grant g JOIN access.account account
        ON account.route=((get_byte(uuid_send(g.subject_id),10)*256)+get_byte(uuid_send(g.subject_id),11))
        AND account.account_id=g.subject_id AND account.state='active' AND NOT account.authn_fenced
        WHERE g.route=context.route AND g.resource_id=context.context_id AND g.grant_role='semantic.context.owner'
        AND g.subject_kind='identity' AND g.subject_id<>$4 AND g.valid @> statement_timestamp())`,
        [...values, accountId],
      )
    ).rows[0];
    if (!context) return;
    // Ownership transfer need not rewrite immutable bodies. The exact resource locator leads to one indexed
    // physical child per step, so inherited private bodies are not mistaken for another author's archive.
    // The parent remains pending until every child prefix is empty; deletion itself is the durable child cursor.
    for (const childStore of ['context_extension_activation', 'release_composite', 'context_extension']) {
      const composite = childStore === 'release_composite';
      const route = composite ? 'extension_route' : 'route';
      const id = composite ? 'extension_context_id' : 'context_id';
      const source = composite
        ? `(SELECT e.recorded_transaction_id FROM semantic.context_extension e
        WHERE e.route=r.extension_route AND e.context_id=r.extension_context_id AND e.digest=r.extension_digest)`
        : 'recorded_transaction_id';
      const child = (
        await tx.query(
          `SELECT erasure_key::text,${source} AS transaction_id FROM semantic.${childStore} r
        WHERE ${route}=$1 AND ${id}=$2 ORDER BY ${composite ? 'extension_digest,digest' : childStore === 'context_extension' ? 'digest' : 'head'} LIMIT 1`,
          [context.route, context.context_id],
        )
      ).rows[0];
      if (!child) continue;
      const bytes = Buffer.byteLength(JSON.stringify(child));
      if (bytes > SEMANTIC_ERASURE_LIMITS.locatorBytes)
        throw new TypeError('Semantic child locator byte bound exceeded');
      if (child.transaction_id)
        await tx.query(
          `INSERT INTO semantic.erasure_shared_custody(partition_no,account_id,role,transaction_id,outbox_position)
        SELECT $1,$2,$3,$4,position FROM editorial.write_basis WHERE partition_no=$1 AND transaction_id=$4 ON CONFLICT DO NOTHING`,
          [partition, accountId, role, child.transaction_id],
        );
      await tx.query(
        `DELETE FROM semantic.${childStore} WHERE ${route}=$1 AND erasure_key=$2
        AND semantic.erasure_mutation_allowed('context',$1,$3)`,
        [context.route, child.erasure_key, key],
      );
      recordSemanticSourceDisposition(tx, childStore, child.erasure_key, 'removed');
      return { defer: true, rawKeys: 1, bytes };
    }
    await tx.query(
      `UPDATE semantic.context SET labels='{}',settings_id=NULL,settings_release=NULL,defaults='{}' WHERE ${where} AND kind='community'`,
      values,
    );
  } else if (store === 'retraction') {
    await minimizeSemanticRecordPayload(tx, 'retraction', { low, high, recordKey: key });
  } else if (store === 'statement_disclosure') {
    // Consent state cannot be retained as a new, publishable assertion after the account's T.
    await tx.query(
      `UPDATE semantic.statement_disclosure SET account_id=NULL,disclosed=false,target_order_key='',source_order_key='' WHERE ${where}`,
      values,
    );
  } else if (store === 'provider_review_queue_key') {
    await tx.query(`DELETE FROM semantic.provider_review_queue_key WHERE ${where}`, values);
  } else if (store === 'context_directory_entry') {
    // Retain only the technical repair coordinate. A surviving owner's native Source may later prove
    // its metadata nonpersonal; until then the directory reports preparing rather than false absence.
    await tx.query(
      `UPDATE semantic.context_directory_entry SET search_key='',refresh_pending=true WHERE ${where}`,
      values,
    );
  } else if (store === 'provider_review_queue_entry') {
    await tx.query(`DELETE FROM semantic.provider_review_queue_entry WHERE ${where}`, values);
  } else if (store === 'source_candidate' || store === 'external_claim') {
    await tx.query(`DELETE FROM semantic.${store} WHERE ${where}`, values);
  } else if (['context_extension_activation', 'release_composite', 'context_extension'].includes(store)) {
    const composite = store === 'release_composite';
    const contextRoute = composite ? 'r.extension_route' : 'r.route';
    const contextId = composite ? 'r.extension_context_id' : 'r.context_id';
    const digest = composite ? 'r.extension_digest' : 'r.digest';
    // Only the current published extension of Global or a surviving community is eligible. Older bodies
    // and their composed copies are children of the local erasure obligation, even beneath a public Context.
    const eligible = await tx.query(
      `SELECT 1 FROM semantic.${store} r WHERE ${contextRoute} BETWEEN $1 AND $2 AND r.erasure_key=$3
      AND EXISTS (SELECT 1 FROM semantic.context_extension_activation a WHERE a.route=${contextRoute}
        AND a.context_id=${contextId} AND a.digest=${digest}
        AND NOT EXISTS (SELECT 1 FROM semantic.context_extension_activation newer
          WHERE newer.route=a.route AND newer.context_id=a.context_id AND newer.head>a.head))
      AND (${contextId}='00000000-0000-8000-8000-000000000000' OR EXISTS (
        SELECT 1 FROM access.resource_role_grant g JOIN access.account account
          ON account.route=((get_byte(uuid_send(g.subject_id),10)*256)+get_byte(uuid_send(g.subject_id),11))
          AND account.account_id=g.subject_id AND account.state='active' AND NOT account.authn_fenced
        WHERE g.route=${contextRoute} AND g.resource_id=${contextId} AND g.subject_kind='identity'
          AND g.grant_role='semantic.context.owner' AND g.subject_id<>$4 AND g.valid @> statement_timestamp()))`,
      [...values, accountId],
    );
    if (eligible.rowCount) return;
    if (store === 'context_extension') {
      // Children are sought through their owning native prefix, independently of unrelated extensions.
      const child = await tx.query(
        `SELECT 1 FROM semantic.context_extension e WHERE ${where} AND (
        EXISTS(SELECT 1 FROM semantic.context_extension_activation a WHERE a.route=e.route AND a.context_id=e.context_id AND a.digest=e.digest)
        OR EXISTS(SELECT 1 FROM semantic.release_composite c WHERE c.extension_route=e.route AND c.extension_context_id=e.context_id AND c.extension_digest=e.digest))`,
        values,
      );
      if (child.rowCount) throw new TypeError('Context extension erasure still has a native child');
    }
    await tx.query(
      `DELETE FROM semantic.${store} WHERE ${composite ? 'extension_route BETWEEN $1 AND $2 AND erasure_key=$3' : where}`,
      values,
    );
  } else if (store === 'account_agent_moved_link') {
    await tx.query(`DELETE FROM semantic.account_agent_moved_link WHERE ${where}`, values);
  } else if (store === 'account_agent_subject') {
    const backlink = (
      await tx.query<{ subject_id: string; verified: boolean; receipt_id: string | null }>(
        `SELECT subject_id,verified,receipt_id FROM semantic.account_agent_subject WHERE ${where} FOR UPDATE`,
        values,
      )
    ).rows[0];
    // The same record can have both subject and actor obligations. Retain the
    // row lock and close each locator, without reopening an already cleared link.
    if (!backlink || (!backlink.verified && backlink.receipt_id === null)) return;
    await admitIdentityTerminalCapture(tx, [backlink.subject_id]);
    await tx.query(`UPDATE semantic.account_agent_subject SET verified=false,receipt_id=NULL WHERE ${where}`, values);
    // The backlink trigger advances the source head. Its worker wake must commit with this mutation.
    events.push({ type: IDENTITY_EPOCH_BOOTSTRAP_SCHEDULED, data: { partition } });
  } else if (store === 'acceptance' || store === 'acceptance_current') {
    if (store === 'acceptance') {
      const child = (
        await tx.query(
          `SELECT pointer.erasure_key::text FROM semantic.acceptance a
          JOIN semantic.acceptance_current pointer USING(route,subject_id,context_id,candidate_id,head)
          WHERE a.route BETWEEN $1 AND $2 AND a.erasure_key=$3 AND EXISTS
          (SELECT 1 FROM semantic.candidate c WHERE c.route=a.route AND c.subject_id=a.subject_id
            AND c.candidate_id=a.candidate_id AND NOT (${publicCandidate}))`,
          values,
        )
      ).rows[0];
      if (child) return { defer: true, rawKeys: 1, bytes: Buffer.byteLength(JSON.stringify(child)) };
    }
    await tx.query(
      `DELETE FROM semantic.${store} a WHERE ${where} AND EXISTS
      (SELECT 1 FROM semantic.candidate c WHERE c.route=a.route AND c.subject_id=a.subject_id AND c.candidate_id=a.candidate_id AND NOT (${publicCandidate}))`,
      values,
    );
  } else if (store === 'adoption') {
    await tx.query(
      `UPDATE semantic.adoption a SET selection='[]',mode='suppress' WHERE ${where}
      AND (a.context_id<>'00000000-0000-8000-8000-000000000000' OR NOT EXISTS
      (SELECT 1 FROM semantic.subject s WHERE s.route=a.route AND s.subject_id=a.subject_id AND s.visibility='visible'))`,
      values,
    );
  } else if (store.startsWith('identity_epoch_prearm_')) {
    // Private Source locators cannot be minimized while an exported/unknown delivery can still resolve them.
    if (store === 'identity_epoch_prearm_page' || store === 'identity_epoch_prearm_inverse') {
      const held = await tx.query(
        store === 'identity_epoch_prearm_page'
          ? `SELECT 1 FROM semantic.identity_epoch_prearm_page p
           JOIN semantic.identity_epoch_prearm_directory d USING(partition_no,job_id,generation)
           WHERE p.partition_no=$1 AND p.erasure_key=$2 AND NOT d.released`
          : `SELECT 1 FROM semantic.identity_epoch_prearm_inverse i
           JOIN semantic.identity_epoch_prearm_bridge b USING(partition_no,generation)
           WHERE i.partition_no=$1 AND i.erasure_key=$2 AND b.job_id IS NOT NULL`,
        [partition, key],
      );
      if (held.rowCount) return { defer: true, rawKeys: held.rowCount, bytes: 0 };
      await tx.query(
        `UPDATE semantic.${store} SET scope='{}',capture_id=''
        WHERE partition_no=$1 AND erasure_key=$2 AND scope IS NOT NULL`,
        [partition, key],
      );
    }
  } else if (store === 'identity_epoch_job') {
    await tx.query(
      `UPDATE semantic.identity_epoch_job SET receipt='{"kind":"erased"}',receipt_key='erased:'||job_id::text,
      intent=intent-'verificationReceipt' WHERE partition_no=$1 AND erasure_key=$2 AND receipt->>'kind'='subject.merge'`,
      [partition, key],
    );
    return { defer: false, rawKeys: proofKeys, bytes: 0 };
  } else if (store === 'outbound_link' || store === 'inbound_link') {
    if (!retain) await minimizeProjection(tx, partition, locator);
  }

  // Communal subjects/releases, selected verdicts and native identity proof skeletons retain their IDs.
  // Their personal source and attribution are separate child locators and are minimized first.
}

/** A disappeared record is never evidence. Reuse only an actual earlier owner deletion receipt;
 * otherwise leave the native locator pending. Duplicate historical roles can share that exact receipt.
 */
async function minimize(
  tx: CommandTransaction,
  partition: number,
  accountId: string,
  locator: Locator,
  retain: boolean,
  events: CommandEvent[],
): Promise<{ defer: boolean; rawKeys: number; bytes: number } | undefined> {
  const { store, record_key: key } = locator;
  if (!isKnownErasureStore(store)) throw new TypeError('Unknown Semantic erasure store');
  // This source has accepted only a retention obligation, not an exhaustive native terminal
  // discharge/undo transfer. Keep both its personal locators and the account family pending.
  if (store === 'identity_epoch_source_consumer_custody' || store === 'identity_epoch_source_consumer_terminal')
    return { defer: true, rawKeys: 1, bytes: 0 };
  const table =
    store === 'zone' ? 'zones.zone' : store === 'write_basis' ? 'semantic.erasure_provenance' : `semantic.${store}`;
  const nativeKey = erasureRecordPredicate(store);
  const exists = async () => {
    if (store === 'record_source_set_member')
      return (await readSourceMemberVersion(tx, key, locator.source_transaction_id)) !== null;
    return (await tx.query(`SELECT 1 FROM ${table} WHERE ${nativeKey}`, [partition, key])).rowCount === 1;
  };
  const nativePresent = await exists();
  if (!nativePresent) {
    const removed = await tx.query(
      `SELECT 1 FROM semantic.erasure_source_disposition WHERE partition_no=$1 AND store=$2 AND record_key=$3 AND disposition='removed'`,
      [partition, store, key],
    );
    if (!removed.rowCount) return { defer: true, rawKeys: 1, bytes: 0 };
  }
  const result = await minimizePayload(tx, partition, accountId, locator, retain, nativePresent, events);
  // An earlier native removal is already the receipt. Replacing it with
  // this cleanup commit would discard the actual released mapping proof.
  if (!result?.defer && nativePresent)
    recordSemanticSourceDisposition(
      tx,
      store,
      key,
      (await exists()) ? 'retained-nonpersonal' : 'removed',
      locator.source_transaction_id,
    );
  return result;
}

/** Revalidate one sealed historical role after a surviving owner changed its native row.
 * Reuses the actual local minimizer; it neither enrolls roles nor advances account discovery.
 */
export async function refreshSemanticErasureSourceRecord(
  pool: Pool,
  accountId: string,
  partition: number,
  key: Readonly<{ store: string; recordKey: string; role: string; deliveryPosition: string; originKey?: string }>,
): Promise<void> {
  const locator = await indexedRead(
    pool,
    async (tx) =>
      (
        await tx.query<Locator>(
          key.originKey === undefined
            ? `SELECT store,record_key::text,role,source_transaction_id::text,source_position::text,delivery_position::text
               FROM semantic.erasure_locator WHERE partition_no=$1 AND account_id=$2 AND store=$3 AND record_key=$4 AND role=$5`
            : `SELECT store,record_key::text,role,source_transaction_id::text,source_position::text,delivery_position::text
               FROM semantic.erasure_source_record WHERE partition_no=$1 AND account_id=$2 AND store=$3 AND record_key=$4 AND role=$5
                 AND delivery_position=$6 AND origin_key=$7`,
          key.originKey === undefined
            ? [partition, accountId, key.store, key.recordKey, key.role]
            : [partition, accountId, key.store, key.recordKey, key.role, key.deliveryPosition, key.originKey],
        )
      ).rows[0],
  );
  if (!locator) return;
  const retain = await retainProjection(pool, partition, locator);
  await runIdentityTerminalCommand(pool, { partition, ...platform }, async (tx) => {
    const seal = await tx.query(
      'SELECT 1 FROM semantic.erasure_source_seal WHERE partition_no=$1 AND account_id=$2 FOR SHARE',
      [partition, accountId],
    );
    if (!seal.rowCount) return noEffect(null);
    // The Context directory asks for a physical-row refresh without transferring
    // Source custody. Source traversal always supplies its exact immutable origin.
    if (key.originKey !== undefined) {
      const origin = await tx.query(
        `SELECT 1 FROM semantic.erasure_source_record WHERE partition_no=$1 AND account_id=$2 AND store=$3
          AND record_key=$4 AND role=$5 AND delivery_position=$6 AND origin_key=$7
          AND source_transaction_id IS NOT DISTINCT FROM $8::uuid AND source_position IS NOT DISTINCT FROM $9::bigint FOR SHARE`,
        [
          partition,
          accountId,
          key.store,
          key.recordKey,
          key.role,
          key.deliveryPosition,
          key.originKey,
          locator.source_transaction_id,
          locator.source_position,
        ],
      );
      if (origin.rowCount !== 1) return noEffect(null);
    }
    await tx.query(
      "SELECT set_config('semantic.erasure_cleanup','on',true),set_config('semantic.erasure_account',$1,true)",
      [accountId],
    );
    await tx.query("UPDATE semantic.erasure_home SET state='local' WHERE partition_no=$1 AND account_id=$2", [
      partition,
      accountId,
    ]);
    await tx.query(
      "UPDATE semantic.erasure_locator SET state='pending' WHERE partition_no=$1 AND account_id=$2 AND store=$3 AND record_key=$4 AND role=$5",
      [partition, accountId, locator.store, locator.record_key, locator.role],
    );
    const events: CommandEvent[] = event();
    const child = await minimize(tx, partition, accountId, locator, retain, events);
    if (!child?.defer) {
      await tx.query(
        "UPDATE semantic.erasure_locator SET state='minimized' WHERE partition_no=$1 AND account_id=$2 AND store=$3 AND record_key=$4 AND role=$5",
        [partition, accountId, locator.store, locator.record_key, locator.role],
      );
      await tx.query("UPDATE semantic.erasure_home SET state='complete' WHERE partition_no=$1 AND account_id=$2", [
        partition,
        accountId,
      ]);
    }
    return { value: null, events };
  });
}

/** Expand one part of an original or process two locator keys and one inherited child, including rejected records.
 * A workflow finding an empty Source prefix can settle several independent empty homes in order.
 * The owning mutation and local checkpoint commit together. No connection crosses a home or service call.
 */
export async function stepSemanticErasure(
  pool: Pool,
  accountId: string,
  continuation: 'event' | 'workflow' = 'event',
): Promise<SemanticErasureStep> {
  if (continuation !== 'event' && continuation !== 'workflow') throw new TypeError('Invalid Semantic continuation');
  const progress = await readSemanticErasure(pool, accountId);
  if (!progress) throw new TypeError('Semantic erasure has not begun');
  if (progress.state === 'pending-shared-custody') return { changed: false, localComplete: true, rawKeys: 0, bytes: 0 };
  const partition = progress.partition;
  if (partition === 0) {
    const removed = await runCommand(pool, { partition: home(accountId).partition, maintenance: true }, async (tx) => {
      const count = await eraseBookCardPublicationPage(tx, accountId);
      if (!count) return noEffect(0);
      // A publication can be the only applicable copy. Its removal and the
      // permanent account proof must survive a lost reply to this command.
      const { route } = home(accountId);
      const recorded = await tx.query(
        'UPDATE semantic.erasure_progress SET applied=true WHERE route=$1 AND account_id=$2 AND job_id=$3',
        [route, accountId, progress.jobId],
      );
      if (recorded.rowCount !== 1) throw new Error('Missing publication erasure obligation');
      return { value: count, events: continuation === 'workflow' ? event(progress.jobId) : wake(progress.jobId) };
    });
    if (removed.value) return { changed: true, localComplete: false, rawKeys: removed.value, bytes: 0 };
  }
  const unsettled = await unsettledLocator(pool, partition, accountId);
  const recoveredBytes = unsettled ? Buffer.byteLength(JSON.stringify(unsettled)) : 0;
  if (recoveredBytes > SEMANTIC_ERASURE_LIMITS.locatorBytes)
    throw new TypeError('Semantic locator byte bound exceeded');
  if (unsettled?.state === 'minimized') {
    await settleLocatorObligation(pool, partition, accountId, unsettled, continuation === 'event');
    return { changed: true, localComplete: false, rawKeys: 1, bytes: recoveredBytes };
  }
  const inspected = await inspectHome(pool, partition, accountId);
  if (inspected.original) return prepareOriginal(pool, partition, accountId, inspected.original, progress.jobId, continuation);
  const probe = inspected.locator;
  if (!probe && !unsettled) return advanceEmptyHome(pool, accountId, progress, inspected.applied, continuation);
  // Local discovery can outrun the source relay. Commit this exact child's late obligation before its payload.
  if (probe) await recordLocatorObligations(pool, partition, accountId, [probe]);
  const retain = await retainProjection(pool, partition, probe);
  const result = await runIdentityTerminalCommand(pool, { partition, ...platform }, async (tx) => {
    await tx.query('SET LOCAL enable_seqscan=off');
    await tx.query('SET LOCAL enable_bitmapscan=off');
    await tx.query('SET LOCAL enable_sort=off');
    await tx.query(
      "SELECT set_config('semantic.erasure_cleanup','on',true),set_config('semantic.erasure_account',$1,true)",
      [accountId],
    );
    await tx.query(
      `INSERT INTO semantic.erasure_home(partition_no,account_id,at) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,
      [partition, accountId, progress.at],
    );
    const gate = await tx.query(
      `SELECT state,applied FROM semantic.erasure_home WHERE partition_no=$1 AND account_id=$2 FOR UPDATE`,
      [partition, accountId],
    );
    if (
      (
        await tx.query('SELECT FROM semantic.erasure_original WHERE partition_no=$1 AND account_id=$2 LIMIT 1', [
          partition,
          accountId,
        ])
      ).rowCount
    )
      return noEffect({ empty: false, applied: gate.rows[0].applied as boolean, rawKeys: 2, bytes: 0 });
    if (gate.rows[0].state === 'complete')
      return noEffect({
        empty: true,
        applied: gate.rows[0].applied as boolean,
        rawKeys: 0,
        bytes: 0,
      });
    const page = await tx.query<Locator>(
      `SELECT store,record_key::text,role,source_transaction_id::text,source_position::text,delivery_position::text
      FROM semantic.erasure_locator WHERE partition_no=$1 AND account_id=$2 AND state='pending'
      ORDER BY priority,store,semantic.erasure_locator.record_key,role LIMIT 1 FOR UPDATE`,
      [partition, accountId],
    );
    const locator = page.rows[0];
    if (!locator) {
      if (progress.sourceProtocol === 1 && (await identityWriterPending(tx, partition, accountId)))
        return noEffect({ empty: false, applied: gate.rows[0].applied as boolean, rawKeys: 4, bytes: 0, blocked: true });
      if (progress.sourceProtocol === 1)
        await tx.query(
          `INSERT INTO semantic.erasure_source_seal(partition_no,account_id,version,at)
           VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
          [partition, accountId, progress.sourceVersion, progress.at],
        );
      await tx.query("UPDATE semantic.erasure_home SET state='complete' WHERE partition_no=$1 AND account_id=$2", [
        partition,
        accountId,
      ]);
      return {
        value: {
          empty: true,
          applied: gate.rows[0].applied as boolean,
          rawKeys: 0,
          bytes: 0,
        },
        events: event(progress.jobId),
      };
    }
    const bytes = Buffer.byteLength(JSON.stringify(locator));
    if (bytes > SEMANTIC_ERASURE_LIMITS.locatorBytes) throw new TypeError('Semantic locator byte bound exceeded');
    if (
      !probe ||
      probe.store !== locator.store ||
      probe.record_key !== locator.record_key ||
      probe.role !== locator.role ||
      probe.delivery_position !== locator.delivery_position
    )
      return noEffect({
        empty: false,
        applied: gate.rows[0].applied as boolean,
        rawKeys: 1,
        bytes,
      });
    const events: CommandEvent[] = event(progress.jobId);
    const child = await minimize(tx, partition, accountId, locator, retain, events);
    // Waiting for a mapping release or undo transfer cannot make progress
    // by issuing the identical marker again. Preserve this exact cursor.
    if (
      child?.defer &&
      (identityMappingProofKeys(locator.store) || locator.store.startsWith('identity_epoch_source_consumer_'))
    )
      return noEffect({
        empty: false,
        applied: gate.rows[0].applied as boolean,
        rawKeys: 1 + child.rawKeys,
        bytes: bytes + child.bytes,
        blocked: true,
      });
    if (!child?.defer)
      await tx.query(
        `UPDATE semantic.erasure_locator SET state='minimized'
      WHERE partition_no=$1 AND account_id=$2 AND role=$3 AND store=$4 AND record_key=$5`,
        [partition, accountId, locator.role, locator.store, locator.record_key],
      );
    await tx.query('UPDATE semantic.erasure_home SET applied=true WHERE partition_no=$1 AND account_id=$2', [
      partition,
      accountId,
    ]);
    return {
      value: {
        empty: false,
        applied: true,
        settle: !child?.defer,
        rawKeys: 1 + (child?.rawKeys ?? 0),
        bytes: bytes + (child?.bytes ?? 0),
      },
      events,
    };
  });
  if ('blocked' in result.value && result.value.blocked)
    return { changed: false, localComplete: false, rawKeys: result.value.rawKeys, bytes: result.value.bytes };
  if ('settle' in result.value && result.value.settle && probe)
    await settleLocatorObligation(pool, partition, accountId, probe);
  await advanceLocalProgress(
    pool,
    accountId,
    partition,
    partition + (result.value.empty ? 1 : 0),
    result.value.applied,
    continuation,
  );
  return {
    changed: true,
    localComplete: result.value.empty && partition === 4095,
    rawKeys: result.value.rawKeys + (unsettled ? 1 : 0),
    bytes: result.value.bytes + recoveredBytes,
  };
}

async function advanceLocalProgress(
  pool: Pool,
  accountId: string,
  from: number,
  to: number,
  applied: boolean,
  continuation: 'event' | 'workflow',
  sealed?: SemanticErasureProgress,
) {
  const { route, partition: accountHome } = home(accountId);
  const advanced = await runCommand(pool, { partition: accountHome, maintenance: true }, async (tx) => {
    await tx.query('SET LOCAL enable_seqscan=off');
    await tx.query('SET LOCAL enable_bitmapscan=off');
    const current = await tx.query(
      'SELECT job_id,partition_no,applied,at::text,source_protocol,source_version,state FROM semantic.erasure_progress WHERE route=$1 AND account_id=$2 FOR UPDATE',
      [route, accountId],
    );
    if (current.rows[0].partition_no !== from) return noEffect(false);
    const jobId = current.rows[0].job_id;
    if (sealed) {
      const basis = current.rows[0];
      if (
        basis.at !== sealed.at ||
        basis.source_protocol !== 1 ||
        basis.source_version !== sealed.sourceVersion ||
        basis.state !== 'local'
      )
        return noEffect(false);
      // A previously minimized payload can still owe its account-home receipt.
      // Recheck while owning the cursor. Losing the race leaves every seal replayable.
      const pending = await tx.query(
        `SELECT 1 FROM semantic.erasure_inbox WHERE route=$1 AND account_id=$2
         AND source_partition >= $3 AND source_partition < $4 AND late AND state IN ('pending','minimized')
         ORDER BY source_partition,store,record_key,role,delivery_position LIMIT 1`,
        [route, accountId, from, to],
      );
      if (pending.rowCount) return noEffect(false);
    }

    await tx.query(
      `UPDATE semantic.erasure_progress SET applied=applied OR $3,
      partition_no=partition_no+$4,state=CASE WHEN partition_no+$4=4096 THEN 'pending-shared-custody' ELSE state END
      WHERE route=$1 AND account_id=$2`,
      [route, accountId, applied, to - from],
    );
    return {
      value: true,
      events: to === 4096 || continuation === 'workflow' ? event(jobId) : wake(jobId),
    };
  });
  return advanced.value;
}

/** A source can still append immutable consumer custody for a subject,
 * requester or decider after the account barrier. Its own committed transition
 * removes exactly those role obligations. Closing admission earlier prevents
 * the consumer from ever recording its terminal proof. */
async function identityWriterPending(tx: CommandTransaction, partition: number, accountId: string) {
  const writers = await tx.query(
    `SELECT 1 WHERE
      EXISTS (SELECT FROM access.agent_identity_intent
              WHERE account_id=$2 AND route BETWEEN $1*16 AND $1*16+15 AND NOT minimized LIMIT 1 FOR SHARE)
      OR EXISTS (SELECT FROM access.agent_identity_intent
                 WHERE requested_by=$2 AND route BETWEEN $1*16 AND $1*16+15 LIMIT 1 FOR SHARE)
      OR EXISTS (SELECT FROM access.agent_identity_intent
                 WHERE decided_by=$2 AND route BETWEEN $1*16 AND $1*16+15 LIMIT 1 FOR SHARE)`,
    [partition, accountId],
  );
  return writers.rowCount !== 0;
}

/** Each seal and its optional EOF still commit in their actual Source home.
 * The next transaction starts after that connection has been released. */
async function sealEmptyHome(
  pool: Pool,
  accountId: string,
  progress: SemanticErasureProgress,
  partition: number,
  applied: boolean,
) {
  // Every examined empty home closes actual late-role admission before the account cursor moves.
  const sealed = await runCommand<boolean | null>(pool, { partition, ...platform }, async (tx) => {
    await tx.query('SET LOCAL enable_seqscan=off');
    const pending = await tx.query(
      `SELECT 1 WHERE EXISTS (SELECT FROM semantic.erasure_original WHERE partition_no=$1 AND account_id=$2)
           OR EXISTS (SELECT 1 FROM semantic.erasure_locator WHERE partition_no=$1 AND account_id=$2 AND state='pending'
             ORDER BY priority,store,record_key,role LIMIT 1 FOR UPDATE)`,
      [partition, accountId],
    );
    if (pending.rowCount || (progress.sourceProtocol === 1 && (await identityWriterPending(tx, partition, accountId))))
      return noEffect<boolean | null>(null);
    if (progress.sourceProtocol === 1) {
      const seal = await tx.query(
        `INSERT INTO semantic.erasure_source_seal(partition_no,account_id,version,at)
           VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
        [partition, accountId, progress.sourceVersion, progress.at],
      );
      // Retain EOF in the sealing command only for a genuinely empty role directory.
      // Both Source cursors can resolve this hold independently in its owning home.
      if (!seal.rowCount) {
        const retained = await tx.query(
          `SELECT 1 FROM semantic.erasure_source_seal
             WHERE partition_no=$1 AND account_id=$2 AND version=$3 AND at=$4 FOR SHARE`,
          [partition, accountId, progress.sourceVersion, progress.at],
        );
        if (!retained.rowCount) throw new TypeError('Semantic Source seal does not match the local barrier');
      } else {
        registerCommandCallback(tx, async (transactionId) => {
          const held = await tx.query(
            `INSERT INTO semantic.erasure_source_hold
                 (partition_no,id,account_id,version,at,store,record_key,role,delivery_position,transaction_id,origin_key)
               SELECT $1,$2,$2,$3,$4,'',0,'',0,$5,''
               WHERE NOT EXISTS (SELECT 1 FROM semantic.erasure_source_record WHERE partition_no=$1 AND account_id=$2)
               ON CONFLICT DO NOTHING`,
            [partition, accountId, progress.sourceVersion, progress.at, transactionId],
          );
          if (held.rowCount) await recordSemanticSourceCommit(tx, transactionId);
        });
      }
    }
    const completed = await tx.query<{ applied: boolean }>(
      `INSERT INTO semantic.erasure_home(partition_no,account_id,at,state,applied)
          VALUES($1,$2,$3,'complete',$4) ON CONFLICT(partition_no,account_id)
          DO UPDATE SET state='complete',applied=semantic.erasure_home.applied OR EXCLUDED.applied
          WHERE semantic.erasure_home.at=EXCLUDED.at RETURNING applied`,
      [partition, accountId, progress.at, applied],
    );
    if (!completed.rowCount) throw new TypeError('Semantic cleanup home does not match the local barrier');
    return { value: completed.rows[0]!.applied, events: event(progress.jobId) };
  });
  return sealed.value;
}

/** Reuse the durable cursor only for a contiguous, independently sealed prefix.
 * The first positive probe, original or outstanding late receipt stays at the head.
 * Each tried home charges the two admission probes, three identity role probes, seal, Source record probe,
 * optional EOF and native commit, home record and event. Reserve twenty keys for
 * initial discovery and the final inbox check within the 100-key limit. */
async function advanceEmptyHome(
  pool: Pool,
  accountId: string,
  progress: SemanticErasureProgress,
  applied: boolean,
  continuation: 'event' | 'workflow',
): Promise<SemanticErasureStep> {
  const partition = progress.partition;
  if (continuation === 'workflow' && progress.sourceProtocol === 1) {
    const { route } = home(accountId);
    const reserve = 20;
    const perHome = 11;
    const limit = Math.min(4096, partition + Math.floor((SEMANTIC_ERASURE_LIMITS.rawKeys - reserve) / perHome));
    const late = await indexedRead(pool, (client) =>
      client.query<{ source_partition: number }>(
        `SELECT source_partition FROM semantic.erasure_inbox WHERE route=$1 AND account_id=$2
         AND source_partition >= $3 AND source_partition < $4 AND late AND state IN ('pending','minimized')
         ORDER BY source_partition,store,record_key,role,delivery_position LIMIT 1`,
        [route, accountId, partition, limit],
      ),
    );
    const stop = late.rows[0]?.source_partition ?? limit;
    let to = partition;
    let rawKeys = reserve;
    while (to < stop) {
      rawKeys += perHome;
      const accepted = await sealEmptyHome(pool, accountId, progress, to, false);
      if (accepted === null) break;
      applied ||= accepted;
      to++;
    }
    const changed =
      to > partition && (await advanceLocalProgress(pool, accountId, partition, to, applied, continuation, progress));
    return { changed, localComplete: changed && to === 4096, rawKeys, bytes: 0 };
  }
  if (progress.sourceProtocol === 1 || partition === 4095) {
    const accepted = await sealEmptyHome(pool, accountId, progress, partition, applied);
    if (accepted === null) return { changed: false, localComplete: false, rawKeys: 5, bytes: 0 };
    applied ||= accepted;
  }
  const changed = await advanceLocalProgress(pool, accountId, partition, partition + 1, applied, continuation);
  return {
    changed,
    localComplete: changed && partition === 4095,
    rawKeys: progress.sourceProtocol === 1 ? 11 : 1,
    bytes: 0,
  };
}

type LateKey = Pick<Locator, 'store' | 'record_key' | 'role' | 'delivery_position'>;

function lateKey(partition: number, locator: LateKey) {
  return `semantic:${partition}:${locator.store}:${locator.record_key}:${locator.role}:${locator.delivery_position}`;
}

/** Copy an exact source locator to the account home while holding the genuine participant fence. */
async function recordLocatorObligations(
  pool: Pool,
  partition: number,
  accountId: string,
  locators: readonly Locator[],
) {
  const locator = locators[0]!;
  const { route, partition: accountHome } = home(accountId);
  return (
    await runCommand(pool, { partition: accountHome, maintenance: true }, async (tx) => {
      await tx.query('SET LOCAL enable_seqscan=off');
      await tx.query('SET LOCAL enable_bitmapscan=off');
      await tx.query(`INSERT INTO semantic.erasure_fence(route,account_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, [
        route,
        accountId,
      ]);
      const fence = await tx.query(
        'SELECT at FROM semantic.erasure_fence WHERE route=$1 AND account_id=$2 FOR UPDATE',
        [route, accountId],
      );
      const closed = fence.rows[0].at !== null;
      if (!closed) {
        const keys = [
          route,
          accountId,
          partition,
          locators.map((l) => l.store),
          locators.map((l) => l.record_key),
          locators.map((l) => l.role),
          locators.map((l) => l.delivery_position),
        ];
        const input =
          'unnest($4::text[],$5::bigint[],$6::text[],$7::bigint[]) i(store,record_key,role,delivery_position)';
        const admitted = await tx.query(
          `INSERT INTO semantic.erasure_inbox(route,account_id,source_partition,store,record_key,role,delivery_position,late)
           SELECT $1,$2,$3,i.store,i.record_key,i.role,i.delivery_position,false FROM ${input}
           ON CONFLICT(route,account_id,source_partition,store,record_key,role,delivery_position) DO NOTHING`,
          keys,
        );
        if (admitted.rowCount !== locators.length) {
          const missing = await tx.query(
            `SELECT 1 FROM ${input} WHERE NOT EXISTS (
               SELECT 1 FROM semantic.erasure_inbox r WHERE (r.route,r.account_id,r.source_partition) = ($1,$2,$3)
                 AND (r.store,r.record_key,r.role,r.delivery_position) = (i.store,i.record_key,i.role,i.delivery_position)
             ) LIMIT 1`,
            keys,
          );
          if (missing.rowCount) throw new TypeError('Missing native Semantic locator admission');
        }
        return admitted.rowCount
          ? { value: false, events: [{ type: SEMANTIC_LOCATOR_ADMITTED, data: {} }] }
          : noEffect(false);
      }
      // A closed fence admits just the first role. Its late receipt and child minimization
      // must settle before the source cursor can pass this exact locator.
      const admission = await tx.query(
        `INSERT INTO semantic.erasure_inbox(route,account_id,source_partition,store,record_key,role,delivery_position,late)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(route,account_id,source_partition,store,record_key,role,delivery_position)
      DO UPDATE SET late=true WHERE NOT semantic.erasure_inbox.late AND EXCLUDED.late RETURNING 1`,
        [
          route,
          accountId,
          partition,
          locator.store,
          locator.record_key,
          locator.role,
          locator.delivery_position,
          closed,
        ],
      );
      await recordLateErasureItem(tx, {
        accountId,
        participant: 'semantic',
        locator: lateKey(partition, locator),
      });
      if (admission.rowCount) {
        // A newly admitted native generation invalidates both independently transferred
        // Source cursors. Replaying an existing late item cannot reset work in progress.
        await tx.query('DELETE FROM semantic.erasure_source_terminal WHERE route=$1 AND account_id=$2', [
          route,
          accountId,
        ]);
        await tx.query('DELETE FROM semantic.erasure_source_page WHERE route=$1 AND account_id=$2', [route, accountId]);
        const reopened = await tx.query<{ job_id: string }>(
          `UPDATE semantic.erasure_progress SET partition_no=least(partition_no,$3),state='local'
           WHERE route=$1 AND account_id=$2 RETURNING job_id`,
          [route, accountId, partition],
        );
        if (!reopened.rows[0]) throw new Error('Missing late Semantic erasure obligation');
        return { value: true, events: wake(reopened.rows[0].job_id) };
      }
      return { value: true, events: event() };
    })
  ).value;
}

async function settleLateLocator(pool: Pool, partition: number, accountId: string, locator: Locator) {
  const unsettled = await unsettledLocator(pool, partition, accountId);
  if (unsettled?.state === 'minimized') {
    await settleLocatorObligation(pool, partition, accountId, unsettled);
    return false;
  }
  // Owning payload commit precedes both the inbox minimization receipt and coordinator late resolution.
  const progress = await readSemanticErasure(pool, accountId);
  if (!progress) throw new TypeError('Closed Semantic fence without native progress');
  const { original, locator: probe } = await inspectHome(pool, partition, accountId);
  if (original) {
    await prepareOriginal(pool, partition, accountId, original, progress.jobId, 'workflow');
    return false;
  }
  // A parent's relay may minimize an earlier child. That child's real account-home obligation must commit first;
  // its own source cursor later resumes the minimized payload and resolves this exact late item after any crash.
  if (
    probe &&
    (probe.store !== locator.store || probe.record_key !== locator.record_key || probe.role !== locator.role)
  )
    await recordLocatorObligations(pool, partition, accountId, [probe]);
  const retain = await retainProjection(pool, partition, probe);
  const minimized = (
    await runIdentityTerminalCommand(pool, { partition, ...platform }, async (tx) => {
      await tx.query('SET LOCAL enable_seqscan=off');
      await tx.query('SET LOCAL enable_bitmapscan=off');
      await tx.query('SET LOCAL enable_sort=off');
      await tx.query(
        "SELECT set_config('semantic.erasure_cleanup','on',true),set_config('semantic.erasure_account',$1,true)",
        [accountId],
      );
      if (
        (
          await tx.query('SELECT FROM semantic.erasure_original WHERE partition_no=$1 AND account_id=$2 LIMIT 1', [
            partition,
            accountId,
          ])
        ).rowCount
      )
        return noEffect(false);
      const exact = await tx.query(
        `SELECT state FROM semantic.erasure_locator WHERE partition_no=$1 AND account_id=$2 AND role=$3 AND store=$4 AND record_key=$5`,
        [partition, accountId, locator.role, locator.store, locator.record_key],
      );
      if (!exact.rowCount) throw new TypeError('Missing native Semantic locator');
      if (!probe) return noEffect(exact.rows[0].state === 'minimized');
      // Validate the ordered candidate in this command's serializable snapshot.
      // A stale inspection must not reopen a completed home without an event.
      const page = await tx.query<Locator>(
        `SELECT store,record_key::text,role,source_transaction_id::text,source_position::text,delivery_position::text
      FROM semantic.erasure_locator WHERE partition_no=$1 AND account_id=$2 AND state='pending'
      ORDER BY priority,store,semantic.erasure_locator.record_key,role LIMIT 1`,
        [partition, accountId],
      );
      const child = page.rows[0];
      // A local step may have minimized the last pending child after inspection.
      // Leave the source cursor in place until a fresh pass settles its exact inbox receipt.
      if (!child) return noEffect(false);
      if (Buffer.byteLength(JSON.stringify(child)) > SEMANTIC_ERASURE_LIMITS.locatorBytes)
        throw new TypeError('Semantic locator byte bound exceeded');
      if (
        probe.store !== child.store ||
        probe.record_key !== child.record_key ||
        probe.role !== child.role ||
        probe.delivery_position !== child.delivery_position
      )
        return noEffect(false);
      // The upsert locks the home before the exact pending generation, as in
      // local cleanup. A concurrent change after selection aborts this command.
      await tx.query(
        `INSERT INTO semantic.erasure_home(partition_no,account_id,at) VALUES($1,$2,$3)
      ON CONFLICT(partition_no,account_id) DO UPDATE SET state='local'`,
        [partition, accountId, progress.at],
      );
      const locked = await tx.query(
        `SELECT FROM semantic.erasure_locator
         WHERE partition_no=$1 AND account_id=$2 AND role=$3 AND store=$4 AND record_key=$5
           AND delivery_position=$6 AND state='pending' FOR UPDATE`,
        [partition, accountId, child.role, child.store, child.record_key, child.delivery_position],
      );
      if (locked.rowCount !== 1) throw new TypeError('Missing locked native Semantic locator');
      const events: CommandEvent[] = event(progress.jobId);
      const deferred = await minimize(tx, partition, accountId, child, retain, events);
      if (!deferred?.defer)
        await tx.query(
          `UPDATE semantic.erasure_locator SET state='minimized' WHERE partition_no=$1 AND account_id=$2 AND role=$3 AND store=$4 AND record_key=$5`,
          [partition, accountId, child.role, child.store, child.record_key],
        );
      await tx.query('UPDATE semantic.erasure_home SET applied=true WHERE partition_no=$1 AND account_id=$2', [
        partition,
        accountId,
      ]);
      return {
        value:
          !deferred?.defer &&
          child.role === locator.role &&
          child.store === locator.store &&
          child.record_key === locator.record_key,
        events,
      };
    })
  ).value;
  if (!minimized) return false;
  await settleLocatorObligation(pool, partition, accountId, locator);
  // Keep this source cursor alive until a child payload commit interrupted before receipt settlement is resumed.
  return !(await unsettledLocator(pool, partition, accountId));
}

async function settleLocatorObligation(
  pool: Pool,
  partition: number,
  accountId: string,
  locator: Locator,
  resumeLocal = false,
) {
  const { route, partition: accountHome } = home(accountId);
  const disposition = await runCommand(pool, { partition: accountHome, maintenance: true }, async (tx) => {
    await tx.query('SET LOCAL enable_seqscan=off');
    await tx.query('SET LOCAL enable_bitmapscan=off');
    const receipt = await tx.query<{ state: string }>(
      `UPDATE semantic.erasure_inbox i SET state=CASE
         WHEN i.state IN ('resolved','custody') THEN i.state
         WHEN EXISTS(SELECT FROM access.erasure_acknowledgement a WHERE (a.route,a.account_id)=(i.route,i.account_id)
                     AND a.participant='semantic') THEN 'custody'
         ELSE 'minimized' END
       WHERE route=$1 AND account_id=$2 AND source_partition=$3 AND store=$4 AND record_key=$5
         AND role=$6 AND delivery_position=$7 AND late RETURNING state`,
      [route, accountId, partition, locator.store, locator.record_key, locator.role, locator.delivery_position],
    );
    const state = receipt.rows[0]?.state;
    if (!state) throw new TypeError('Missing native Semantic late admission');
    return { value: state, events: event() };
  });
  // Before the first ACK the participant itself holds completion. Afterwards
  // the coordinator's exact late item must stay open through shared custody.
  if (disposition.value !== 'minimized') return;
  await resolveMinimizedLocator(pool, partition, accountId, locator, resumeLocal);
}

async function resolveMinimizedLocator(
  pool: Pool,
  partition: number,
  accountId: string,
  locator: LateKey,
  resumeLocal = false,
) {
  const { route, partition: accountHome } = home(accountId);
  await resolveLateErasureItem(
    { pool },
    {
      accountId,
      participant: 'semantic',
      locator: lateKey(partition, locator),
    },
  );
  await runCommand(pool, { partition: accountHome, maintenance: true }, async (tx) => {
    await tx.query('SET LOCAL enable_seqscan=off');
    await tx.query('SET LOCAL enable_bitmapscan=off');
    await tx.query(
      `UPDATE semantic.erasure_inbox SET state='resolved' WHERE route=$1 AND account_id=$2 AND source_partition=$3 AND store=$4 AND record_key=$5 AND role=$6 AND delivery_position=$7 AND state IN ('minimized','custody')`,
      [route, accountId, partition, locator.store, locator.record_key, locator.role, locator.delivery_position],
    );
    const marked = await tx.query<{ job_id: string }>(
      'UPDATE semantic.erasure_progress SET applied=true WHERE route=$1 AND account_id=$2 RETURNING job_id',
      [route, accountId],
    );
    if (!marked.rows[0]) throw new Error('Missing Semantic erasure obligation');
    const jobId = marked.rows[0].job_id;
    return { value: null, events: resumeLocal ? wake(jobId) : event(jobId) };
  });
}

/** A post-ACK delivery can close only after its new native generation and every
 * shared slot have been verified. A crash after coordinator resolution replays
 * this same inbox key until the local resolution commit also succeeds. */
export async function resolveSemanticCustodyItem(
  pool: Pool,
  accountId: string,
  jobId: string,
  workflowId: string,
  verify: (tx: CommandTransaction) => Promise<void>,
) {
  const { route, partition } = home(accountId);
  const item = await runCommand(pool, { partition, maintenance: true }, async (tx) => {
    await verify(tx);
    const { rows } = await tx.query<LateKey & { source_partition: number }>(
      `SELECT i.source_partition,i.store,i.record_key::text,i.role,i.delivery_position::text
       FROM semantic.erasure_progress p
       JOIN semantic.erasure_fence f USING(route,account_id,at)
       JOIN access.erasure_acknowledgement a USING(route,account_id)
       JOIN semantic.erasure_inbox i USING(route,account_id)
       WHERE p.route=$1 AND p.account_id=$2 AND p.job_id=$3 AND p.workflow_id=$4
         AND a.participant='semantic' AND p.partition_no=4096 AND p.state='pending-shared-custody'
         AND NOT p.custody_complete AND i.late AND i.state='custody'
         AND NOT EXISTS(SELECT FROM semantic.erasure_shared_custody c WHERE c.account_id=p.account_id
                        AND c.state='pending')
       ORDER BY i.source_partition,i.store,i.record_key,i.role,i.delivery_position
       LIMIT 1 FOR UPDATE OF p,f,i`,
      [route, accountId, jobId, workflowId],
    );
    return noEffect(rows[0]);
  });
  const key = item.value;
  if (!key) return false;
  await resolveMinimizedLocator(pool, key.source_partition, accountId, key);
  return true;
}

/** One source page per registered effect. Continuation and checkpoint share a native commit.
 * A replay sees the permanent source cursor, even when DBOS has lost its step result.
 */
export function createSemanticLocatorEffect(pool: Pool): Effect {
  const effect = {
    name: 'semantic_erasure_locator',
    types: semanticLocatorTypes(),
    async run(envelope: EffectCoordinates | CloudEvent) {
      const match = /^urn:rezics:log:(\d+)\.(\d+)$/.exec(envelope.source);
      if (!match) throw new TypeError('Invalid native Semantic envelope source');
      const partition = Number(match[1]);
      let position = envelope.sequence;
      if (envelope.type === SEMANTIC_LOCATOR_SCHEDULED) {
        if (!('data' in envelope)) throw new TypeError('Semantic locator continuation requires a source position');
        position = (envelope.data as { position: string }).position;
      }
      const checkpoint = await withConnection(pool, (tx) =>
        tx.query(
          `SELECT after_store,after_key::text,after_account::text,after_role,complete
        FROM semantic.erasure_delivery WHERE partition_no=$1 AND source_position=$2`,
          [partition, position],
        ),
      );
      const cursor = checkpoint.rows[0];
      if (cursor?.complete) return;
      // An ordinary tagged Book birth has more than sixteen locators. Reserve
      // one larger bounded page on its initial Subject event. A redrive still
      // uses the normal quantum, and every account has its own receiving fence.
      const pageSize = envelope.type === subjectCreated && !cursor ? 24 : 16;
      const after = cursor
        ? [cursor.after_store, cursor.after_key, cursor.after_account, cursor.after_role]
        : ['', '0', '00000000-0000-0000-0000-000000000000', ''];
      const page = await withConnection(pool, (tx) =>
        tx.query<Locator & { account_id: string }>(
          `SELECT CASE WHEN octet_length(store)<=$7 THEN store END AS store,record_key::text,role,account_id::text,source_transaction_id::text,source_position::text,delivery_position::text
        FROM semantic.erasure_locator WHERE partition_no=$1 AND delivery_position=$2::bigint
        AND (store,record_key,account_id,role)>($3,$4::bigint,$5::uuid,$6)
        ORDER BY semantic.erasure_locator.store,semantic.erasure_locator.record_key,semantic.erasure_locator.account_id,role LIMIT $8`,
          [partition, position, ...after, SEMANTIC_ERASURE_LIMITS.locatorBytes, pageSize],
        ),
      );
      for (const row of page.rows) {
        if (row.store === null || Buffer.byteLength(JSON.stringify(row)) > SEMANTIC_ERASURE_LIMITS.locatorBytes)
          throw new TypeError('Semantic locator byte bound exceeded');
      }
      const first = page.rows[0];
      const key = (row: Pick<Locator, 'store' | 'record_key' | 'role'> & { account_id: string }) => [
        row.store,
        row.record_key,
        row.account_id,
        row.role,
      ];
      let admitted: typeof page.rows = [];
      if (first) {
        // Only a consecutive prefix under one real account fence can share the receiving commit.
        const other = page.rows.findIndex((row) => row.account_id !== first.account_id);
        const sameAccount = other < 0 ? page.rows : page.rows.slice(0, other);
        const late = await recordLocatorObligations(pool, partition, first.account_id, sameAccount);
        if (!late) admitted = sameAccount;
        else if (await settleLateLocator(pool, partition, first.account_id, first)) admitted = [first];
      }
      await runCommand(pool, { partition, maintenance: true }, async (tx) => {
        const locked = await tx.query(
          `SELECT after_store,after_key::text,after_account::text,after_role,complete
          FROM semantic.erasure_delivery WHERE partition_no=$1 AND source_position=$2 FOR UPDATE`,
          [partition, position],
        );
        const previous = locked.rows[0];
        if (
          previous?.complete ||
          (previous &&
            [previous.after_store, previous.after_key, previous.after_account, previous.after_role].join(':') !==
              after.join(':'))
        )
          return noEffect(null);
        // A source can add an interior key while the account fence is being visited.
        // Only pass the consecutive keys this transaction sees with a real receiving receipt.
        const current = await tx.query<Pick<Locator, 'store' | 'record_key' | 'role'> & { account_id: string }>(
          `SELECT CASE WHEN octet_length(store)<=$7 THEN store END AS store,record_key::text,account_id::text,role FROM semantic.erasure_locator
           WHERE partition_no=$1 AND delivery_position=$2::bigint
             AND (store,record_key,account_id,role)>($3,$4::bigint,$5::uuid,$6)
           ORDER BY semantic.erasure_locator.store,semantic.erasure_locator.record_key,semantic.erasure_locator.account_id,role LIMIT $8`,
          [partition, position, ...after, SEMANTIC_ERASURE_LIMITS.locatorBytes, pageSize + 1],
        );
        const receipts = new Set(admitted.map((row) => JSON.stringify(key(row))));
        let next = after;
        let complete = current.rows.length <= pageSize && (!first || admitted.length > 0);
        for (const row of current.rows) {
          const native = key(row);
          if (row.store === null || !receipts.has(JSON.stringify(native))) {
            complete = false;
            break;
          }
          next = native;
        }
        await tx.query(
          `INSERT INTO semantic.erasure_delivery(partition_no,source_position,after_store,after_key,after_account,after_role,complete)
          VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(partition_no,source_position) DO UPDATE
          SET after_store=EXCLUDED.after_store,after_key=EXCLUDED.after_key,after_account=EXCLUDED.after_account,after_role=EXCLUDED.after_role,complete=EXCLUDED.complete`,
          [partition, position, ...next, complete],
        );
        return {
          value: null,
          events: [
            {
              type: complete ? SEMANTIC_LOCATOR_ADVANCED : SEMANTIC_LOCATOR_SCHEDULED,
              data: { position },
            },
          ],
        };
      });
    },
  };
  // A scheduled continuation addresses an earlier delivery. Resolve its
  // own slot and Access work before using that earlier source position.
  const scheduled = coordinateSemanticEffect(pool, effect).coordinateInput;
  return {
    ...effect,
    coordinateInput: {
      types: effect.types,
      run: (event) => event.type === SEMANTIC_LOCATOR_SCHEDULED ? scheduled.run(event) : effect.run(event),
    },
    transferLocatorSources,
  };
}
