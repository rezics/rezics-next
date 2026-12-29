import type { VideoPostOccurrence, VideoPostAppearance as Appearance, VideoTarget } from '@rezics/definitions/video';
import { isVideoReference } from '@rezics/document';
import { nativeSourceQuery } from '../../database/native-source-query.ts';
import { withBoundedReadOnlyTransaction } from '../../database/pool.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { readNativePartitionCoverage } from '../../partition/partition.ts';
import type { Actor } from '../../request/access.ts';
import { routeOf } from '../../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../../tokens/list-cursor.ts';
import { readAccountCommandState } from '../access-port.ts';
import { hostedViewerKey } from '../hosted-catalogue-subject-cursor.ts';
import {
  ContentNotFoundError,
  readPostMetadata,
  snapshot,
  type ContentReadDependencies,
  type NativePostMetadata,
  type ReadContext,
  type RetainContentRead,
} from '../reads.ts';
import candidates from './post-appearances.sql';
import nodes from './read-post-videos.sql';

export type VideoPostBoundary = string;
type Head = Omit<VideoPostOccurrence, 'nodeId'>;
type Close = () => Promise<Appearance[]>;
const limit = 12;
const timed = { profile: 'search' } as const;

function missing(error: unknown): null {
  if (error instanceof ContentNotFoundError || (error instanceof ProblemError && error.code === 'not_found'))
    return null;
  throw error;
}

function published(post: NativePostMetadata | null, head: Head): post is NativePostMetadata {
  return (
    post?.visibility === 'published' &&
    post.id === head.postId &&
    post.threadId === head.threadId &&
    post.revisionId === head.revisionId
  );
}

/** Always select the current head. An independently readable historical revision
 * cannot prove an embed. Share its native ancestry and Access round across nodes. */
async function prepareHead(
  deps: ContentReadDependencies,
  context: ReadContext,
  head: Head,
  keys: string[],
  subjectId: string,
  mode: 'placement' | 'appearances',
): Promise<Close | null> {
  const { threadId, postId, revisionId } = head;
  const route = routeOf(postId);
  if (route === null || routeOf(threadId) !== route || routeOf(revisionId) !== route) return null;
  const retained: { current?: Parameters<RetainContentRead<NativePostMetadata>>[0] } = {};
  const initial = await readPostMetadata(deps, threadId, postId, context, undefined, (current) => {
    retained.current = current;
  }).catch(missing);
  const close = retained.current;
  if (!initial || !close || !published(initial.value, head)) return null;
  const { authorId } = initial.value;
  const authorRoute = routeOf(authorId);
  if (authorRoute === null) return null;
  return async () => {
    // Account erasure can predate the author's Post cleanup. Observe the
    // account on its own home with no Post connection held.
    const { value: author } = await snapshot(deps, authorId, context, (client) =>
      readAccountCommandState(client, authorRoute, authorId),
    );
    if (!author || author.fenced || author.state === 'deleted' || author.state === 'pending') return [];
    const items: Pick<Appearance, 'post' | 'reference'>[] = [];
    const final = await close(async (client) => {
      const rows = await nativeSourceQuery(client, nodes, {
        route,
        thread_id: threadId,
        post_id: postId,
        revision_id: revisionId,
        subject_id: subjectId,
        node_keys: keys,
        revealed: mode === 'placement',
      });
      for (const row of rows) {
        if (typeof row.node_key !== 'string' || !isVideoReference(row.citation) || row.citation.subjectId !== subjectId)
          throw new ProblemError('dependency_unavailable');
        const nodeId: unknown = JSON.parse(row.node_key);
        if (typeof nodeId !== 'string') throw new ProblemError('dependency_unavailable');
        items.push({ post: { threadId, postId, revisionId, nodeId }, reference: row.citation });
      }
    }).catch(missing);
    if (!final || !published(final.value, head) || final.value.authorId !== authorId) return [];
    const { createdAt, documentKind, title } = final.value;
    return items.map((item) => ({ ...item, title, createdAt, documentKind }));
  };
}

/** Explicit reveal may open a concealed block. The caller independently admits
 * the work, selected release, scope and exact use for every request. */
export async function canReadVideoPost(
  deps: ContentReadDependencies,
  actor: Actor,
  target: VideoTarget,
  deadline: number,
): Promise<boolean> {
  const { post, reference } = target;
  if (
    !post ||
    target.use !== 'embed' ||
    target.occurrence !== undefined ||
    !isVideoReference(reference) ||
    typeof post.nodeId !== 'string' ||
    !post.nodeId ||
    post.nodeId.length > 512 ||
    [...post.nodeId].length > 256
  )
    return false;
  const close = await prepareHead(
    deps,
    { actor, deadline },
    post,
    [JSON.stringify(post.nodeId)],
    reference.subjectId,
    'placement',
  );
  if (!close) return false;
  const [item] = await close();
  return (
    !!item &&
    item.post.nodeId === post.nodeId &&
    item.reference.subjectId === reference.subjectId &&
    item.reference.sourceId === reference.sourceId &&
    item.reference.timelineId === reference.timelineId &&
    item.reference.packageRevisionId === reference.packageRevisionId &&
    item.reference.startMs === reference.startMs &&
    item.reference.endMs === reference.endMs
  );
}

/** The caller admits the Subject. The cross-home index supplies only a window
 * of keys. Native Post readers issue the citations on their own homes. */
export async function readVideoPostAppearances(
  deps: ContentReadDependencies,
  actor: Actor,
  subjectId: string,
  before: VideoPostBoundary | undefined,
  deadline: number,
): Promise<{ items: Appearance[]; next: VideoPostBoundary | null }> {
  const context = { actor, deadline };
  const binding = {
    route: 'POST /v1/videos/appearances',
    viewer: actor.kind === 'account' ? actor.accountId : null,
    query: { subjectId, limit, authority: hostedViewerKey(context) },
  };
  let revision = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  let ordinal = 0;
  let placement: string | undefined;
  if (before !== undefined) {
    const cursor = await decodeListCursor(deps.tokens, binding, before, deps.clock(), timed);
    if (!cursor.ok || cursor.epoch !== 1 || cursor.after.length !== 3) throw new ProblemError('invalid_cursor');
    const [id, slot, generation] = cursor.after;
    if (
      typeof id !== 'string' ||
      routeOf(id) === null ||
      typeof slot !== 'string' ||
      !/^\d{7}$/.test(slot) ||
      typeof generation !== 'string'
    )
      throw new ProblemError('invalid_cursor');
    revision = id;
    ordinal = Number(slot);
    placement = generation;
  }
  const { window, generation } = await withBoundedReadOnlyTransaction(deps.pool, deadline, async (client) => {
    const generation = await readNativePartitionCoverage(client);
    if (!generation) throw new ProblemError('partition_unavailable');
    if (placement !== undefined && generation !== placement) throw new ProblemError('invalid_cursor');
    const window = await candidates.run(client, {
      subject_id: subjectId,
      before_revision: revision,
      before_ordinal: ordinal,
      take: limit + 1,
    });
    return { window, generation };
  });
  const consumed = window.slice(0, limit);
  const prepared: Close[] = [];
  for (const group of Map.groupBy(consumed, (row) => row.revision_id).values()) {
    const { thread_id: threadId, post_id: postId, revision_id: revisionId } = group[0]!;
    const close = await prepareHead(
      deps,
      context,
      { threadId, postId, revisionId },
      group.map((row) => row.node_key),
      subjectId,
      'appearances',
    );
    if (close) prepared.push(close);
  }
  const items: Appearance[] = [];
  for (const close of prepared) items.push(...(await close()));
  const final = await withBoundedReadOnlyTransaction(deps.pool, deadline, readNativePartitionCoverage);
  if (final !== generation) throw new ProblemError('partition_unavailable');
  // Seal the last examined position even on sparse pages. A fixed-width
  // ordinal conceals the number of preceding nodes in a withheld Post.
  const last = window.length > limit ? consumed.at(-1) : undefined;
  const next = last
    ? await encodeListCursor(
        deps.tokens,
        binding,
        {
          epoch: 1,
          after: [last.revision_id, String(last.ordinal).padStart(7, '0'), generation],
        },
        deps.clock(),
        timed,
      )
    : null;
  return { items, next };
}
