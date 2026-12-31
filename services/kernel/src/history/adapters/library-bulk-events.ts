import { isDeepStrictEqual } from 'node:util';
import type { CommandTransaction } from '../../command/command.ts';
import { nativeSourceQuery } from '../../database/native-source-query.ts';
import { partitionOf } from '../../route/contract.ts';
import {
  ACCOUNT_ROLE_BITS,
  LIBRARY_BULK_TARGET_COMMAND_KIND,
  LIBRARY_BULK_TARGET_COMMAND_KIND_ID,
  type HistoryRegistry,
} from '../contract/index.ts';
import { bulkTargetLocator, bulkTargetWriter } from './library-bulk-receipt-owner.ts';
import { priorBulkReceiving } from './library-bulk-receipts.ts';
import { verifyCurrentHistoryReceiving } from './receiving.ts';
import eventSource from './library-bulk-event.sql';

const member = 'com.rezics.library.collection.member.changed.v1';
const deleted = 'com.rezics.library.entry.deleted.v1';
const updated = 'com.rezics.library.entry.updated.v1';
const follow = 'com.rezics.library.follow.updated.v1';
const changed = 'com.rezics.library.bulk.changed.v1';
const layouts = [[member], [deleted], [changed], [updated, changed], [updated, follow, changed]];
const unavailable = { ready: false, gap: 'library-bulk-target-event-unavailable' } as const;

/** A status transition can add a follow before the final bulk change.
 * Only the follow event carries the additional subject role. */
export function registerLibraryBulkEvents(history: HistoryRegistry) {
  for (const name of new Set(layouts.flat())) {
    const consumers =
      name === member
        ? ['content_feed_activity', 'library_member_listing']
        : name === follow
          ? ['library_follow_activity']
          : [];
    history.registerOwner({
      name,
      artifactType: 'outbox-event/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness(tx: CommandTransaction, artifact, barrier) {
        const { locator, partition, accounts } = artifact;
        const writer = bulkTargetWriter(artifact, barrier, name === follow);
        if (
          !writer?.owner ||
          locator.artifactType !== 'outbox-event/v1' ||
          locator.partitionNo !== partition ||
          (name !== member && (writer.owner !== writer.actor || partitionOf(writer.actor.accountRoute) !== partition))
        )
          return unavailable;
        const rows = await nativeSourceQuery(tx, eventSource, {
          partition_no: partition,
          position: locator.position.toString(),
          event_seq: locator.eventSeq,
          event_type: name,
          command_kind: LIBRARY_BULK_TARGET_COMMAND_KIND,
          kind_id: LIBRARY_BULK_TARGET_COMMAND_KIND_ID,
          owner_count: accounts.length,
          actor: writer.actor.accountId,
          principal: writer.principal.accountId,
          member: name === member,
          barrier_id: barrier.accountId,
          barrier_route: barrier.accountRoute,
          consumers,
        });
        const row = rows[0];
        if (
          rows.length !== 1 ||
          !row?.received ||
          !layouts.some(
            (slots) =>
              slots.length === row.eventCount &&
              slots[locator.eventSeq] === name &&
              isDeepStrictEqual(row.slots, slots),
          )
        )
          return unavailable;
        const receipt = bulkTargetLocator(partition, writer.actor.accountId, row.storageKey);
        if (!receipt) return unavailable;
        const receiptRoles =
          name === follow
            ? accounts.map((ref) => ({ ...ref, roles: ref.roles & ~ACCOUNT_ROLE_BITS.subject }))
            : accounts;
        if (
          !(await verifyCurrentHistoryReceiving(tx, barrier, {
            partition,
            locator: receipt,
            accounts: receiptRoles,
          })) ||
          (row.payloadState === 'minimized' && !(await priorBulkReceiving(tx, artifact)))
        )
          return unavailable;
        return { ready: true };
      },
    });
  }
}
