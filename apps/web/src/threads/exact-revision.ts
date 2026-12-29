import type { VerificationConfig } from '../report/contract/contribution-actions';
import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { subjectAboutTranslations } from '@rezics/definitions/about-post';
import type { DocumentMentions } from '@rezics/editor/reader';
import { readPageAuthors, type PageAuthors } from '../identity/read';
import { readDocumentMentions } from '../kernel/mentions';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { compareReply, currentReplyId, type AnswerChange } from './answer-change';
import { threadTitle } from './thread-href';
import { isPublicationScopeId } from './publication-scope';
import {
  loadRevisionDocumentMedia,
  revisionDocumentImageIds,
  type RevisionDocumentMedia,
} from './exact-revision-media';

type RevisionResource = ReturnType<ReturnType<KernelClient['posts']>['revisions']>;
export type ExactRevisionResponse = NonNullable<Awaited<ReturnType<RevisionResource['get']>>['data']>;
export type ExactRevision = Extract<ExactRevisionResponse['post'], { availability: 'available' }>;
export type ExactRevisionIdentity = { postId: string; revisionId: string };
export type ExactProseRead = true | { subjectId: string; language: string };
export type ExactRevisionState =
  | { state: 'loading' }
  | { state: 'unavailable'; status: number }
  | { state: 'problem'; status: number; code: string | null }
  | {
      state: 'ready';
      revision: ExactRevision;
      linkedReply?: true;
      discussionReply?: true;
      answerChange?: AnswerChange;
      verification?: VerificationConfig;
      thread: { id: string; title: string | null; boardId?: string; placeId?: string; differentHead: boolean };
      rulesRealm?: { id: string; title: string; adopted: boolean };
      authors: PageAuthors;
      mentions: DocumentMentions;
      documentMedia: RevisionDocumentMedia;
      now: string;
    };

function failure(status: number, error: unknown): ExactRevisionState {
  if (status === 401 || status === 403 || status === 404) return { state: 'unavailable', status };
  const value = error && typeof error === 'object' && 'value' in error ? error.value : null;
  const code =
    value && typeof value === 'object' && 'code' in value && typeof value.code === 'string' ? value.code : null;
  return { state: 'problem', status: status >= 400 ? status : 502, code };
}

/** Only a visible Realm's own selection can identify a rules post. A newer thread opening is not adoption. */
async function readRulesRealm(
  client: KernelClient,
  realmId: unknown,
  revision: ExactRevision,
  authorization: string | null,
) {
  if (
    realmId === PAGE_GLOBAL_CONTEXT ||
    !isPublicationScopeId(realmId) ||
    revision.visibility !== 'published' ||
    revision.body.profile !== 'text'
  )
    return;
  try {
    const result = await client.realms({ realmId }).get(authorization ? { headers: { authorization } } : {});
    const realm = result.error ? undefined : result.data?.realm;
    const rules = realm?.presentation?.rules;
    if (
      realm?.realmId !== realmId ||
      realm.state !== 'active' ||
      !realm.title ||
      rules?.postId !== revision.id ||
      !isPublicationScopeId(rules.revisionId)
    )
      return;
    return { id: realmId, title: realm.title, adopted: rules.revisionId === revision.revisionId };
  } catch (error) {
    if (isPlatformClosedError(error)) throw error;
    return;
  }
}

/** Fresh exact disclosure and current placement. Only an explicit comparison looks up a current post. */
export async function loadExactRevision(
  client: KernelClient,
  identity: ExactRevisionIdentity,
  authorization: string | null = null,
  prose?: ExactProseRead,
  compare?: AbortSignal,
): Promise<ExactRevisionState> {
  const options = {
    ...(authorization ? { headers: { authorization } } : {}),
    ...(compare && { fetch: { signal: compare, cache: 'no-store', redirect: 'manual', credentials: 'omit' } as const }),
  };
  try {
    const currentId =
      compare && !prose ? await currentReplyId(client, identity.postId, authorization, compare) : undefined;
    const result = await client
      .posts({ id: identity.postId })
      .revisions({ revisionId: identity.revisionId })
      .get(options);
    if (result.error || !result.data) return failure(result.status, result.error);
    const revision = result.data.post;
    // Native absence and placeholders assert no erasure reason. Never retain a previous readable body.
    if (
      revision.id !== identity.postId ||
      revision.availability !== 'available' ||
      revision.revisionId !== identity.revisionId
    )
      return { state: 'unavailable', status: 404 };

    const context = await client.threads({ id: revision.threadId }).get(options);
    if (context.error || !context.data) return failure(context.status, context.error);
    const thread = context.data.thread;
    if (thread.id !== revision.threadId) return { state: 'unavailable', status: 404 };
    const opening = thread.firstPost;
    const [authors, mentions, documentMedia, rulesRealm] = await Promise.all([
      readPageAuthors(client, prose ? [] : [revision.authorId]),
      readDocumentMentions(
        client,
        !prose && revision.translation ? [revision.body, revision.translation.body] : [revision.body],
      ),
      loadRevisionDocumentMedia(client, prose ? [] : revisionDocumentImageIds([revision]), authorization),
      prose ? undefined : readRulesRealm(client, thread.placeId, revision, authorization),
    ]);
    // A withdrawn About can still exist in history. Recheck the selected language at the original destination.
    if (prose && prose !== true) {
      if (revision.visibility !== 'published' || !revision.subjectIds.includes(prose.subjectId))
        return { state: 'unavailable', status: 404 };
      const placement = await client.subjects({ id: prose.subjectId }).get({
        ...options,
        fetch: { cache: 'no-store', redirect: 'manual' },
      });
      if (placement.status === 308) return { state: 'unavailable', status: 404 };
      if (placement.status !== 200 || placement.error || !placement.data?.subject)
        return failure(placement.status, placement.error);
      const { subject, summary } = placement.data;
      const selected =
        subject.id === prose.subjectId &&
        (!summary || summary.id === prose.subjectId) &&
        subject.context === PAGE_GLOBAL_CONTEXT
          ? subjectAboutTranslations(subject)?.get(prose.language)
          : undefined;
      if (selected?.postId !== identity.postId || selected.revisionId !== identity.revisionId)
        return { state: 'unavailable', status: 404 };
    }
    const publishedReply =
      !prose &&
      revision.visibility === 'published' &&
      thread.kind === 'discussion' &&
      thread.visibility === 'published' &&
      thread.availability === 'available' &&
      opening.availability === 'available' &&
      opening.visibility === 'published' &&
      opening.id !== revision.id;
    const discussionReply =
      publishedReply &&
      opening.threadId === thread.id &&
      opening.boardId === thread.boardId &&
      revision.boardId === thread.boardId;
    const answerChange =
      discussionReply && compare && currentId
        ? await compareReply(client, revision, opening, currentId, authorization, compare)
        : undefined;
    return {
      state: 'ready',
      revision,
      ...(answerChange && { answerChange }),
      ...(discussionReply && { discussionReply: true as const }),
      ...(publishedReply &&
      revision.subjectIds?.some((id) => thread.subjectIds?.includes(id) && opening.subjectIds?.includes(id))
        ? { linkedReply: true as const }
        : {}),
      ...(rulesRealm ? { rulesRealm } : {}),
      // Do not serialize today's body, subjects or vote, or a title remembered on another page.
      thread: {
        id: thread.id,
        title: opening.availability === 'available' ? threadTitle(thread) : null,
        boardId: thread.boardId,
        placeId: thread.placeId,
        differentHead:
          opening.availability === 'available' &&
          opening.id === revision.id &&
          opening.revisionId !== revision.revisionId,
      },
      authors,
      mentions,
      documentMedia,
      now: new Date().toISOString(),
    };
  } catch (error) {
    if (isPlatformClosedError(error)) throw error;
    return { state: 'problem', status: 503, code: null };
  }
}
