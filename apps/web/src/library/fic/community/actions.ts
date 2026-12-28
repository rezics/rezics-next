import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { KernelClient } from '@rezics/client';
import {
  ficDocument,
  ficTitle,
  FicPostSchema,
  FicDisclosureSchema,
  isFicAttachment,
  type FicAttachment,
  type FicDisclosure,
  type FicPost,
} from '@rezics/operations/fic-post';
import { approvedFicLink } from '../notice-lookup';
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { Value } from 'typebox/value';
import * as v from 'valibot';
import { resolveAccount, routedId } from '../../../accounts/identity-lookup';
import { boundViewer } from '../../../accounts/profile-editor/request';
import { presentNativeRealmHome } from '../../../community/realm-home-native';
import { kernelClient, type SessionEnv } from '../../../kernel/client';
import { locales } from '../../../paraglide/runtime.js';
import { reportVerificationConfig } from '../../../report/verification-config';
import { requestCsrfToken } from '../../../session/request';
import { readThreadSubjects, subjectTitle } from '../../../threads/subjects';
import { kernelHeaders } from '../../collections/collection-records';

const id = v.custom<string>(routedId);
const viewer = { viewer: id, locale: v.picklist(locales) };
const selected = v.strictObject({ postId: id, revisionId: id, threadId: id });

export const access = createServerOnlyFn(async ({ viewer, locale }: { viewer: string; locale: string }) => {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  const credential = await boundViewer(request, env as Partial<SessionEnv>, viewer);
  const token = requestCsrfToken(request);
  if (!credential || !token || request.headers.get('x-csrf-token') !== token) return;
  return { client: kernelClient(locale, credential), credential, locale, signal: request.signal };
});
type Access = NonNullable<Awaited<ReturnType<typeof access>>>;
export type Audience = { realmId: string; title: string; revisionId: string; publishing: boolean };

async function audience({ client, signal, locale }: Access, realmId: string): Promise<Audience | null> {
  if (realmId === PAGE_GLOBAL_CONTEXT) return null;
  const result = await client
    .realms({ realmId })
    .home.get({ query: { languages: [locale] }, fetch: { signal, cache: 'no-store', redirect: 'manual' } });
  const page = result.data;
  if (
    result.error ||
    result.status !== 200 ||
    !page ||
    page.realm.realmId !== realmId ||
    page.realm.state !== 'active' ||
    page.realm.visibility !== 'protected' ||
    page.presentation?.realmId !== realmId ||
    !page.viewer ||
    'state' in page.viewer ||
    page.viewer.readability !== 'allowed'
  )
    return null;
  const { realm } = presentNativeRealmHome(page, { realmId, credentialMode: 'session' });
  if (!realm || realm.id !== realmId) return null;
  return {
    realmId,
    title: page.realm.title,
    revisionId: page.realm.headRevisionId,
    publishing: realm.nativeObservation?.actions.participate === 'admitted' && page.realm.ownershipState !== 'orphaned',
  };
}

function audienceInput() {
  return v.strictObject({ ...viewer, realmId: id });
}
export const readFicAudience = createServerFn({ method: 'POST', strict: false })
  .validator((input: unknown) => v.parse(audienceInput(), input))
  .handler(async ({ data }) => {
    const session = await access(data);
    return session ? audience(session, data.realmId) : null;
  });

export const postPoint = createServerOnlyFn(
  async (client: KernelClient, signal: AbortSignal, postId: string, query: FicDisclosure): Promise<FicPost | null> => {
    const result = await client
      .posts({ id: postId })
      .fic.get({ query, fetch: { signal, cache: 'no-store', redirect: 'manual' } });
    const post: unknown = result.data;
    if (
      result.error ||
      result.status !== 200 ||
      !Value.Check(FicPostSchema, post) ||
      post.postId !== postId ||
      post.realmId === PAGE_GLOBAL_CONTEXT ||
      (query.view !== 'card' && post.revisionId !== query.revisionId)
    )
      return null;
    if (query.view === 'card' && (post.words || post.remark || post.remarkAfter)) return null;
    if (query.view === 'details' && (!post.words || post.words.kind !== post.kind || post.remark)) return null;
    if (query.view === 'remark' && (!post.remark || post.words)) return null;
    if (
      post.words?.kind === 'recommendation' &&
      post.words.source &&
      !approvedFicLink(post.words.source, post.words.sourceNotice)
    )
      return null;
    return post;
  },
);

async function account(session: Access, id: string) {
  const row = await resolveAccount(session.client, session.credential, { ids: id }, session.signal).catch(() => null);
  return row?.state === 'active' ? row.displayName?.trim() || (row.handle ? '@' + row.handle : null) : null;
}

export const readFicEntry = createServerFn({ method: 'POST', strict: false })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({
        ...viewer,
        postId: id,
        query: v.custom<FicDisclosure>((input) => Value.Check(FicDisclosureSchema, input)),
      }),
      input,
    ),
  )
  .handler(async ({ data }) => {
    const session = await access(data);
    if (!session) return null;
    const { client, signal } = session;
    const post = await postPoint(client, signal, data.postId, data.query);
    if (!post) return null;
    const { words } = post;
    const work = words?.kind === 'recommendation' ? words.subjectId : undefined;
    const characters = words && words.kind !== 'reply' ? (words.characterIds ?? []) : [];
    const ids = work ? [work, ...characters] : characters;
    const [group, author, recipient, books, people, parent] = await Promise.all([
      audience(session, post.realmId),
      account(session, post.authorId),
      words?.mention ? account(session, words.mention) : null,
      work ? readThreadSubjects(client, [work]) : [],
      readThreadSubjects(client, characters),
      words && post.parentId ? postPoint(client, signal, post.parentId, { view: 'card' }) : null,
    ]);
    if (!group) return null;
    const subjects = [...books, ...people].flatMap((row) => {
      const label = subjectTitle(row, data.locale);
      return label && ids.includes(row.id) ? [{ id: row.id, label }] : [];
    });
    if (ids.some((id) => !subjects.some((subject) => subject.id === id))) return null;
    const parentChanged =
      !!words &&
      !!post.parentId &&
      (!parent || parent.revisionId !== post.parentRevisionId || parent.threadId !== post.threadId);
    // Enrichment cannot outlive the exact Post or the protected publication.
    const current = await postPoint(client, signal, data.postId, { view: 'card' });
    if (
      !current ||
      current.revisionId !== post.revisionId ||
      current.realmId !== group.realmId ||
      current.threadId !== post.threadId
    )
      return null;
    return {
      post,
      author,
      recipient,
      group,
      subjects,
      parentChanged,
      verification: reportVerificationConfig(env as Parameters<typeof reportVerificationConfig>[0]),
    };
  });
export type Entry = NonNullable<Awaited<ReturnType<typeof readFicEntry>>>;

const write = v.variant('action', [
  v.strictObject({ action: v.literal('open'), fic: v.custom<FicAttachment>(isFicAttachment) }),
  v.strictObject({
    action: v.picklist(['reply', 'edit']),
    target: selected,
    fic: v.custom<FicAttachment>(isFicAttachment),
  }),
  v.strictObject({ action: v.literal('withdraw'), postId: id }),
]);
export type Change = v.InferOutput<typeof write>;
export type Result =
  | { ok: true; postId: string }
  | { ok: false; reason: 'changed' | 'unavailable' | 'retry' | 'invalid' | 'wait' };

function failed(status: number): Result {
  return {
    ok: false,
    reason:
      status === 412 || status === 409
        ? 'changed'
        : status === 429
          ? 'wait'
          : status === 400 || status === 422
            ? 'invalid'
            : status === 401 || status === 403 || status === 404
              ? 'unavailable'
              : 'retry',
  };
}

export const publishFic = createServerFn({ method: 'POST', strict: false })
  .validator((input: unknown) =>
    v.parse(v.strictObject({ ...viewer, key: v.pipe(v.string(), v.uuid()), change: write }), input),
  )
  .handler(async ({ data }): Promise<Result> => {
    const session = await access(data);
    if (!session) return failed(403);
    const { client, credential } = session;
    const headers = kernelHeaders(credential, data.key);
    const intent = data.change;
    if (intent.action === 'withdraw') {
      // Ordinary owner deletion covers the whole Post. A revoked source and a lost response
      // must not prevent the native authorization and receipt check from running.
      const response = await client.posts({ id: intent.postId }).delete(undefined, { headers });
      return !response.error && response.status === 204 ? { ok: true, postId: intent.postId } : failed(response.status);
    }
    const fic = intent.fic;
    if (fic.realmId === PAGE_GLOBAL_CONTEXT) return failed(403);
    const body = ficDocument(fic.words.mention);
    const licence = 'LicenseRef-rezics-terms';
    if (intent.action === 'open') {
      const response = await client.threads.post(
        { placeId: fic.realmId, kind: 'discussion', title: ficTitle, visibility: 'published', body, licence, fic },
        { headers },
      );
      const thread = response.data?.thread;
      const post = thread?.firstPost;
      if (
        !response.error &&
        response.status === 201 &&
        thread?.placeId === fic.realmId &&
        post?.availability === 'available' &&
        post.authorId === data.viewer &&
        post.threadId === thread.id
      )
        return { ok: true, postId: post.id };
      return failed(response.status);
    }
    const { threadId, postId, revisionId } = intent.target;
    if (intent.action === 'reply' && fic.parentRevisionId !== revisionId) return failed(412);
    const response =
      intent.action === 'reply'
        ? await client.threads({ id: threadId }).posts.post({ parentId: postId, body, licence, fic }, { headers })
        : await client
            .posts({ id: postId })
            .revisions.post({ body, fic }, { headers: { ...headers, 'if-match': JSON.stringify(revisionId) } });
    const post = response.data?.post;
    if (
      !response.error &&
      response.status === (intent.action === 'reply' ? 201 : 200) &&
      post?.availability === 'available' &&
      post.threadId === threadId &&
      post.authorId === data.viewer &&
      post.revisionId !== revisionId &&
      (intent.action === 'reply' ? post.parentId === postId : post.id === postId)
    )
      return { ok: true, postId: post.id };
    return failed(response.status);
  });
