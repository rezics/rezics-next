import type { KernelClient } from '@rezics/client';
import { paths } from '@rezics/client';
import { checkDocument } from '@rezics/document';
import { isZoneRoute, PAGE_GLOBAL_CONTEXT, pickText, pickZoneName } from '@rezics/composition';
import type { PathTarget } from '@rezics/operations/paths';
import { readWithin } from '../kernel/read-deadline';
import { resolveAccount, routedId } from '../accounts/identity-lookup';
import { dynamicCollectionTitle } from '../library/dynamic-collection';
import { libraryFullQuery, readLibraryResult } from '../library/reads';
import { replyParentExcerpt } from '../threads/reply-parent-read';
import type { Locale } from '../paraglide/runtime.js';
import { exactPage, packageName } from './selection';

/** One owner read for a resource that may have no binding yet. Never take a display name from the URL. */
async function present(
  client: KernelClient,
  target: PathTarget,
  locale: Locale,
  signal: AbortSignal,
): Promise<PathTarget | null> {
  const { family, id } = target;
  const fetch = { signal, cache: 'no-store', redirect: 'error' } as const;
  if (family === 'plugin') return target;
  if (family === 'launcher-package') {
    if (!packageName.test(id)) return null;
    const { data } = await client.launcher.packages({ packageId: id }).get({ fetch });
    return data?.id === id ? { family, id, title: data.title } : null;
  }
  if (family === 'zone-page') {
    if (!routedId(target.zoneId) || !exactPage(id)) return null;
    const { data } = await client.zones({ id: target.zoneId }).configuration.get({ fetch });
    if (!data || data.zone.id !== target.zoneId || data.zone.deletedAt !== null) return null;
    const page = data.configuration.pages.find((page) => page.id === id);
    return page && isZoneRoute(page.route) && data.zone.navigation.some((item) => item.route === page.route)
      ? { family, id, zoneId: target.zoneId, route: page.route, title: pickZoneName(data.zone, locale).text }
      : null;
  }
  if (!routedId(id)) return null;
  switch (family) {
    case 'namespace': {
      const namespace = await paths(client).get(id, signal);
      return namespace.id === id ? { family, id, title: namespace.title } : null;
    }
    case 'zone': {
      const { data } = await client.zones({ id }).get({ fetch });
      return data?.zone.id === id ? { family, id, title: pickZoneName(data.zone, locale).text } : null;
    }
    case 'account': {
      const row = await resolveAccount(client, undefined, { ids: id }, signal);
      return row?.state === 'active' && row.id === id
        ? { family, id, title: row.displayName, ...(row.handle ? { handle: row.handle } : {}) }
        : null;
    }
    case 'realm': {
      const { data } = await client.realms({ realmId: id }).get({ fetch });
      const realm = data?.realm;
      return realm?.realmId === id && realm.state === 'active' ? { family, id, title: realm.title } : null;
    }
    case 'subject': {
      const { data } = await client.subjects({ id }).get({ fetch });
      if (
        data?.subject.id !== id ||
        data.subject.context !== PAGE_GLOBAL_CONTEXT ||
        (data.summary && data.summary.id !== id)
      )
        return null;
      return { family, id, title: data.summary?.label?.value || pickText(data.subject.labels, locale).text };
    }
    case 'collection': {
      const result = await client.collections({ collectionId: id }).get({ query: libraryFullQuery(), fetch });
      if (result.error || !result.data) return null;
      const { collection } = readLibraryResult(result);
      return collection.id === id ? { family, id, title: dynamicCollectionTitle(collection, locale) } : null;
    }
    case 'post': {
      const { data } = await client.posts({ id }).get({ fetch });
      const post = data?.post;
      if (post?.id !== id || post.availability !== 'available' || !checkDocument(post.body) || !routedId(post.threadId))
        return null;
      return { family, id, threadId: post.threadId, title: replyParentExcerpt(post.body) };
    }
    case 'thread': {
      const { data } = await client.threads({ id }).get({ fetch });
      const thread = data?.thread;
      return thread?.id === id && thread.availability === 'available' && thread.firstPost.availability === 'available'
        ? { family, id, title: thread.title ?? null }
        : null;
    }
    case 'conversation': {
      const { data } = await client.conversations({ id }).get({ query: {}, fetch });
      const conversation = data?.conversation;
      return data?.id === id &&
        conversation &&
        typeof conversation === 'object' &&
        'title' in conversation &&
        typeof conversation.title === 'string'
        ? { family, id, title: conversation.title }
        : null;
    }
  }
}

export async function targetProjection(client: KernelClient, target: PathTarget, locale: Locale, signal: AbortSignal) {
  return readWithin((bounded) => present(client, target, locale, bounded), signal, 2500).catch(() => {
    signal.throwIfAborted();
    return null;
  });
}
