import { createHash } from 'node:crypto';
import { documentTextOutsideSpoilers, normalizeReplyText, visibleTextExcerpt } from '@rezics/document';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import { MAX_DOCUMENT_BYTES, readCanonicalBody } from './document.ts';
import type { ReadContext } from './model.ts';
import { pagePostCandidates } from './post-pages.ts';
import {
  readThreadReplyMetadata,
  snapshot,
  type ContentReadDependencies,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import type { SelectionSearchPage } from './selection-search-schema.ts';
import body from './selection-search-body.sql';

type Discussion = { id: string; title: string | null };
type Window = {
  discussions: readonly Discussion[];
  nextCursor: string | null;
  coverage: SelectionSearchPage['coverage'];
};
type Search = {
  source: string;
  selection: object;
  phrase: string;
  includeOpenings?: boolean | undefined;
  cursor?: string | undefined;
};
type Key = { at: string; id: string };
type Retained = Parameters<RetainContentRead<NativePostMetadata>>[0];
const profile = { profile: 'search' } as const;
const POST_LIMIT = 24;
const HIT_LIMIT = 12;

function unavailable(): never {
  throw new ProblemError('dependency_unavailable');
}

function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function identity(page: Window) {
  const ids = page.discussions.map(({ id }) => id);
  if (ids.length > 25 || new Set(ids).size !== ids.length || ids.some((id) => routeOf(id) === null)) unavailable();
  return digest(page.discussions.map(({ id, title }) => [id, title]));
}

/** Select a canonical body only after current head, ancestors, Board, Realm and reader agree. */
async function inspect(
  deps: ContentReadDependencies,
  context: ReadContext,
  thread: Discussion,
  postId: string,
  epoch: number,
  includeOpenings: boolean,
  phrase: string,
) {
  let retain: Retained | undefined;
  const observed = await readThreadReplyMetadata(deps, thread.id, postId, context, (finish) => {
    retain = finish;
  });
  const post = observed.value;
  if (observed.anchor.epoch !== epoch) unavailable();
  if (!post || !retain || (post.visibility !== 'published' && post.visibility !== 'protected')) return;
  const opening = post.documentKind === 'opening';
  if (opening && !includeOpenings) return;
  let excerpt = opening && thread.title ? visibleTextExcerpt(thread.title, phrase) : undefined;
  let bytes = 0;
  const current = await retain(async (client) => {
    if (excerpt) return;
    const row = await nativeSourceQuery(client, body, {
      route: routeOf(thread.id)!,
      thread_id: thread.id,
      post_id: postId,
      revision_id: post.revisionId,
      sha256: post.sha256,
      remaining: MAX_DOCUMENT_BYTES,
    });
    if (!row?.body) unavailable();
    const source = Buffer.from(row.body);
    bytes = source.length;
    const document = readCanonicalBody(source, post.sha256);
    if (!document) unavailable();
    for (const run of documentTextOutsideSpoilers(document)) {
      excerpt = visibleTextExcerpt(run, phrase);
      if (excerpt) break;
    }
  });
  if (!current.value || current.value.revisionId !== post.revisionId || current.anchor.epoch !== epoch) unavailable();
  if (!excerpt) return { bytes };
  return {
    bytes,
    retain,
    match: {
      threadId: thread.id,
      title: thread.title,
      postId,
      revisionId: post.revisionId,
      kind: post.documentKind,
      excerpt,
    },
  };
}

/**
 * A source cursor owns the ordered discussion window. Within it, advance through raw Post keys,
 * including withheld rows. A visible hit limit must never skip the remainder of a Thread.
 */
export async function searchDiscussionSelection(
  deps: ContentReadDependencies,
  context: ReadContext,
  input: Search,
  read: (cursor?: string) => Promise<Window>,
): Promise<SelectionSearchPage> {
  const { actor } = context;
  const phrase = normalizeReplyText(input.phrase).toLowerCase();
  if (
    !phrase ||
    phrase.length > 256 ||
    input.phrase.length > 256 ||
    !input.phrase.isWellFormed() ||
    /\p{Cc}/u.test(input.phrase)
  )
    throw new ProblemError('invalid_request');
  const includeOpenings = input.includeOpenings === true;
  const binding: ListCursorBinding = {
    route: input.source,
    viewer: actor.kind === 'account' ? actor.accountId : null,
    query: {
      client: actor.kind === 'account' ? actor.clientId : null,
      authnEpoch: actor.kind === 'account' ? actor.authnEpoch : null,
      selection: digest(Object.entries(input.selection).sort(([a], [b]) => a.localeCompare(b))),
      phrase: digest(phrase),
      includeOpenings,
    },
  };
  const now = deps.clock();
  let cursor = '';
  let expected = '';
  let index = 0;
  let after: Key | null = null;
  let epoch = 1;
  let incomplete = false;
  if (input.cursor) {
    const position = await decodeListCursor(deps.tokens, binding, input.cursor, now, profile);
    if (!position.ok || position.after.length !== 6) throw new ProblemError('invalid_cursor');
    const [inner, fingerprint, offset, at, id, partial] = position.after;
    if (
      typeof inner !== 'string' ||
      typeof fingerprint !== 'string' ||
      typeof offset !== 'number' ||
      offset < 0 ||
      typeof at !== 'string' ||
      typeof id !== 'string' ||
      (partial !== 0 && partial !== 1)
    )
      throw new ProblemError('invalid_cursor');
    cursor = inner;
    expected = fingerprint;
    index = offset;
    after = id ? { at, id } : null;
    epoch = position.epoch;
    incomplete = partial === 1;
  }

  const page = await read(cursor || undefined);
  const fingerprint = identity(page);
  if (expected && (expected !== fingerprint || index >= page.discussions.length))
    throw new ProblemError('invalid_cursor');
  incomplete ||= page.coverage === 'incomplete';
  const matches: SelectionSearchPage['matches'] = [];
  const retained: Retained[] = [];
  let remaining = POST_LIMIT;
  let bytes = 0;
  scan: for (; index < page.discussions.length; index++) {
    const thread = page.discussions[index]!;
    // Start each document with capacity for one maximum-sized body, including after a sparse step.
    if (!remaining || bytes >= MAX_DOCUMENT_BYTES || matches.length === HIT_LIMIT) break;
    const start: Key | null = after;
    const keys = await snapshot(deps, thread.id, context, (client) =>
      pagePostCandidates(client, { threadId: thread.id, after: start, limit: remaining }),
    );
    if (start && epoch !== keys.anchor.epoch) throw new ProblemError('invalid_cursor');
    epoch = keys.anchor.epoch;
    for (const key of keys.value.candidates) {
      if (bytes >= MAX_DOCUMENT_BYTES || matches.length === HIT_LIMIT) break scan;
      const result = await inspect(deps, context, thread, key.id, epoch, includeOpenings, phrase);
      remaining--;
      after = key;
      if (!result) continue;
      bytes += result.bytes;
      if (result.match) {
        matches.push(result.match);
        retained.push(result.retain);
      }
    }
    if (keys.value.nextKey) break;
    after = null;
  }

  if (matches.length) {
    // A changed choice, answer, reference or reader can make an otherwise readable hit ineligible.
    const current = await read(cursor || undefined);
    if (identity(current) !== fingerprint) unavailable();
    incomplete ||= current.coverage === 'incomplete';
    for (const finish of retained) if (!(await finish()).value) unavailable();
  }
  const within = index < page.discussions.length;
  const next = within ? cursor : page.nextCursor;
  if (next && next.length > 2560) unavailable();
  const nextCursor =
    next === null
      ? null
      : await encodeListCursor(
          deps.tokens,
          binding,
          {
            epoch,
            after: [
              next,
              within ? fingerprint : '',
              within ? index : 0,
              after?.at ?? '',
              after?.id ?? '',
              Number(incomplete),
            ],
          },
          now,
          profile,
        );
  return { matches, coverage: incomplete ? 'incomplete' : 'current', nextCursor };
}
