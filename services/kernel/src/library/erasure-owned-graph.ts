import { builtinCollectionId } from './builtin-identity.ts';
import { memoizedValue } from '../memoized.ts';
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { normalizeCommandKey, noEffect, runCommand, type CommandResult } from '../command/command.ts';
import { partitionOf } from '../route/route.ts';
import { requireRoute, workStepDeadline } from './collection-command-work.ts';
import scope from './erasure-scope.sql';
import { ownedQueries } from './erasure-owned-queries.ts';
import session from './erasure-owned-session.sql';
import collection from './erasure-owned-collection.sql';
import sessionDelete from './erasure-owned-session-delete.sql';
import discoveryGeneration from './erasure-owned-progress-discovery.sql';
import collectionDelete from './erasure-owned-collection-delete.sql';
import collectionRetain from './erasure-owned-collection-retain.sql';
import units from './erasure-owned-progress-unit.sql';
import changes from './erasure-owned-progress-change.sql';
import members from './erasure-owned-collection-member.sql';
import canonicalFacts from './erasure-owned-canonical-source-fact.sql';
import canonicalState from './erasure-owned-canonical-source-state.sql';
import collectionHistory from './erasure-owned-collection-history.sql';
import { purgeTerminalCollectionPage } from './collection-retention.ts';
import { retireNativeCollectionCapturePage } from './native-source-custody.ts';
import nativeCapture from './erasure-owned-native-source-capture.sql';
import { purgeReadingFeedback } from './reading-feedback.ts';
import nativeFences from './erasure-owned-native-source-fence.sql';
import bulkTarget from './erasure-owned-bulk-target.sql';
import bulkOperation from './erasure-owned-bulk-operation.sql';
import { COPY_ARCHIVE_LIMITS } from './copy-archive-format.ts';
import {
  bulkErasurePosition,
  prepareCollectionBulkHistoryDispositions,
  verifyCollectionBulkHistoryDispositions,
} from './collection-bulk-history-consumer.ts';

export const OWNED_PHASES = [
  'published_log',
  'sessions',
  'collections',
  'entry_deleted',
  'label_assignment',
  'personal_label',
  'progress_head',
  'collection_pins',
  'builtin_state_reference_source',
  'builtin_collection_reference',
  'bulk_target',
  'type_preparation_slot',
  'type_preparation_progress',
  'type_preparation_header',
  'shelf_count',
  'shelf_type_reservation',
  'shelf_type_node',
  'shelf_type_root',
  'shelf_type_value',
  'shelf_writer_owner',
  'owner_write_counter',
  'owner_index_label_repair',
  'owner_index_state',
  'owner_member_support',
  'owner_member_index',
  'owner_index_pin',
  'owner_index_control',
  'native_source_capture',
  'fact_source_head',
  // Append phases so existing durable numeric checkpoints keep their meaning.
  'collection_kind_subject',
  'collection_kind_count',
  'collection_kind_observation',
  'collection_kind_retired',
  'collection_kind_consent_consumer',
  'members_preparation_result',
  'members_preparation',
  'members_preparation_owner',
  'bangumi_upload',
  'list_import_mal',
  'library_export',
  'copy_archive',
  'list_import_anilist',
  'diary_navigation',
  'label_consolidation',
  'vndb_import',
  'collection_archive_recovery',
  'entry_annotation_review',
  'library_archive_merge',
  'shelf_score_head',
  'progress_discovery_generation',
  'yearly_completion_goals',
  'copy_loan',
  'copy_loan_generation',
  'hosted_reading',
  'collection_listing_history',
  'passage_bookmark_set',
  'passage_notebook_import',
  'collection_reading_choice',
  'fic',
  'reading_feedback',
  'reading_match',
  'reading_day',
  'resource_target',
  'resource',
  'resource_head',
  'private_withdrawal',
  'bulk_operation',
] as const;
function childQueries(): {
  units: typeof units;
  changes: typeof changes;
  members: typeof members;
  canonicalFacts: typeof canonicalFacts;
  canonicalState: typeof canonicalState;
  collectionHistory: typeof collectionHistory;
  sessionDelete: typeof sessionDelete;
  collectionDelete: typeof collectionDelete;
  collectionRetain: typeof collectionRetain;
} {
  return memoizedValue(childQueries, () => ({
    units,
    changes,
    members,
    canonicalFacts,
    canonicalState,
    collectionHistory,
    sessionDelete,
    collectionDelete,
    collectionRetain,
  }));
}
type Kind =
  | keyof ReturnType<typeof ownedQueries>
  | keyof ReturnType<typeof childQueries>
  | 'bulk_target'
  | 'bulk_operation'
  | 'native_source_capture'
  | 'sessions'
  | 'collections'
  | 'collectionLocal'
  | 'bangumi_upload'
  | 'list_import_mal'
  | 'library_export'
  | 'copy_archive'
  | 'vndb_import'
  | 'collection_archive_recovery'
  | 'library_archive_merge'
  | 'progress_discovery_generation'
  | 'reading_feedback';
function isOwnedQueryKind(kind: Kind): kind is keyof ReturnType<typeof ownedQueries> {
  return Object.hasOwn(ownedQueries(), kind);
}
export type OwnedGraphInput = {
  accountId: string;
  kind: Kind;
  parent: string | null;
  after: string | null;
  ordinal: number;
  segment: number;
};
export type OwnedGraphPage = {
  kind: string;
  removed: number;
  parent: string | null;
  retain: boolean;
  blocked: boolean;
  collectionDone?: boolean;
  nativeDone?: boolean;
  nativeHoldBlocked?: boolean;
  pendingCollection?: string;
  hasMore?: boolean;
  bulkAfter?: string;
};
type OwnedParent = { id: string; everPublic?: boolean; retain?: boolean };

/** One account-home command, at most 100 raw keys. Receipts checkpoint deletion and
 * small progress together, including a commit followed by a lost DBOS checkpoint.
 * This is local disposition only; shared custody is never inferred from exhaustion.
 */
export async function purgeOwnedGraphPage(
  pool: Pool,
  input: OwnedGraphInput,
  reinspectEverythingCapture?: string,
): Promise<OwnedGraphPage> {
  const { accountId, kind, parent, after, ordinal, segment } = input;
  const route = requireRoute(accountId);
  if (parent !== null && requireRoute(parent) !== route) throw new TypeError('Foreign graph parent');
  if (
    after !== null &&
    kind !== 'native_source_capture' &&
    kind !== 'bulk_target' &&
    kind !== 'bulk_operation' &&
    kind !== 'collection_kind_consent_consumer' &&
    requireRoute(after) !== route
  )
    throw new TypeError('Foreign graph cursor');
  if (
    kind === 'collection_kind_consent_consumer' &&
    after !== null &&
    (Buffer.byteLength(after, 'utf8') > 255 || !after.isWellFormed() || /[\u0000-\u001f\u007f-\u009f]/u.test(after))
  )
    throw new TypeError('Invalid Collection Kind consent cursor');
  if (!Number.isSafeInteger(ordinal) || ordinal < 0 || !Number.isSafeInteger(segment) || segment < 0)
    throw new TypeError('Invalid graph checkpoint');
  if (reinspectEverythingCapture !== undefined && kind !== 'native_source_capture')
    throw new TypeError('Native reinspection requires the capture phase');
  const receiptInput = reinspectEverythingCapture === undefined ? input : { input, reinspectEverythingCapture };
  const digest = createHash('sha256').update(JSON.stringify(receiptInput)).digest();
  const receiptKey = `graph:${segment}:${ordinal}${reinspectEverythingCapture === undefined ? '' : ':native-reinspect'}`;
  // Target-home work is completed before the account-home command opens. The returned
  // capabilities are rechecked under the source row locks before the cleanup SQL uses keys.
  const bulkHistoryDispositions =
    kind === 'bulk_target' ? await prepareCollectionBulkHistoryDispositions(pool, route, accountId, after) : [];
  const result = await runCommand<OwnedGraphPage>(
    pool,
    {
      maintenance: true,
      principal: { kind: 'account', id: accountId },
      partition: partitionOf(route),
      deadline: workStepDeadline(),
      receipt: {
        kind: 'library.account-graph.purge',
        key: normalizeCommandKey({ kind: 'account', id: accountId }, receiptKey),
        digest,
      },
      authorization: {
        action: 'library:account-command',
        resource: { route, id: accountId },
        denied: () => new Error('Library graph purge requires the current tombstone'),
        async authorize(tx) {
          if (!(await scope.run(tx, { route, account_id: accountId })))
            throw new Error('Library graph purge requires the current tombstone');
          return 'execute';
        },
      },
    },
    async (tx): Promise<CommandResult<OwnedGraphPage>> => {
      const args = { route, account_id: accountId, after_id: after };
      if (kind === 'bulk_target' || kind === 'bulk_operation') {
        const cursor = bulkErasurePosition(route, after);
        const page =
          kind === 'bulk_target'
            ? await bulkTarget.run(tx, {
                route,
                account_id: accountId,
                ...cursor,
                settled: JSON.stringify(
                  await verifyCollectionBulkHistoryDispositions(tx, route, accountId, bulkHistoryDispositions),
                ),
              })
            : await bulkOperation.run(tx, { route, account_id: accountId, after_operation: cursor.after_operation });
        const last = page.at(-1);
        const removed = page.filter((row) => row.removed).length;
        const value = {
          kind,
          removed,
          parent: null,
          retain: false,
          blocked: removed !== page.length,
          ...(page.length === 100 && last
            ? { bulkAfter: `${last.operationId}:${'ordinal' in last ? last.ordinal : 0}` }
            : {}),
        };
        if (!removed) return noEffect(value);
        return {
          value,
          events: [
            { type: 'com.rezics.library.account-graph.purged.v1', subject: accountId, data: { accountId, kind, removed } },
          ],
        };
      }
      if (kind === 'reading_feedback') {
        const page = await purgeReadingFeedback(tx, route, accountId);
        // Deleting owner facts advances the native source fence. Clear it after the last page.
        const removed = page.removed || (await nativeFences.run(tx, args)).length;
        const value = {
          kind,
          removed,
          parent: null,
          retain: false,
          blocked: false,
          hasMore: page.removed > 0 || removed >= 98,
        };
        if (!removed) return noEffect(value);
        return {
          value,
          events: [
            ...page.events,
            {
              type: 'com.rezics.library.account-graph.purged.v1',
              subject: accountId,
              data: { accountId, kind, removed },
            },
          ],
        };
      }
      if (kind === 'copy_archive') {
        const root = (
          await tx.query<{ upload_id: string }>(
            'SELECT upload_id FROM library.copy_archive_upload WHERE route=$1 AND account_id=$2 ORDER BY upload_id LIMIT 1 FOR UPDATE',
            [route, accountId],
          )
        ).rows[0];
        const page = root ? await removeCopyArchivePage(tx, route, accountId, root.upload_id) : { removed: 0 };
        return noEffect({
          kind,
          removed: page.removed,
          parent: null,
          retain: false,
          blocked: false,
          hasMore: Boolean(root),
        });
      }
      if (kind === 'library_export') {
        const result = await tx.query(`DELETE FROM library.library_export WHERE route=$1 AND account_id=$2`, [
          route,
          accountId,
        ]);
        const removed = result.rowCount ?? 0;
        if (!removed) return noEffect({ kind, removed: 0, parent: null, retain: false, blocked: false });
        return {
          value: { kind, removed, parent: null, retain: false, blocked: false },
          events: [
            {
              type: 'com.rezics.library.account-graph.purged.v1',
              subject: accountId,
              data: { accountId, kind, removed },
            },
          ],
        };
      }
      if (kind === 'collection_archive_recovery') {
        const evidence = await tx.query(
          `WITH keys AS MATERIALIZED (
             SELECT upload_id,record_kind,collection_id,source_id
             FROM library.collection_archive_recovery_record
             WHERE route=$1 AND account_id=$2 ORDER BY upload_id,record_kind,collection_id,source_id LIMIT 100
           )
           DELETE FROM library.collection_archive_recovery_record r USING keys k
           WHERE r.route=$1 AND r.account_id=$2 AND r.upload_id=k.upload_id
             AND r.record_kind=k.record_kind AND r.collection_id=k.collection_id AND r.source_id=k.source_id`,
          [route, accountId],
        );
        const roots = await tx.query(
          `WITH keys AS MATERIALIZED (
             SELECT upload_id FROM library.collection_archive_recovery r
             WHERE route=$1 AND account_id=$2 AND NOT EXISTS (
               SELECT 1 FROM library.collection_archive_recovery_record x
               WHERE x.route=r.route AND x.account_id=r.account_id AND x.upload_id=r.upload_id
             ) ORDER BY upload_id LIMIT $3
           )
           DELETE FROM library.collection_archive_recovery r USING keys k
           WHERE r.route=$1 AND r.account_id=$2 AND r.upload_id=k.upload_id`,
          [route, accountId, 100 - (evidence.rowCount ?? 0)],
        );
        const removed = (evidence.rowCount ?? 0) + (roots.rowCount ?? 0);
        return {
          value: { kind, removed, parent: null, retain: false, blocked: false },
          events: [
            {
              type: 'com.rezics.library.account-graph.purged.v1',
              subject: accountId,
              data: { accountId, kind, removed },
            },
          ],
        };
      }
      if (kind === 'library_archive_merge') {
        const root = (
          await tx.query<{ upload_id: string }>(
            'SELECT upload_id FROM library.library_archive_merge_upload WHERE route=$1 AND account_id=$2 ORDER BY upload_id LIMIT 1 FOR UPDATE',
            [route, accountId],
          )
        ).rows[0];
        if (!root) return noEffect({ kind, removed: 0, parent: null, retain: false, blocked: false, hasMore: false });
        const rows = await tx.query(
          `WITH keys AS MATERIALIZED (
            SELECT ordinal FROM library.library_archive_merge_item
            WHERE route=$1 AND account_id=$2 AND upload_id=$3 ORDER BY ordinal LIMIT 100
          )
          DELETE FROM library.library_archive_merge_item item USING keys
          WHERE item.route=$1 AND item.account_id=$2 AND item.upload_id=$3 AND item.ordinal=keys.ordinal`,
          [route, accountId, root.upload_id],
        );
        const remaining = await tx.query(
          `SELECT 1 FROM library.library_archive_merge_item
          WHERE route=$1 AND account_id=$2 AND upload_id=$3 LIMIT 1`,
          [route, accountId, root.upload_id],
        );
        let removed = rows.rowCount ?? 0;
        if (!remaining.rowCount) {
          const deleted = await tx.query(
            `DELETE FROM library.library_archive_merge_upload
            WHERE route=$1 AND account_id=$2 AND upload_id=$3`,
            [route, accountId, root.upload_id],
          );
          removed += deleted.rowCount ?? 0;
        }
        if (!removed)
          return noEffect({ kind, removed: 0, parent: null, retain: false, blocked: false, hasMore: false });
        return {
          value: {
            kind,
            removed,
            parent: null,
            retain: false,
            blocked: false,
            hasMore:
              Boolean(remaining.rowCount) ||
              Boolean(
                (
                  await tx.query(
                    'SELECT 1 FROM library.library_archive_merge_upload WHERE route=$1 AND account_id=$2 LIMIT 1',
                    [route, accountId],
                  )
                ).rowCount,
              ),
          },
          events: [
            {
              type: 'com.rezics.library.account-graph.purged.v1',
              subject: accountId,
              data: { accountId, kind, removed },
            },
          ],
        };
      }
      if (kind === 'progress_discovery_generation') {
        const removed = (await discoveryGeneration.run(tx, args)) ? 1 : 0;
        const value = { kind, removed, parent: null, retain: false, blocked: false, hasMore: false };
        if (!removed) return noEffect(value);
        return {
          value,
          events: [
            {
              type: 'com.rezics.library.account-graph.purged.v1',
              subject: accountId,
              data: { accountId, kind, removed },
            },
          ],
        };
      }
      if (kind === 'bangumi_upload') {
        const rows = await tx.query(
          `WITH keys AS MATERIALIZED (SELECT upload_id,ordinal
          FROM library.bangumi_upload_row WHERE route=$1 AND account_id=$2 ORDER BY upload_id,ordinal LIMIT 100)
          DELETE FROM library.bangumi_upload_row r USING keys k WHERE r.route=$1 AND r.account_id=$2
            AND r.upload_id=k.upload_id AND r.ordinal=k.ordinal`,
          [route, accountId],
        );
        const roots = await tx.query(
          `WITH keys AS MATERIALIZED (SELECT upload_id FROM library.bangumi_upload u
          WHERE route=$1 AND account_id=$2 AND NOT EXISTS (SELECT 1 FROM library.bangumi_upload_row r
          WHERE r.route=u.route AND r.account_id=u.account_id AND r.upload_id=u.upload_id) ORDER BY upload_id LIMIT $3)
          DELETE FROM library.bangumi_upload u USING keys k WHERE u.route=$1 AND u.account_id=$2
          AND u.upload_id=k.upload_id`,
          [route, accountId, 100 - (rows.rowCount ?? 0)],
        );
        const removed = (rows.rowCount ?? 0) + (roots.rowCount ?? 0);
        return {
          value: { kind, removed, parent: null, retain: false, blocked: false },
          events: [
            {
              type: 'com.rezics.library.account-graph.purged.v1',
              subject: accountId,
              data: { accountId, kind, removed },
            },
          ],
        };
      }
      if (kind === 'list_import_mal') {
        const removed = await tx.query(
          `DELETE FROM library.list_import_mal WHERE route=$1 AND account_id=$2
          AND id=(SELECT id FROM library.list_import_mal WHERE route=$1 AND account_id=$2 ORDER BY id LIMIT 1)`,
          [route, accountId],
        );
        return noEffect({
          kind,
          removed: removed.rowCount ?? 0,
          parent: null,
          retain: false,
          blocked: false,
          hasMore: removed.rowCount === 1,
        });
      }
      if (kind === 'native_source_capture') {
        const capture =
          reinspectEverythingCapture === undefined
            ? await nativeCapture.run(tx, args)
            : {
                id: reinspectEverythingCapture,
                collectionId: builtinCollectionId(accountId, { kind: 'everything' }),
              };
        if (!capture)
          return noEffect({ kind, removed: 0, parent: null, retain: false, blocked: false, nativeDone: true });
        const page = await retireNativeCollectionCapturePage(tx, {
          accountId,
          collectionId: capture.collectionId,
          captureId: capture.id,
          episode: { kind: 'terminal' },
        });
        const blocked = page.status === 'blocked' || page.status === 'unavailable';
        const value: OwnedGraphPage = {
          kind,
          removed: 'removed' in page ? page.removed : 0,
          parent: capture.id,
          retain: false,
          blocked,
          nativeDone: page.status !== 'progress',
          ...(blocked
            ? {
                pendingCollection: capture.collectionId,
                nativeHoldBlocked: page.status === 'blocked' && page.reason === 'live_hold',
              }
            : {}),
        };
        if (value.removed === 0) return noEffect(value);
        return {
          value,
          events: [
            {
              type: 'com.rezics.library.account-graph.purged.v1',
              subject: accountId,
              data: { accountId, kind, removed: value.removed },
            },
          ],
        };
      }
      if (kind === 'collectionLocal') {
        if (parent === null) throw new TypeError('Collection cleanup requires an exact parent');
        const page = await purgeTerminalCollectionPage(tx, { accountId, collectionId: parent });
        const value: OwnedGraphPage = {
          kind,
          removed: page.removed,
          parent,
          retain: false,
          blocked: page.status === 'retained',
          collectionDone: page.status === 'purged' || page.status === 'stale',
        };
        if (page.removed === 0) return noEffect(value);
        return {
          value,
          events: [
            {
              type: 'com.rezics.library.account-graph.purged.v1',
              subject: accountId,
              data: { accountId, kind, removed: page.removed },
            },
          ],
        };
      }
      if (kind === 'sessions' || kind === 'collections') {
        const query = { ...args, after_id: after };
        const row: OwnedParent | null =
          kind === 'sessions'
            ? ((await session.run(tx, query)) as OwnedParent | null)
            : ((await collection.run(tx, query)) as OwnedParent | null);
        return noEffect({
          kind,
          removed: 0,
          parent: row?.id ?? null,
          retain: row !== null && 'retain' in row && row.retain === true,
          // The locked local disposer distinguishes real custody from historical visibility.
          blocked: false,
        });
      }
      let removed: number;
      let hasMore = false;
      if (kind === 'vndb_import') {
        removed =
          (
            await tx.query(
              `DELETE FROM library.vndb_import WHERE route=$1 AND account_id=$2
          AND upload_id=(SELECT upload_id FROM library.vndb_import WHERE route=$1 AND account_id=$2 ORDER BY upload_id LIMIT 1)`,
              [route, accountId],
            )
          ).rowCount ?? 0;
        hasMore = removed === 1;
      } else if (kind in childQueries()) {
        if (parent === null) throw new TypeError('Graph child requires an exact parent');
        // Fixed dispatch, never runtime SQL construction or a table-name query API.
        const query = { ...args, parent_id: parent };
        switch (kind) {
          case 'units':
            removed = (await units.run(tx, query)).length;
            break;
          case 'changes':
            removed = (await changes.run(tx, query)).length;
            break;
          case 'members':
            removed = (await members.run(tx, query)).length;
            break;
          case 'canonicalFacts':
            removed = (await canonicalFacts.run(tx, query)).length;
            break;
          case 'canonicalState':
            removed = (await canonicalState.run(tx, query)) ? 1 : 0;
            break;
          case 'collectionHistory':
            removed = (await collectionHistory.run(tx, query)).length;
            break;
          case 'sessionDelete':
            removed = (await sessionDelete.run(tx, query)) ? 1 : 0;
            break;
          case 'collectionDelete':
            removed = (await collectionDelete.run(tx, query)) ? 1 : 0;
            break;
          case 'collectionRetain':
            removed = (await collectionRetain.run(tx, query)) ? 1 : 0;
            break;
          default:
            throw new TypeError('Invalid graph child');
        }
      } else {
        if (!isOwnedQueryKind(kind)) throw new TypeError('Invalid graph namespace');
        if (kind === 'owner_index_control') {
          const collection = builtinCollectionId(accountId, { kind: 'everything' });
          const keys = [route, collection, accountId];
          const generation = (
            await tx.query<{ generation: string }>(
              `SELECT generation FROM library.canonical_source_generation
             WHERE route=$1 AND collection_id=$2 AND logical_owner_id=$3 ORDER BY generation LIMIT 1 FOR UPDATE`,
              keys,
            )
          ).rows[0];
          if (generation) {
            const selected = [route, collection, generation.generation];
            const held = await tx.query(
              'SELECT 1 FROM library.identity_scope_plan WHERE route=$1 AND collection_id=$2 LIMIT 1',
              [route, collection],
            );
            if (held.rowCount)
              return noEffect({
                kind,
                removed: 0,
                parent: null,
                retain: true,
                blocked: true,
                pendingCollection: collection,
              });
            const rows = await tx.query(
              `WITH keys AS MATERIALIZED (SELECT canonical_subject_id,stored_subject_id,driver,fact_id
                 FROM library.canonical_source_reference WHERE route=$1 AND collection_id=$2 AND generation=$3
                 ORDER BY canonical_subject_id,stored_subject_id,driver,fact_id LIMIT 100)
               DELETE FROM library.canonical_source_reference r USING keys k
               WHERE r.route=$1 AND r.collection_id=$2 AND r.generation=$3 AND
                (r.canonical_subject_id,r.stored_subject_id,r.driver,r.fact_id)=
                (k.canonical_subject_id,k.stored_subject_id,k.driver,k.fact_id)`,
              selected,
            );
            removed = rows.rowCount ?? 0;
            if (removed === 0) {
              const absences = await tx.query(
                `WITH keys AS MATERIALIZED (SELECT canonical_subject_id,stored_subject_id,label_id
                   FROM library.identity_scope_label_absence WHERE (route,collection_id,generation)=($1,$2,$3)
                   ORDER BY canonical_subject_id,stored_subject_id,label_id LIMIT 100)
                 DELETE FROM library.identity_scope_label_absence a USING keys k
                 WHERE (a.route,a.collection_id,a.generation)=($1,$2,$3) AND
                   (a.canonical_subject_id,a.stored_subject_id,a.label_id)=
                   (k.canonical_subject_id,k.stored_subject_id,k.label_id)`,
                selected,
              );
              removed = absences.rowCount ?? 0;
            }
            if (removed === 0) {
              const head = await tx.query(
                'DELETE FROM library.canonical_source_head WHERE route=$1 AND collection_id=$2 AND generation=$3',
                selected,
              );
              await tx.query(
                'DELETE FROM library.canonical_source_generation WHERE route=$1 AND collection_id=$2 AND generation=$3',
                selected,
              );
              removed = 1 + (head.rowCount ?? 0);
            }
            hasMore = true;
          } else {
            // At most the two retained Source fences, under the terminal owner lock.
            const scopes = await tx.query(
              'DELETE FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2 AND logical_owner_id=$3',
              keys,
            );
            const control = await ownedQueries().owner_index_control.run(tx, args);
            removed = (scopes.rowCount ?? 0) + (Array.isArray(control) ? control.length : control == null ? 0 : 1);
          }
        } else {
          // Bulk targets require verified dispositions; the remaining statements share the owner input.
          const ownerResult = await ownedQueries()[kind].run(tx, args);
          removed = Array.isArray(ownerResult) ? ownerResult.length : ownerResult == null ? 0 : 1;
        }
        // The final writer barrier itself advances the native account fence. Dispose controls AFTER it.
        if (kind === 'fact_source_head') {
          const controls = (await nativeFences.run(tx, args)).length;
          removed += controls;
          hasMore = controls >= 98;
        }
        if (
          kind === 'collection_listing_history' ||
          kind === 'passage_notebook_import' ||
          kind === 'yearly_completion_goals' ||
          kind === 'collection_reading_choice' ||
          kind === 'reading_match' ||
          kind === 'private_withdrawal' ||
          kind === 'resource' ||
          kind === 'resource_target'
        )
          hasMore = removed >= 100;
        if (kind === 'fic' || kind === 'reading_day') {
          // Appended phases also own native sources. After the last deletion,
          // drain any account fence recreated since the fact-source-head phase.
          if (removed) hasMore = true;
          else {
            removed = (await nativeFences.run(tx, args)).length;
            hasMore = removed >= 98;
          }
        }
      }
      const value = { kind, removed, parent: null, retain: false, blocked: false, ...(hasMore ? { hasMore } : {}) };
      return {
        value,
        events: [
          {
            type: 'com.rezics.library.account-graph.purged.v1',
            subject: accountId,
            data: { accountId, kind, removed },
          },
        ],
      };
    },
  );
  return result.value;
}

/** Caller holds the root lock and owns account/terminal admission. Never cascade an unbounded child set. */
async function removeCopyArchivePage(
  tx: import('../command/command.ts').CommandTransaction,
  route: number,
  accountId: string,
  id: string,
) {
  let budget = COPY_ARCHIVE_LIMITS.cleanup,
    removed = 0;
  for (const child of [
    { table: 'library.copy_archive_progress_apply', key: 'review_id' },
    { table: 'library.copy_archive_progress_review', key: 'review_id' },
    { table: 'library.copy_archive_row', key: 'ordinal' },
  ]) {
    if (!budget) break;
    const count = await tx.query(
      `WITH keys AS MATERIALIZED (SELECT ${child.key} FROM ${child.table}
      WHERE route=$1 AND account_id=$2 AND upload_id=$3 ORDER BY ${child.key} LIMIT $4)
      DELETE FROM ${child.table} child USING keys k WHERE child.route=$1 AND child.account_id=$2
        AND child.upload_id=$3 AND child.${child.key}=k.${child.key}`,
      [route, accountId, id, budget],
    );
    const countRemoved = count.rowCount ?? 0;
    removed += countRemoved;
    budget -= countRemoved;
  }
  const root = await tx.query(
    `DELETE FROM library.copy_archive_upload u
    WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND NOT EXISTS
    (SELECT 1 FROM library.copy_archive_row r WHERE r.route=u.route AND r.account_id=u.account_id
      AND r.upload_id=u.upload_id)
      AND NOT EXISTS (SELECT 1 FROM library.copy_archive_progress_review r
        WHERE r.route=u.route AND r.account_id=u.account_id AND r.upload_id=u.upload_id)
      AND NOT EXISTS (SELECT 1 FROM library.copy_archive_progress_apply a
        WHERE a.route=u.route AND a.account_id=u.account_id AND a.upload_id=u.upload_id)`,
    [route, accountId, id],
  );
  return { removed: removed + (root.rowCount ?? 0) };
}
