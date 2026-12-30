import { memoizedValue } from '../memoized.ts';
import type { Pool } from 'pg';
import { createAccess, recordLateErasureItem, resolveLateErasureItem } from './access-port.ts';
import { runCommand, noEffect } from '../command/command.ts';
import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Effect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readDocument } from './document-read.ts';
import type { MediaStorage } from './media-storage.ts';
import type { MediaId } from './model.ts';
import erase from './erase-content.sql';
import eraseField from './erase-authored-field.sql';
import page from './account-erasure-uploads-page.sql';
import add from './account-erasure-uploads-add.sql';
import remove from './account-erasure-uploads-remove.sql';
import readMedia from './account-erasure-uploads-media.sql';
import eraseCredit from './account-erasure-uploads-credit.sql';
import readPost from './account-erasure-uploads-post.sql';
import { purgeObject } from './erasure-job.ts';
import { lockErasureFence } from './erasure-fence.ts';
import { markAccountErasureFound, noteAccountErasureFound } from './account-erasure-progress.ts';
import { knowledgeMediaRetentionSelection } from './knowledge-media-selection.ts';

export type UploadErasureCursor = Readonly<{ phase: 'media' | 'fields'; after: string | null }>;
const pageSize = 50;
const first = '00000000-0000-0000-0000-000000000000';
function access() {
  return memoizedValue(access, () => createAccess({ actions: new Map([['subject:read', { anonymous: true }]]) }));
}

function route(id: string): number {
  const result = routeOf(id);
  if (result === null) throw new TypeError('Invalid account upload erasure identity');
  return result;
}

type UploadDisposition = 'absent' | 'erased' | 'retained' | 'pending';

/** Apply one upload locator's disposition. The caller removes its locator only after
 * the disposition is complete; an erased media prefix is therefore the delivery proof.
 */
export async function eraseAccountUploadItem(
  deps: { pool: Pool; storage: MediaStorage },
  accountId: string,
  phase: 'media' | 'fields',
  id: string,
): Promise<UploadDisposition> {
  const sourceRoute = route(id);
  if (phase === 'media') {
    // Hold the same row as all claim, publication, adoption and collection
    // commands until the disposition commits. A late claim cannot lose its bytes.
    const decision = await runCommand<UploadDisposition>(
      deps.pool,
      { maintenance: true, partition: partitionOf(sourceRoute) },
      async (tx) => {
        const source = await readMedia.run(tx, { route: sourceRoute, id });
        if (!source || source.uploader_id !== accountId) return noEffect('absent');
        if (source.erased && !source.trashed) return noEffect('erased');
        if (source.collection_pending) return noEffect('pending');
        if (source.wiki_adopted) {
          if (!source.wiki_credit_erased) await eraseCredit.run(tx, { route: sourceRoute, id, account_id: accountId });
          return noEffect('retained');
        }
        if (
          source.claimed_realm_id ||
          (source.claimed_at && (source.purpose === 'zone-avatar' || source.purpose === 'zone-header-artwork'))
        )
          return noEffect('retained');
        if (source.claimed_item_id) {
          const post = await readPost.run(tx, { route: sourceRoute, id: source.claimed_item_id });
          if (post && post.author_account_id !== accountId) return noEffect('retained');
          if (post?.availability === 'available' && post.visibility === 'published') return noEffect('retained');
          if (post?.availability !== 'erased') return noEffect('pending');
        }
        if (source.purpose === 'knowledge-image') {
          const selection = await knowledgeMediaRetentionSelection(tx, sourceRoute, source.container_id);
          if (selection?.disposition === 'pending') return noEffect('pending');
          if (
            selection?.disposition === 'retained' &&
            source.knowledge_publication_generation !== null &&
            source.knowledge_publication_generation === String(selection.lifecycle_generation)
          )
            return noEffect('retained');
        }
        const parameters = { kind: 'media', route: sourceRoute, id, deleted_at: null };
        await tx.query(
          erase.sql,
          erase.params.map((name) => parameters[name as keyof typeof parameters]),
        );
        return noEffect('erased');
      },
    );
    if (decision.value === 'erased') await purgeObject(deps.pool, deps.storage, id as MediaId);
    return decision.value;
  }

  // Worker adapter budget: the same wall-clock source bounds this read's deadline.
  const visible = await readDocument(
    { pool: deps.pool, access: access(), routeKey: new Uint8Array(), now: Date.now },
    id,
    {
      actor: { kind: 'anonymous' },
      deadline: Date.now() + 30_000,
    },
  );
  if (visible) return 'retained';
  await runCommand(deps.pool, { maintenance: true, partition: partitionOf(sourceRoute) }, async (tx) => {
    await eraseField.run(tx, { route: sourceRoute, id, author_id: accountId });
    return noEffect(null);
  });
  return 'erased';
}

/** Platform cleanup under the committed account-erasure obligation. Locator reads and
 * source writes are separate partition commands; no connection crosses that boundary. */
export async function eraseAccountUploadsPage(
  deps: { pool: Pool; storage: MediaStorage },
  accountId: string,
  cursor: UploadErasureCursor | null,
): Promise<{ next: UploadErasureCursor | null; found: number; pending: number }> {
  const home = route(accountId);
  if (cursor && cursor.phase !== 'media' && cursor.phase !== 'fields') throw new TypeError('Invalid upload cursor');
  if (cursor?.after) route(cursor.after);
  const phase = cursor?.phase ?? 'media';
  const after = cursor?.after ?? first;
  const rows = await runCommand(deps.pool, { maintenance: true, partition: partitionOf(home) }, async (tx) =>
    noEffect(await page.run(tx, { route: home, account_id: accountId, phase, after, limit: pageSize })),
  );
  const keys = rows.value;
  if (keys.length) await noteAccountErasureFound(deps, accountId, phase === 'media' ? 'delivery' : 'content');
  let pending = 0;
  const pendingIds = new Set<string>();
  const retained = new Set<string>();
  for (const key of keys) {
    if (phase === 'media') {
      const disposition = await eraseAccountUploadItem(deps, accountId, phase, key.id);
      if (disposition === 'retained') retained.add(key.id);
      if (disposition === 'pending') {
        pending++;
        pendingIds.add(key.id);
      }
    } else {
      if ((await eraseAccountUploadItem(deps, accountId, phase, key.id)) === 'retained') retained.add(key.id);
    }
  }
  const found = keys.length;
  let next: UploadErasureCursor | null = null;
  if (found === pageSize) next = { phase, after: keys.at(-1)!.id };
  else if (phase === 'media') next = { phase: 'fields', after: null };
  if (phase === 'media' || phase === 'fields') {
    await runCommand(deps.pool, { maintenance: true, partition: partitionOf(home) }, async (tx) => {
      await remove.run(tx, {
        route: home,
        account_id: accountId,
        phase,
        ids: keys.filter((r) => !retained.has(r.id) && !pendingIds.has(r.id)).map((r) => r.id),
      });
      return noEffect(null);
    });
  }
  return { next, found, pending };
}

/** Event projection keeps account-home ownership seeks independent of source-partition growth. */
export function createAccountUploadIndexEffect(pool: Pool, storage?: MediaStorage): Effect {
  const imported = 'com.rezics.content.media.import-requested.v1';
  const field = 'com.rezics.content.authored-field.created.v1';
  const types = ['com.rezics.content.media.reserved.v1', imported, field];
  return {
    name: 'content_account_upload_index',
    types,
    async run(event: CloudEvent) {
      const data = event.data as Record<string, unknown>;
      const id = (data.mediaId ?? data.id) as string;
      const sourceRoute = route(id);
      let accountId = (data.actorId ?? data.authorId) as string;
      if (event.type === imported) {
        // Import work carries only the ID. Recover the native uploader even if
        // the reservation committed before its HTTP locator could be written.
        const source = await runCommand(pool, { maintenance: true, partition: partitionOf(sourceRoute) }, async (tx) =>
          noEffect(await readMedia.run(tx, { route: sourceRoute, id })),
        );
        if (!source.value || source.value.purpose !== 'cover') return;
        accountId = source.value.uploader_id;
      }
      const accountRoute = route(accountId);
      const phase = event.type === field ? 'fields' : 'media';
      const locator = `${phase}:${id}`;
      const result = await runCommand(pool, { maintenance: true, partition: partitionOf(accountRoute) }, async (tx) => {
        if (await lockErasureFence(tx, accountId)) {
          await recordLateErasureItem(tx, { accountId, participant: 'content', locator });
          await markAccountErasureFound(tx, accountId, phase === 'media' ? 'delivery' : 'content');
          return {
            value: true,
            events: [{ type: 'com.rezics.access.account-updated.v1', subject: accountId, data: { accountId } }],
          };
        }
        await add.run(tx, { route: accountRoute, account_id: accountId, phase, id });
        return noEffect(false);
      });
      if (result.value) {
        if (!storage) throw new Error('Late account upload erasure requires media storage');
        for (;;) {
          const disposition = await eraseAccountUploadItem({ pool, storage }, accountId, phase, id);
          if (disposition !== 'pending') break;
          await DBOS.sleep(600_000);
        }
        await resolveLateErasureItem({ pool }, { accountId, participant: 'content', locator });
      }
    },
  };
}
