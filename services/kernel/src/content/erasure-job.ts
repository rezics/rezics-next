import type { Pool } from 'pg';
import { noEffect, runCommand } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { erasureEvent } from './account-erasure-event.ts';
import variants from './account-erasure-media-variants.sql';
import confirmPurge from './confirm-media-purge.sql';
import { withConnection } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { MediaStorage } from './media-storage.ts';
import type { MediaId } from './model.ts';
import readErasedMedia from './read-erased-media.sql';

export type PurgeOutcome = Readonly<{ mediaId: MediaId; outcome: 'purged' | 'already_absent' | 'fenced' }>;
export type ErasureJob = Readonly<{ purgeObject(mediaId: MediaId): Promise<PurgeOutcome> }>;
export function createErasureJob(pool: Pool, storage: MediaStorage): ErasureJob {
  return Object.freeze({ purgeObject: (mediaId: MediaId) => purgeObject(pool, storage, mediaId) });
}

/** Trusted cleanup of an already committed, irreversible media decision. This
 * read neither authorizes erasure nor depends on the uploader's current access.
 */
export async function purgeObject(
  pool: Pool, storage: MediaStorage, mediaId: MediaId, accountErasure = false,
): Promise<PurgeOutcome> {
  const route = routeOf(mediaId);
  if (route === null) throw new RangeError('Erasure job requires a routable media ID');
  const { media, keys } = await withConnection(pool, async (client) => {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    try {
      const anchor = await readPartition(client, partitionOf(route));
      if (!anchor || anchor.writeState === 'moved' || (accountErasure && anchor.writeState !== 'active')) throw new Error('Content partition is unavailable');
      const row = await readErasedMedia.run(client, { route, media_id: mediaId });
      const keys = accountErasure && !storage.prefixEmpty
        ? (await client.query<{ key: string }>(
            variants.sql, nativeQueryValues(variants, { route, media_id: mediaId }),
          )).rows.map((v) => v.key)
        : [];
      if (keys.length > 12 || keys.some((key) => !key.startsWith(`m/${mediaId}/`)))
        throw new Error('Invalid media variant inventory');
      await client.query('COMMIT');
      return { media: row, keys };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
  if (!media) return { mediaId, outcome: 'already_absent' };
  if (media.trashed || (!media.erased && media.state !== 'rejected')) return { mediaId, outcome: 'fenced' };
  // Image/import publishers await all writes under the media row lock before
  // committing these terminal facts. No late output can follow this purge.
  // Release the read connection before the provider call.
  const prefix = `m/${mediaId}/`;
  try {
    await storage.deletePrefix(prefix);
    if (accountErasure) {
      if (storage.prefixEmpty) {
        if (!(await storage.prefixEmpty(prefix))) return { mediaId, outcome: 'fenced' };
      } else {
        for (const key of [`${prefix}original`, ...keys])
          if ((await storage.get(key)) !== null) return { mediaId, outcome: 'fenced' };
      }
    }
  } catch (error) {
    // A missing provider can outlive the SDK retry budget. Leave the native
    // owner and locator in place for the account worker's delayed sweep.
    if (accountErasure) return { mediaId, outcome: 'fenced' };
    throw error;
  }
  // Account erasure also confirms reservations and incomplete original writes.
  if (!media.storage_purged && (accountErasure || media.actual_byte_count !== null)) {
    await runCommand(pool, { maintenance: true, partition: partitionOf(route) }, async (tx) => {
      const { rows } = await tx.query<{ container_id: string; avatar: boolean }>(
        confirmPurge.sql,
        nativeQueryValues(confirmPurge, { route, media_id: mediaId }),
      );
      if (!rows[0]) return noEffect(null);
      if (accountErasure || rows[0].avatar) return { value: null, events: [erasureEvent()] };
      const data = { mediaId, containerId: rows[0].container_id };
      return { value: null, events: [{ type: 'com.rezics.content.media.purged.v1', subject: mediaId, data }] };
    });
  }
  return { mediaId, outcome: 'purged' };
}
