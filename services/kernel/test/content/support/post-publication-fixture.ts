import { expect } from 'bun:test';
import { fromPlainText, normalizeDocument } from '@rezics/document';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';
import { createNativeContentSystemWithWriteRateOverrides } from './native-system.ts';
import { reviewKnowledgeSelection, type KnowledgePublicationSelection } from './knowledge-publication.ts';

export type PublicationPost = {
  id: string;
  revisionId: string;
  visibility: string;
};
export const publicationType = 'com.rezics.content.post.published.v1';
export const mentionDocument = (accountId: string) =>
  normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'text',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: 'publication' },
          content: [{ type: 'mention', attrs: { accountId } }],
        },
      ],
    },
  });

/** All authoring and container setup use native authenticated routes. SQL only
 * observes committed evidence and installs the isolated rollback fault. */
export async function postPublicationFixture() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated test database');
  const system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl: process.env.DATABASE_URL },
    JSON.stringify({
      'new-account': { write: { maximum: 100_000, seconds: 86_400 } },
    }),
  );
  const pool = system.database.pool;
  const author = system.actors.author;
  // Setup identities carry their own request deadline. Direct commands need fresh admission.
  async function authenticate(name: 'author' | 'other' | 'moderator', deadline: number) {
    const credential = system.actors[name];
    const actor = await system.access.authenticate(credential.bearer, { pool, deadline });
    if (actor.kind !== 'account' || actor.accountId !== credential.actor.accountId)
      throw new Error('Unexpected publication actor');
    return actor;
  }
  async function call(
    method: string,
    path: string,
    body?: unknown,
    options: {
      other?: boolean;
      bearer?: string;
      anonymous?: boolean;
      key?: string;
      head?: string;
      kernel?: typeof system.kernel | undefined;
    } = {},
  ) {
    const response = await (options.kernel ?? system.kernel).handle(
      new Request(`https://content.test${path}`, {
        method,
        headers: {
          ...(options.anonymous
            ? {}
            : {
                authorization: `Bearer ${options.bearer ?? (options.other ? system.actors.other : author).bearer}`,
              }),
          ...(method === 'GET'
            ? {}
            : {
                'idempotency-key': JSON.stringify(options.key ?? crypto.randomUUID()),
              }),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(options.head === undefined ? {} : { 'if-match': JSON.stringify(options.head) }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    return {
      status: response.status,
      value: (response.status === 204 ? {} : await response.json()) as Record<string, any>,
    };
  }
  async function command(path: string, body: unknown, status = 201, method = 'POST', head?: string) {
    const key = crypto.randomUUID();
    const result = await call(method, path, body, { key, ...(head === undefined ? {} : { head }) });
    expect(result.status, JSON.stringify(result.value)).toBe(status);
    return result.value;
  }
  const reviewKnowledgePublication = (notebookId: string, documentId: string, input: KnowledgePublicationSelection) =>
    reviewKnowledgeSelection(
      (path) => call('GET', path),
      { accountId: author.actor.accountId, notebookId, documentId },
      input,
    );
  async function selectKnowledgePublication(
    notebookId: string,
    documentId: string,
    input: KnowledgePublicationSelection,
  ) {
    return command(
      `/v1/knowledge/documents/${documentId}/publication:select`,
      await reviewKnowledgePublication(notebookId, documentId, input),
      200,
    );
  }
  try {
    await bootstrapRelease(pool, bundledRelease);
    const { realm } = await command('/v1/realms', {
      title: 'Publication',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    });
    async function thread(
      visibility: 'draft' | 'published' | 'protected' = 'published',
      body = fromPlainText('Opening'),
    ) {
      const { thread } = await command('/v1/threads', {
        title: 'Publication',
        body,
        licence: 'MIT',
        subjectIds: [],
        placeId: realm.realmId,
        visibility,
      });
      return thread as { id: string; firstPost: PublicationPost };
    }
    async function reply(threadId: string, visibility?: 'draft' | 'published', parentId?: string) {
      const { post } = await command(`/v1/threads/${threadId}/posts`, {
        body: mentionDocument(system.actors.other.actor.accountId),
        licence: 'MIT',
        ...(visibility === undefined ? {} : { visibility }),
        ...(parentId === undefined ? {} : { parentId }),
      });
      return post as PublicationPost;
    }
    const revise = (post: PublicationPost, body: Record<string, unknown>, options: Parameters<typeof call>[3] = {}) =>
      call(
        'POST',
        `/v1/posts/${post.id}/revisions`,
        { body: fromPlainText('Revised'), ...body },
        { head: post.revisionId, ...options },
      );
    async function evidence(id: string) {
      return (
        await pool.query(`SELECT type,data FROM core.outbox WHERE data->>'itemId'=$1 ORDER BY position,event_seq`, [id])
      ).rows as { type: string; data: Record<string, unknown> }[];
    }
    async function state(id: string) {
      return (
        await pool.query(
          `SELECT p.head_revision_id,p.visibility,p.security_revision::text,
                t.visibility AS thread_visibility,t.security_revision::text AS thread_security_revision,
                (SELECT count(*)::integer FROM content.revision r WHERE r.route=p.route AND r.post_id=p.post_id) AS revisions
         FROM content.post p JOIN content.thread t USING(route,thread_id) WHERE p.post_id=$1`,
          [id],
        )
      ).rows[0]!;
    }
    return {
      system,
      pool,
      author,
      authenticate,
      realm,
      call,
      command,
      reviewKnowledgePublication,
      selectKnowledgePublication,
      thread,
      reply,
      revise,
      evidence,
      state,
      close: system.close,
    };
  } catch (error) {
    await system.close();
    throw error;
  }
}
