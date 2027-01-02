import { positionKey } from './position-key';
import type { KernelClient } from '@rezics/client';
import { realmHomePath } from '../community/realm-destination';
import { accountOf } from '../features/pages/account-profile-reading';
import { followListQuery, getFollowList, type FollowListKind } from '../library/follow-transport';
import { libraryListQuery } from '../library/read-query';
import { readLibraryResult, StaleCursorError } from '../library/read-result';
import type { LibraryLabel } from '../library/subject-summary';
import { m } from '../paraglide/messages.js';
import { accountHref, subjectHref } from '../subject/subject-href';
import {
  mergePages,
  scopedFeed,
  type BookPosition,
  type GamePosition,
  type FeedDefinition,
  type FeedPage,
  type FeedSource,
  type Frontier,
} from './model';
import { acceptsSocial, readSocialEntries } from './social';
import { acceptsWork, readWorkEntries } from './works';

type Reader = {
  client: KernelClient;
  publicClient: KernelClient;
  authorization: string;
  locale: string;
  signal: AbortSignal;
};

// A transport interruption can be retried in place. A withdrawn population must retire
// the preceding private windows, even if another population can still answer.
export class FeedAccessChanged extends Error {}

function checkAccess(status: number) {
  if (status === 401 || status === 403 || status === 404 || status === 410) throw new FeedAccessChanged();
}

type Page = { sources: FeedSource[]; next: string | null };
type Population = Exclude<keyof Frontier, 'books' | 'games'>;
const label = (value?: LibraryLabel) => (typeof value === 'string' ? value : value?.value)?.trim();

function fromSubject(
  target: { id: string; type: string; types?: readonly string[] | undefined; label?: LibraryLabel | undefined },
  locale: string,
): FeedSource {
  const title = label(target.label) || m.subject_value_unlabelled({}, { locale: locale as never });
  return {
    id: target.id,
    kind: 'subject',
    type: target.type,
    types: target.types ?? [target.type],
    title,
    href: subjectHref({ id: target.id, label: title }, locale).href,
  };
}

async function followed(
  reader: Reader,
  kind: FollowListKind | undefined,
  cursor: string | undefined,
  size: number,
): Promise<Page> {
  const { client, authorization, signal, locale } = reader;
  const result = await getFollowList(client, authorization, followListQuery(cursor, size, kind), signal);
  checkAccess(result.status);
  const page = readLibraryResult(result);
  if (page.follows.length > size) throw new Error('Invalid Follow page');
  const sources: FeedSource[] = [];
  for (const edge of page.follows) {
    const { target, targetType, targetId: id, destination } = edge;
    if (edge.state !== 'following' || !target || !('id' in target)) continue;
    if (targetType === 'subject' && 'displayName' in target) {
      const title = target.displayName?.trim() || m.discovery_unnamed_account({}, { locale: locale as never });
      sources.push({
        id,
        kind: 'subject',
        title,
        accountId: target.id,
        followedAt: edge.updatedAt,
        href: subjectHref({ id, label: '' }, locale).href,
      });
      continue;
    }
    if (!('type' in target)) continue;
    if (targetType === 'subject') {
      if (target.id === id) sources.push(fromSubject(target, locale));
      continue;
    }
    if (target.id !== id || !('label' in target)) continue;
    const title = label(target.label);
    if (!title) continue;
    if (targetType === 'realm' && destination?.kind === 'realm' && destination.realmId === id)
      sources.push({ kind: 'realm', id, title, href: '/' + locale + realmHomePath(id, destination.address) });
    if (targetType === 'collection')
      sources.push({ kind: 'collection', id, title, href: '/' + locale + '/collections/' + encodeURIComponent(id) });
  }
  return { sources, next: page.next };
}

async function members(reader: Reader, collectionId: string, cursor: string | undefined, size: number): Promise<Page> {
  const { client, locale, signal } = reader;
  const result = await client.collections({ collectionId }).members.get({
    query: libraryListQuery(cursor, size),
    fetch: { signal, cache: 'no-store', redirect: 'manual' },
  });
  checkAccess(result.status);
  const page = readLibraryResult(result);
  if (!('members' in page)) throw new Error('Collection preparing');
  if (page.members.length > size) throw new Error('Invalid Collection page');
  return {
    sources: page.members.flatMap(({ subject, subjectId }) =>
      subject && subject.id === subjectId ? [fromSubject(subject, locale)] : [],
    ),
    next: page.next,
  };
}

// A Person may have no channel. Only the owner's exact current binding supplies an account id.
async function resolveChannel(reader: Reader, source: FeedSource, feed: FeedDefinition) {
  if (
    source.accountId ||
    source.kind !== 'subject' ||
    !feed.sources.some((kind) => kind === 'channels' || kind === 'authors')
  )
    return source;
  if (
    ![source.type, ...(source.types ?? [])].some(
      (type) => type === 'schema:Person' || type === 'schema:Organization' || type === 'schema:SoftwareApplication',
    )
  )
    return source;
  const result = await reader.publicClient.accounts.get({
    query: { agent: source.id },
    fetch: { signal: reader.signal, cache: 'no-store', redirect: 'manual' },
  });
  if (result.status === 404) return source;
  if (result.status !== 200 || !result.data) throw new Error('Channel unavailable');
  const account = accountOf(result.data);
  if (!account || account.subject?.id !== source.id) return source;
  return {
    ...source,
    accountId: account.id,
    ...(feed.sources.includes('channels') && account.handle
      ? { title: account.displayName || '@' + account.handle, href: accountHref(reader.locale, account.handle) }
      : {}),
  };
}

function selector(feed: FeedDefinition): FollowListKind | undefined {
  const kinds = new Set(
    feed.sources.map((kind) => (kind === 'realms' ? 'realm' : kind === 'collections' ? 'collection' : 'subject')),
  );
  return kinds.size === 1 ? [...kinds][0] : undefined;
}

export async function readFeedPage(
  reader: Reader,
  feed: FeedDefinition,
  cursor: Frontier,
  preview: boolean,
): Promise<FeedPage> {
  const { client, publicClient, locale, signal } = reader;
  const following = scopedFeed(feed, false);
  const selected = scopedFeed(feed, true);
  // A null frontier stays exhausted while the other populations keep advancing.
  const next: Frontier = {};
  function exhausted(key: Population) {
    if (cursor[key] !== null) return false;
    next[key] = null;
    return true;
  }
  const pages: { key: Population; feed: FeedDefinition; read: Promise<Page> }[] = [];
  // Each work kind belongs to one population. A mixed feed can hold both independently.
  const books = selected?.sources.includes('books') ? 'members' : 'follows';
  const games = selected?.sources.includes('games') ? 'members' : 'follows';
  if (cursor.games && (preview || !feed.sources.includes('games') || cursor[games] === null))
    throw new StaleCursorError();
  if (cursor.books && (preview || !feed.sources.includes('books') || cursor[books] === null))
    throw new StaleCursorError();
  const size = preview ? 12 : feed.events.some((event) => event === 'updates' || event === 'releases') ? 4 : 8;
  if (following) {
    // Keep the two native account cursors independent. Neither account kind can starve the other.
    const channels = following.sources.length === 1 && following.sources[0] === 'channels';
    if (!exhausted('follows'))
      pages.push({
        key: 'follows',
        feed: following,
        read: followed(
          reader,
          channels ? 'actor' : selector(following),
          cursor.follows ?? undefined,
          channels ? size / 2 : size,
        ),
      });
    if (channels && !exhausted('organizations'))
      pages.push({
        key: 'organizations',
        feed: following,
        read: followed(reader, 'organization', cursor.organizations ?? undefined, size / 2),
      });
  }
  if (selected && feed.collectionId && !exhausted('members'))
    pages.push({
      key: 'members',
      feed: selected,
      read: members(reader, feed.collectionId, cursor.members ?? undefined, size),
    });
  const results = await Promise.allSettled(pages.map((page) => page.read));
  signal.throwIfAborted();
  const admitted = results.some((result) => result.status === 'fulfilled');
  // An initial mixed read can still show its independently admitted sources.
  if (!admitted || Object.keys(cursor).length) {
    for (const result of results)
      if (
        result.status === 'rejected' &&
        (result.reason instanceof FeedAccessChanged || result.reason instanceof StaleCursorError)
      )
        throw result.reason;
  }
  if (!admitted) throw new Error('Feed sources unavailable');
  const page: FeedPage = { entries: [], sources: [], next: null, partial: false };
  const onPartial = () => {
    page.partial = true;
  };
  const work: Array<{ source: FeedSource; rule: FeedDefinition; position?: BookPosition | GamePosition }> = [];
  for (const [index, result] of results.entries()) {
    const { key, feed: rule } = pages[index]!;
    if (result.status === 'rejected') {
      page.partial = true;
      next[key] = null;
      continue;
    }
    next[key] = result.value.next;
    const unique = new Map(result.value.sources.map((source) => [source.kind + ':' + source.id, source]));
    const pending = [
      ...(key === books ? cursor.books ?? [] : []),
      ...(key === games ? cursor.games ?? [] : []),
    ];
    if (pending.length) {
      const admitted = new Set(
        [...unique.values()].filter((item) => item.kind === 'subject').map((item) => positionKey(item.id)),
      );
      if (pending.some(({ source }) => !admitted.has(source))) throw new StaleCursorError();
    }
    for (const source of unique.values()) {
      const position = pending.find((item) => source.kind === 'subject' && positionKey(source.id) === item.source);
      if (pending.length && !position) continue;
      work.push({
        source: { ...source, via: [key === 'members' ? 'collection' : 'following'] },
        rule,
        ...(position ? { position } : {}),
      });
    }
  }
  if ((cursor.books || cursor.games) && page.partial) throw new Error('Feed sources unavailable');
  for (let index = 0; index < work.length; index += 2) {
    signal.throwIfAborted();
    const rows = await Promise.all(
      work.slice(index, index + 2).map(async ({ source, rule, position }) => {
        let current = source;
        try {
          if (!position) current = await resolveChannel(reader, source, rule);
        } catch {
          signal.throwIfAborted();
          page.partial = true;
        }
        const social = !position && acceptsSocial(current, rule);
        const works = acceptsWork(current, rule);
        if (position && !works) throw new StaleCursorError();
        if (!social && !works) return;
        const reads: ReturnType<typeof readWorkEntries>[] = [];
        if (!preview && social)
          reads.push(
            readSocialEntries(client, current, rule, locale, signal, onPartial).then((entries) => ({
              entries,
              next: null,
            })),
          );
        if (!preview && works)
          reads.push(readWorkEntries(publicClient, current, rule, locale, signal, onPartial, position));
        const roles = rule.sources.filter((kind) => {
          const single = { ...rule, sources: [kind] };
          return acceptsSocial(current, single) || acceptsWork(current, single);
        });
        return { current, roles, position, results: await Promise.allSettled(reads) };
      }),
    );
    for (const row of rows) {
      if (!row) continue;
      page.sources.push({ ...row.current, roles: row.roles });
      for (const result of row.results) {
        if (result.status === 'rejected') {
          if (row.position || result.reason instanceof StaleCursorError) throw result.reason;
          page.partial = true;
          continue;
        }
        if (result.value.next) {
          if ('versions' in result.value.next) (next.games ??= []).push(result.value.next);
          else (next.books ??= []).push(result.value.next);
        }
        for (const { credits, publication, ...entry } of result.value.entries) {
          // Channel reads check the actual author ID. Discussion subjects and Realms are context only.
          const roles = entry.event === 'posts' || entry.event === 'replies' ? ['author' as const] : credits;
          const source = {
            ...row.current,
            ...(roles ? { credits: roles } : {}),
            ...(publication ? { publication } : {}),
          };
          page.entries.push({ ...entry, source });
        }
      }
    }
  }
  signal.throwIfAborted();
  for (const [kind, population] of [['books', books], ['games', games]] as const) {
    if (!next[kind]) continue;
    const held = cursor[population];
    if (held) next[population] = held;
    else delete next[population];
  }
  return { ...mergePages([page]), next: Object.values(next).some(Boolean) ? next : null };
}
