import { memoizedValue } from '../memoized.ts';
import type { Pool } from 'pg';
import { createAccess, recordLateErasureItem, resolveLateErasureItem } from './access-port.ts';
import { runCommand, noEffect, type CommandTransaction } from '../command/command.ts';
import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Effect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readDocument } from './document-read.ts';
import type { MediaStorage } from './media-storage.ts';
import type { MediaId } from './model.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { erasureEvent } from './account-erasure-event.ts';
import authority from './account-erasure-uploads-authority.sql';
import recover from './account-erasure-uploads-recover.sql';
import detach from './account-erasure-uploads-detach.sql';
import detachField from './account-erasure-uploads-detach-field.sql';
import readField from './account-erasure-uploads-field.sql';
import { lateOwners } from './account-erasure-late.ts';
import coverage from './account-erasure-coverage.sql';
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
import { markAccountErasureFound } from './account-erasure-progress.ts';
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

async function authorized(tx: CommandTransaction, accountId: string) {
  const result = await tx.query(authority.sql, nativeQueryValues(authority, {
    route: route(accountId), account_id: accountId,
  }));
  return result.rowCount === 1;
}

/** A retained public copy loses the account association in the same source
 * transaction. For a private upload the association remains recoverable until
 * the provider confirms removal of the prefix and the source is re-locked. */
export async function eraseAccountUploadItem(
  deps: { pool: Pool; storage: MediaStorage },
  accountId: string,
  phase: 'media' | 'fields',
  id: string,
): Promise<UploadDisposition> {
  const sourceRoute = route(id);
  const options = { maintenance: true as const, partition: partitionOf(sourceRoute) };
  const address = { route: sourceRoute, id, account_id: accountId };
  if (phase === 'media') {
    const decision = await runCommand<UploadDisposition>(deps.pool, options, async (tx) => {
      const placement = await tx.query<{ ready: boolean }>(coverage.sql);
      if (!placement.rows[0]?.ready) return noEffect('pending');
      const canErase = await authorized(tx, accountId);
      const source = await readMedia.run(tx, address);
      if (!source) return noEffect(canErase ? 'absent' : 'pending');
      if (source.uploader_id === null) {
        if (source.erased && source.storage_purged && !source.trashed) return noEffect('erased');
        if (!source.erased && source.claimed_at && (!source.wiki_adopted || source.wiki_credit_erased))
          return noEffect('retained');
        return noEffect('pending');
      }
      if (source.uploader_id !== accountId || source.collection_pending) return noEffect('pending');
      const retire = async () => {
        if (!canErase) return noEffect('pending' as const);
        if (source.erased && !source.trashed) return noEffect('erased' as const);
        const parameters = { kind: 'media', route: sourceRoute, id, deleted_at: null };
        const result = await tx.query(erase.sql, nativeQueryValues(erase, parameters));
        if (result.rowCount !== 1) return noEffect('pending' as const);
        return { value: 'erased' as const, events: [erasureEvent()] };
      };
      // A retained publication cannot revive an image its uploader withdrew.
      // End Trash recovery under the terminal fence before requesting a purge.
      if (source.erased) return retire();
      const retain = async () => {
        if (!canErase) return noEffect('retained' as const);
        if (source.wiki_adopted && !source.wiki_credit_erased) await eraseCredit.run(tx, address);
        const result = await tx.query(detach.sql, nativeQueryValues(detach, { ...address, purged: false }));
        if (result.rowCount !== 1) throw new Error('Cannot detach a retained media owner');
        return { value: 'retained' as const, events: [erasureEvent()] };
      };
      if (
        source.wiki_adopted ||
        source.claimed_realm_id ||
        (source.claimed_at &&
          (source.purpose === 'blog-image' ||
            source.purpose === 'zone-avatar' ||
            source.purpose === 'zone-header-artwork'))
      )
        return retain();
      if (!canErase) return noEffect('pending');
      if (source.claimed_item_id) {
        const post = await readPost.run(tx, { route: sourceRoute, id: source.claimed_item_id });
        if (post && post.author_account_id !== accountId) return retain();
        if (post?.availability === 'available' && post.visibility === 'published') return retain();
        if (post?.availability !== 'erased') return noEffect('pending');
      }
      if (source.purpose === 'knowledge-image') {
        const selection = await knowledgeMediaRetentionSelection(tx, sourceRoute, source.container_id);
        if (selection?.disposition === 'pending') return noEffect('pending');
        if (selection?.disposition === 'retained' && source.knowledge_publication_generation !== null &&
            source.knowledge_publication_generation === String(selection.lifecycle_generation)) return retain();
      }
      return retire();
    });
    if (decision.value === 'absent') {
      // Collection removes its row only after deleting the whole prefix. Never
      // use row absence to authorize another destructive call.
      try {
        return await deps.storage.prefixEmpty?.(`m/${id}/`) ? 'absent' : 'pending';
      } catch {
        return 'pending';
      }
    }
    if (decision.value !== 'erased') return decision.value;
    const result = await purgeObject(deps.pool, deps.storage, id as MediaId, true);
    if (result.outcome !== 'purged') return 'pending';
    const final = await runCommand<UploadDisposition>(deps.pool, options, async (tx) => {
      if (!(await authorized(tx, accountId))) return noEffect('pending');
      const current = await readMedia.run(tx, address);
      if (!current?.storage_purged || !current.erased || current.trashed) return noEffect('pending');
      if (current.uploader_id === null) return noEffect('erased');
      const result = await tx.query(detach.sql, nativeQueryValues(detach, { ...address, purged: true }));
      if (result.rowCount !== 1) return noEffect('pending');
      return { value: 'erased', events: [erasureEvent()] };
    });
    return final.value;
  }

  const visible = await readDocument(
    { pool: deps.pool, access: access(), routeKey: new Uint8Array(), now: Date.now },
    id, { actor: { kind: 'anonymous' }, deadline: Date.now() + 30_000 },
  );
  const { value } = await runCommand<UploadDisposition>(deps.pool, options, async (tx) => {
    if (!(await authorized(tx, accountId))) return noEffect('pending');
    const field = await readField.run(tx, { route: sourceRoute, id });
    if (!field) return noEffect('pending');
    if (field.author_account_id === null) return noEffect(field.availability === 'erased' ? 'erased' : 'retained');
    if (field.author_account_id !== accountId) return noEffect('pending');
    if (!visible) await eraseField.run(tx, { route: sourceRoute, id, author_id: accountId });
    const result = await tx.query(detachField.sql, nativeQueryValues(detachField, { ...address, visible: !!visible }));
    if (result.rowCount !== 1) throw new Error('Authored field disposition changed under lock');
    return { value: visible ? 'retained' : 'erased', events: [erasureEvent()] };
  });
  return value;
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
  const rows = await runCommand(deps.pool, { maintenance: true, partition: partitionOf(home) }, async (tx) => {
    if (!(await authorized(tx, accountId))) return noEffect(null);
    const address = { route: home, account_id: accountId };
    if (!cursor) await recover.run(tx, address);
    const keys = await page.run(tx, { ...address, phase, after, limit: pageSize });
    if (keys.length) await markAccountErasureFound(tx, accountId, phase === 'media' ? 'delivery' : 'content');
    return noEffect(keys);
  });
  const keys = rows.value;
  if (!keys) return { next: null, found: 0, pending: 1 };
  const completed: string[] = [];
  for (const key of keys) {
    if ((await eraseAccountUploadItem(deps, accountId, phase, key.id)) !== 'pending') completed.push(key.id);
  }
  const pending = keys.length - completed.length;
  const found = keys.length;
  let next: UploadErasureCursor | null = null;
  if (found === pageSize) next = { phase, after: keys.at(-1)!.id };
  else if (phase === 'media') next = { phase: 'fields', after: null };
  if (completed.length) {
    await runCommand(deps.pool, { maintenance: true, partition: partitionOf(home) }, async (tx) => {
      await remove.run(tx, {
        route: home,
        account_id: accountId,
        phase,
        ids: completed,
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
        const source = await runCommand(pool, { maintenance: true, partition: partitionOf(sourceRoute) }, async (tx) => {
          const facts = await readMedia.run(tx, { route: sourceRoute, id });
          if (facts && facts.purpose !== 'cover') throw new Error('Unexpected import media purpose');
          return noEffect(facts?.uploader_id ?? null);
        });
        const owner = source.value ?? (await lateOwners(pool, sourceRoute, `media:${id}`))[0];
        if (!owner) return;
        accountId = owner;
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
            events: [erasureEvent()],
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
