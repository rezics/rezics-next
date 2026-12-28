import { selectExactAccount } from '../kernel/mentions';
import type { KernelClient } from '@rezics/client';
import { checkDocument } from '@rezics/document';
import { replyParentExcerpt } from '../threads/reply-parent-excerpt';
import { threadLocation } from '../threads/thread-href';

import { type RealmAuthorFields, type RealmAuthorResult, realmIdPattern } from './realm-author';

type Failure = Exclude<RealmAuthorResult, { state: 'ready' }>;

function failed(status: number, missing: 'missing-author' | 'missing-realm'): Failure {
  return { state: status === 403 || status === 404 ? missing : 'unavailable' };
}

/** A self read is bound to the server session. Public searches still require an exact active handle. */
export async function loadRealmAuthor(
  client: KernelClient,
  locale: string,
  fields: RealmAuthorFields,
  signal: AbortSignal,
  principal?: string,
): Promise<RealmAuthorResult> {
  const options = { fetch: { signal, cache: 'no-store' as const } };
  async function resolveRealm(): Promise<Failure | { realmId: string; title: string }> {
    let realmId = fields.realm.toLowerCase();
    if (!realmIdPattern.test(realmId)) {
      const address = await client.realmAddresses({ address: realmId }).get(options);
      if (address.error) return failed(address.status, 'missing-realm');
      realmId = address.data.realmId;
    }
    const result = await client.realms({ realmId }).get(options);
    if (result.error) return failed(result.status, 'missing-realm');
    if (result.data.realm.realmId !== realmId) return { state: 'missing-realm' };
    return { realmId, title: result.data.realm.title };
  }
  async function resolveAccount() {
    if (fields.scope === 'self') {
      return principal && realmIdPattern.test(principal)
        ? { accountId: principal, handle: '' }
        : ({ state: 'unavailable' } as const);
    }
    const lookup = await client.accounts.get({ query: { handle: fields.author }, ...options });
    if (lookup.error) return failed(lookup.status, 'missing-author');
    return selectExactAccount(lookup.data.accounts, fields.author) ?? ({ state: 'missing-author' } as const);
  }
  const [realm, account] = await Promise.all([resolveRealm(), resolveAccount()]);
  if ('state' in realm) return realm;
  if ('state' in account) return account;
  const owner = client.accounts({ accountId: account.accountId });
  const query = {
    realmId: realm.realmId,
    limit: '10',
    ...(fields.order ? { order: fields.order } : {}),
    ...(fields.cursor ? { cursor: fields.cursor } : {}),
  };
  const page = { state: 'ready' as const, realmId: realm.realmId, realmTitle: realm.title, handle: account.handle };
  if (fields.kind === 'reply') {
    const result = await owner.posts.get({ query, ...options });
    if (result.error)
      return fields.cursor && (result.status === 400 || result.status === 422)
        ? { state: 'restart' }
        : failed(result.status, 'missing-realm');
    if (result.data.posts.some((post) => post.authorId !== account.accountId)) return { state: 'unavailable' };
    return {
      ...page,
      next: result.data.next,
      entries: result.data.posts.map((post) => ({
        id: post.id,
        at: post.createdAt,
        title: post.thread.title,
        href: threadLocation(locale, post.thread, undefined, post.id),
        excerpt: checkDocument(post.body) ? replyParentExcerpt(post.body) : '',
      })),
    };
  }
  const result = await owner.threads.get({ query: { ...query, kind: fields.kind }, ...options });
  if (result.error)
    return fields.cursor && (result.status === 400 || result.status === 422)
      ? { state: 'restart' }
      : failed(result.status, 'missing-realm');
  if (result.data.threads.some((thread) => thread.authorId !== account.accountId || thread.kind !== fields.kind))
    return { state: 'unavailable' };
  return {
    ...page,
    next: result.data.next,
    entries: result.data.threads.map((thread) => ({
      id: thread.id,
      title: thread.title,
      at: thread.createdAt,
      href: threadLocation(locale, thread),
      excerpt:
        thread.firstPost.availability === 'available' && checkDocument(thread.firstPost.body)
          ? replyParentExcerpt(thread.firstPost.body)
          : '',
    })),
  };
}
