import {
  presentFicPost,
  ficDocument,
  isFicAttachment,
  type FicAttachment,
  type FicPost,
  type FicDisclosure,
} from '@rezics/operations/fic-post';
import type { AccessClient } from '../request/access.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import readRealmHead from '../community/realm-read.sql';
import { InvalidDocumentError, validateContentBody, type ValidatedContentDocument } from './document.ts';
import { RevisionPreconditionError } from './command-errors.ts';
import {
  ContentNotFoundError,
  readPostMetadata,
  snapshot,
  type ContentReadDependencies,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import type { ReadContext, Anchored } from './model.ts';
import readAttachment from './fic-post.sql';
import { checkFicNotice } from './fic-notice.ts';

type FicDependencies = ContentReadDependencies & { routeKey: Uint8Array };

export async function ficSourceAvailable(
  deps: Omit<FicDependencies, 'tokens'> & Partial<Pick<ContentReadDependencies, 'tokens'>>,
  context: ReadContext,
  fic: FicAttachment,
) {
  const { words } = fic;
  const work = words.kind === 'recommendation' ? words.subjectId : undefined;
  const characters = words.kind === 'reply' ? [] : (words.characterIds ?? []);
  const references = [work, fic.waiting?.subjectId, ...characters].filter((id): id is string => !!id);
  if (references.length) {
    const current = await readCurrentSubjectSummaries({ ...deps, ...context }, references);
    if (
      references.some((id) => current.summaries.get(id)?.id !== id) ||
      characters.some((id) => current.summaries.get(id)?.type !== 'wd:Q95074')
    )
      return false;
    await current.verify();
  }
  if (words.kind !== 'recommendation' || !words.source) return true;
  return (
    !!deps.tokens &&
    !!words.sourceNotice &&
    checkFicNotice({ ...deps, tokens: deps.tokens }, context, {
      source: words.source,
      sourceNotice: words.sourceNotice,
    })
  );
}

async function protectedRealm(client: AccessClient, id: string, at: string) {
  const route = routeOf(id);
  if (route === null) return;
  const row = await readRealmHead.run(await partitionReadClient(client, partitionOf(route)), { route, id, at });
  return row?.visibility === 'protected' ? row.head_revision_id : undefined;
}

/** Run inside the existing publication transaction, after current participation and exact ancestry. */
export async function admitFicPost(
  client: AccessClient,
  at: string,
  fic: FicAttachment,
  document: ValidatedContentDocument,
  place: string,
  parent?: { threadId: string; postId: string; revisionId: string },
  edit?: { threadId: string; postId: string; revisionId: string },
) {
  if (
    !isFicAttachment(fic) ||
    fic.realmId !== place ||
    document.subjectIds.length ||
    document.sha256 !== validateContentBody(ficDocument(fic.words.mention)).sha256 ||
    JSON.stringify(fic).length > 16000 ||
    Buffer.byteLength(JSON.stringify(fic)) > 30000
  )
    throw new InvalidDocumentError();
  if ((await protectedRealm(client, place, at)) !== fic.realmRevisionId) throw new RevisionPreconditionError();
  if (!edit && (!!parent !== !!fic.parentRevisionId || (fic.words.kind === 'reply' && !parent)))
    throw new InvalidDocumentError();
  const reference = edit ?? parent;
  if (!reference) return;
  if (!edit && reference.revisionId !== fic.parentRevisionId) throw new RevisionPreconditionError();
  const current = await readAttachment.run(client, {
    route: routeOf(reference.postId)!,
    thread_id: reference.threadId,
    post_id: reference.postId,
    revision_id: reference.revisionId,
  });
  const previous = current?.fic;
  if (!isFicAttachment(previous) || previous.realmId !== place || current?.publication_place_id !== place)
    throw new RevisionPreconditionError();
  if (
    edit &&
    (previous.words.kind !== fic.words.kind ||
      previous.parentRevisionId !== fic.parentRevisionId ||
      previous.words.mention !== fic.words.mention)
  )
    throw new InvalidDocumentError();
  if (!edit && fic.words.kind === 'recommendation' && previous.words.kind !== 'request')
    throw new InvalidDocumentError();
}

/** No ordinary Post projection receives the extension. Every disclosure starts from a current point read. */
export async function readFicPost(
  deps: FicDependencies,
  context: ReadContext,
  threadId: string,
  postId: string,
  query: FicDisclosure,
): Promise<Anchored<FicPost>> {
  if (context.actor.kind !== 'account') throw new ContentNotFoundError();
  let finish!: Parameters<RetainContentRead<NativePostMetadata>>[0];
  const { value: post } = await readPostMetadata(deps, threadId, postId, context, undefined, (current) => {
    finish = current;
  });
  if (
    !post ||
    post.kind !== 'discussion' ||
    post.visibility !== 'published' ||
    (query.view !== 'card' && post.revisionId !== query.revisionId)
  )
    throw new ContentNotFoundError();
  const { value: row } = await snapshot(deps, threadId, context, (client) =>
    readAttachment.run(client, {
      route: routeOf(postId)!,
      thread_id: threadId,
      post_id: postId,
      revision_id: post.revisionId,
    }),
  );
  if (!row || !isFicAttachment(row.fic) || row.fic.realmId !== row.publication_place_id)
    throw new ContentNotFoundError();
  const fic = row.fic;
  if (!(await ficSourceAvailable(deps, context, fic))) throw new ContentNotFoundError();
  let allowed = false;
  const final = await finish(async (client) => {
    allowed = !!(await protectedRealm(client, fic.realmId, deps.clock().toISOString()));
  });
  if (!allowed || final.value?.revisionId !== post.revisionId) throw new ContentNotFoundError();
  const value = presentFicPost(
    {
      postId,
      threadId,
      revisionId: post.revisionId,
      authorId: post.authorId,
      createdAt: post.createdAt,
      ...(row.reply_to_post_id ? { parentId: row.reply_to_post_id } : {}),
    },
    fic,
    query,
  );
  if (!value) throw new ContentNotFoundError();
  return { anchor: final.anchor, value };
}
