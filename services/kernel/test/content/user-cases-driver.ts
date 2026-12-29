import { bundledRelease } from '@rezics/definitions/bundled';
import { normalizeDocument, parseDocument, serializeDocument, withDocumentIds } from '@rezics/document';
import type { DocumentSnapshot } from '@rezics/document';
import data from '../../../../specs/fixtures/content-user-cases.json';
import type {
  ApiResult,
  ContentUserCasesDriver,
  Fixture,
  HeldPage,
  Page,
  PageRequest,
  Persona,
  Post,
  RealmFigure,
  Thread,
} from '../../../../specs/content-user-cases-driver.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { refreshBoardRankBatch } from '../../src/content/board-rank.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { createPublicRatingSource } from '../../src/rating/public-rating-source.ts';
import { createWorkClient, type WorkClient } from '../../src/work/client.ts';
import type { PublicFigureView } from '../../src/rating/public-figure-http.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createOpenSearch, OpenSearchError } from '../../src/search/opensearch.ts';
import { withPublicRatings } from '../../src/search/rating-subject-source.ts';
import { createSearchService } from '../../src/search/service.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { installIdentityEpochBootstrap } from '../../src/semantic/identity-epoch-bootstrap-install.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { subjectSource } from '../../src/semantic/search-source.ts';
import { discussionThreadsPath } from './support/discussion-place-seed.ts';
import { grantResource, installRealmMember } from './support/native-board-host.ts';
import { seedGovernanceAuthority } from './support/disclosure-fixtures.ts';
import { TEST_REQUEST_DEADLINE_MS } from '../support/test-kernel.ts';
import {
  audience,
  governance,
  highRates,
  openUserCasesSystem,
  person,
  settleUserCasesWorker,
  startUserCasesWorker,
} from './support/user-cases-fixtures.ts';

function route(id: string): number {
  const value = routeOf(id);
  if (value === null) throw new Error(`Fixture identity is not routed: ${id}`);
  return value;
}

/** Add stable, fixture-only block identities and pass the same canonical snapshot shape as native clients. */
function requestDocument(value: unknown): DocumentSnapshot {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError('Content fixture body must be a document snapshot');
  }
  const snapshot = value as DocumentSnapshot;
  let nextId = 0;
  const normalized = normalizeDocument({
    ...snapshot,
    doc: withDocumentIds(snapshot.doc, () => {
      nextId += 1;
      return `00000000-0000-4000-8000-${String(nextId).padStart(12, '0')}`;
    }),
  });
  return parseDocument(JSON.parse(serializeDocument(normalized)));
}

function contentInput<T extends { body: unknown }>(input: T): Omit<T, 'body'> & { body: DocumentSnapshot } {
  return { ...input, body: requestDocument(input.body) };
}

function page<T>(value: { threads?: T[]; posts?: T[]; next: string | null; [key: string]: unknown }): Page<T> {
  const { threads, posts, ...metadata } = value;
  const items = threads ?? posts;
  if (!items) throw new Error('Native page has neither threads nor posts');
  return { ...metadata, items };
}

export async function createContentUserCasesDriver(): Promise<ContentUserCasesDriver> {
  const system = await openUserCasesSystem();
  const pool = system.database.pool;
  const prefix = `uc-${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}-`;
  const cursorTime = Date.now();
  const searchUrl = process.env.OPENSEARCH_URL;
  const search = searchUrl ? createOpenSearch(searchUrl) : undefined;
  const publicRatings = createPublicRatingSource(pool);
  const searchSubjects = withPublicRatings(subjectSource(pool, system.routeKey), publicRatings, {
    questionId: STANDARD_QUESTION_ID,
    populationId: GLOBAL_CONTEXT,
  });
  const holds = new Set<HeldPage>();
  const pageHolds = new Map<string, { enter(): void; released: Promise<void> }>();
  let worker: Awaited<ReturnType<typeof startUserCasesWorker>> | undefined;
  let workClient: WorkClient | undefined;
  let closing: Promise<void> | undefined;
  const close = () =>
    (closing ??= (async () => {
      const errors: unknown[] = [];
      for (const held of holds) {
        try {
          await held.release();
          await held.response;
        } catch (error) {
          errors.push(error);
        }
      }
      try {
        await worker?.stop();
      } catch (error) {
        errors.push(error);
      }
      try {
        await workClient?.close();
      } catch (error) {
        errors.push(error);
      }
      if (search) {
        try {
          await search.request('DELETE', `/${prefix}subjects-g1`);
        } catch (error) {
          if (!(error instanceof OpenSearchError && error.status === 404)) errors.push(error);
        }
      }
      try {
        await system.close();
      } catch (error) {
        errors.push(error);
      }
      if (errors.length) throw new AggregateError(errors, 'User cases cleanup failed');
    })());
  try {
    const moderator = governance(system);
    const databaseUrl = pool.options.connectionString;
    if (!databaseUrl) throw new Error('Content fixture database URL is missing');
    const work = await createWorkClient(databaseUrl, pool);
    workClient = work;
    const kernel = createKernel({
      pool,
      routeKey: system.routeKey,
      tokens: system.tokenKeys,
      receiptKeys: testReceiptKeys(),
      workClient: work,
      requestDeadlineMs: TEST_REQUEST_DEADLINE_MS,
      content: {
        cursorNow: () => cursorTime,
        async pageDisclosureBarrier(target) {
          const key = target.threadId ?? target.boardId;
          const hold = pageHolds.get(key);
          if (!hold) return;
          pageHolds.delete(key);
          hold.enter();
          await hold.released;
        },
      },
      access: () => system.access,
      writeRate: createWriteRateLimiter({ secret: crypto.randomUUID() + crypto.randomUUID(), overrides: highRates }),
      ratePeer: () => '127.0.0.1',
      ...(search
        ? {
            search: createSearchService({
              pool,
              client: search,
              prefix,
              source: searchSubjects,
              ratings: publicRatings,
              cursors: system.tokenKeys,
            }),
          }
        : {}),
    });
    let fixture: Fixture | undefined;
    const policies = new Map<string, string>();
    const author: Persona = { id: system.actors.moderator.actor.accountId, bearer: system.actors.moderator.bearer };
    const reader: Persona = { id: system.actors.author.actor.accountId, bearer: system.actors.author.bearer };
    const outsider: Persona = { id: system.actors.other.actor.accountId, bearer: system.actors.other.bearer };
    const labels = new Map<string, string>();

    async function send(
      method: string,
      path: string,
      actor: Persona | null,
      body?: unknown,
      key?: string,
      extra?: Record<string, string>,
    ) {
      return kernel.handle(
        new Request(`${audience}${path}`, {
          method,
          headers: {
            ...(actor ? { authorization: `Bearer ${actor.bearer}` } : {}),
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            ...(key === undefined ? {} : { 'idempotency-key': key }),
            ...extra,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    }
    async function result<T>(response: Response, map: (json: any) => T): Promise<ApiResult<T>> {
      return { response, value: response.ok ? map(await response.clone().json()) : null };
    }
    async function setup<T>(
      method: string,
      path: string,
      body?: unknown,
      actor = moderator,
      key = crypto.randomUUID(),
    ): Promise<T> {
      const response = await send(method, path, actor, body, method === 'GET' ? undefined : JSON.stringify(key));
      if (!response.ok)
        throw new Error(`Fixture ${method} ${path}: ${response.status} ${await response.clone().text()}`);
      return response.json() as Promise<T>;
    }
    function readGrant(realmId: string, actor: Persona) {
      return {
        resource: grantResource(realmId),
        subject: { kind: 'account', id: actor.id },
        actions: ['realm:read'],
        valid: '(,)',
      };
    }
    async function activateDefinitions() {
      await installIdentityEpochBootstrap(pool);
      const { digest } = await setup<{ digest: string }>('POST', '/v1/definitions/releases', {
        release: bundledRelease,
      });
      await setup('POST', `/v1/definitions/releases/${digest}:activate`, { expected_head: null });
    }
    async function subject(label: string, excludedHomes?: Set<number>): Promise<string> {
      let key = crypto.randomUUID();
      while (excludedHomes?.has(partitionOf(subjectTarget(system.routeKey, moderator.id, key).route))) {
        key = crypto.randomUUID();
      }
      const { subject: created } = await setup<{ subject: { id: string } }>(
        'POST',
        '/v1/subjects',
        { type: 'schema:Book', labels: { en: label } },
        moderator,
        key,
      );
      labels.set(created.id, label);
      return created.id;
    }
    async function effects(mode: 'drain' | 'replay' | 'pause') {
      if (mode !== 'drain') {
        await worker?.stop();
        worker = undefined;
        if (mode === 'pause') return;
        // Rewind delivery only. Receipts and effect identities must still deduplicate replay.
        await pool.query("DELETE FROM core.consumer_checkpoint WHERE consumer = 'effects'");
      }
      worker ??= await startUserCasesWorker(system, prefix);
      await settleUserCasesWorker(system, worker, work, prefix);
      if (policies.size) {
        const partitions = new Set([...policies.values()].map((id) => partitionOf(route(id))));
        await refreshBoardRankBatch(pool, new Date(), [...partitions]);
      }
      if (search) await search.request('POST', `/${prefix}subjects-g1/_refresh`);
    }
    async function contentResult<T>(response: Response, field: 'thread' | 'post'): Promise<ApiResult<T>> {
      return result(response, (json) => json[field] as T);
    }
    const driver: ContentUserCasesDriver = {
      close,
      async provisionPages() {
        await activateDefinitions();
        return { reader, moderator, author, subjectId: await subject(data.subjects.subject) };
      },
      async provision() {
        if (fixture) return fixture;
        const voters = [reader];
        for (const _name of data.personas.voters.slice(1)) voters.push(await person(system));
        const priorVoters: Persona[] = [];
        for (const _name of data.personas.priorVoters) priorVoters.push(await person(system));
        const privateVoters: Persona[] = [];
        for (const _name of data.personas.privateVoters) privateVoters.push(await person(system));
        const unpublishedVoter = await person(system);
        await activateDefinitions();
        await setup('POST', '/v1/platform/exposure/personal_library:open');
        const authors = [...voters, outsider, moderator, priorVoters[0]!];
        const homes = new Set(authors.map((actor) => partitionOf(route(actor.id))));
        // Reviews live on author routes. Exercise the subject relay across partitions.
        homes.add(partitionOf(route(GLOBAL_CONTEXT)));
        const subjectId = await subject(data.subjects.subject, homes);
        if (homes.has(partitionOf(route(subjectId)))) throw new Error('Review subject must cross partitions');
        const otherSubjectId = await subject(data.subjects.otherSubject);
        const belowThresholdSubjectId = await subject(data.subjects.belowThresholdSubject);
        const priorSubjectIds: string[] = [];
        for (const label of data.subjects.priorSubjects) priorSubjectIds.push(await subject(label));
        const { realm } = await setup<{ realm: { realmId: string } }>('POST', '/v1/realms', {
          title: data.rating.privateRealm,
          visibility: 'protected',
          contextId: GLOBAL_CONTEXT,
        });
        const globalReviewPolicyId = await readPublicationPolicy(
          pool,
          { placeId: GLOBAL_CONTEXT, kind: 'review' },
          Date.now() + 10_000,
        );
        if (!globalReviewPolicyId) throw new Error('Missing Global review policy');
        for (const actor of authors) {
          await seedGovernanceAuthority(pool, 0, GLOBAL_CONTEXT, actor.id, ['thread:create']);
        }
        fixture = {
          reader,
          outsider,
          moderator,
          voters,
          priorVoters,
          privateVoters,
          unpublishedVoter,
          subjectId,
          otherSubjectId,
          belowThresholdSubjectId,
          priorSubjectIds,
          standardQuestionId: STANDARD_QUESTION_ID,
          globalPopulationId: GLOBAL_CONTEXT,
          globalContextId: GLOBAL_CONTEXT,
          privateRealmId: realm.realmId,
          globalReviewPolicyId,
        };
        await effects('drain');
        return fixture;
      },
      async putVote(subjectId, questionId, units, options) {
        return result(
          await send(
            'PUT',
            `/v1/subjects/${subjectId}/ratings/${questionId}/vote`,
            options.actor,
            { units },
            options.key,
          ),
          (json) => json,
        );
      },
      async ownVote(subjectId, questionId, actor) {
        return result(await send('GET', `/v1/subjects/${subjectId}/ratings/${questionId}/vote`, actor), (json) => json);
      },
      async createThread(input, options) {
        const response = await send('POST', '/v1/threads', options.actor, contentInput(input), options.key);
        return contentResult<Thread>(response, 'thread');
      },
      async createPost({ threadId, ...input }, options) {
        return contentResult<Post>(
          await send('POST', `/v1/threads/${threadId}/posts`, options.actor, contentInput(input), options.key),
          'post',
        );
      },
      async revise(post, input, options) {
        return contentResult<Post>(
          await send('POST', `/v1/posts/${post.id}/revisions`, options.actor, contentInput(input), options.key, {
            'if-match': JSON.stringify(post.revisionId),
          }),
          'post',
        );
      },
      async readRevision(postId, revisionId, actor) {
        return contentResult<Post>(await send('GET', `/v1/posts/${postId}/revisions/${revisionId}`, actor), 'post');
      },
      async readPost(postId, actor) {
        return contentResult<Post>(await send('GET', `/v1/posts/${postId}`, actor), 'post');
      },
      async subjectReviews(subjectId, placeId, query, actor = null) {
        const params = new URLSearchParams({
          place: placeId,
          kind: 'review',
          limit: String(query.limit),
          ...(query.cursor ? { cursor: query.cursor } : {}),
        });
        return result(await send('GET', `/v1/subjects/${subjectId}/threads?${params}`, actor), (json) =>
          page<Thread>(json),
        );
      },
      async subjectFigure(subjectId, actor) {
        return result(await send('GET', `/v1/subjects/${subjectId}/figure`, actor), (json) => json.figure);
      },
      async searchCard(subjectId, actor) {
        const response = await send('POST', '/v1/subjects:search', actor, {
          text: labels.get(subjectId),
          filter: { type: { in: ['schema:Book'] } },
          limit: 100,
        });
        return result(response, (json) => {
          const hit = (json.subjects as { id: string; figure?: PublicFigureView }[]).find(
            (candidate) => candidate.id === subjectId,
          );
          if (!hit) throw new Error(`Native subject.search omitted ${subjectId}: ${JSON.stringify(json)}`);
          if (!hit.figure) throw new Error(`Native subject.search omitted the figure for ${subjectId}`);
          return { subjectId: hit.id, figure: hit.figure };
        });
      },
      async realmFigure(subjectId, realmId, actor) {
        return result(
          await send(
            'GET',
            `/v1/subjects/${subjectId}/ratings?question=${STANDARD_QUESTION_ID}&population=${realmId}`,
            actor,
          ),
          (json) => json.figures[0] as RealmFigure,
        );
      },
      async joinPrivateRealm(member, options) {
        return result(
          await send(
            'POST',
            `/v1/realms/${fixture!.privateRealmId}/members`,
            options.actor,
            { accountId: member.id },
            options.key,
          ),
          (json) => json,
        );
      },
      async suspend(account, options) {
        return result(
          await send(
            'POST',
            `/v1/accounts/${account.id}:suspend`,
            options.actor,
            { reason: 'Controlled ineligible voter' },
            options.key,
          ),
          (json) => json,
        );
      },
      async createRealm(visibility, options) {
        const response = await send(
          'POST',
          '/v1/realms',
          options.actor,
          { title: 'Controlled discussion Realm', visibility, contextId: GLOBAL_CONTEXT },
          options.key,
        );
        const created = await result<{ realmId: string }>(response, (json) => json.realm);
        if (!created.value) return created;
        const { realmId } = created.value;
        const policy = await readPublicationPolicy(pool, { placeId: realmId, kind: 'discussion' }, Date.now() + 10_000);
        if (!policy) throw new Error('Missing Realm discussion policy');
        policies.set(realmId, policy);
        await installRealmMember(pool, realmId, author.id);
        if (visibility === 'protected') {
          await setup('POST', '/v1/grants', readGrant(realmId, author));
          await setup('POST', '/v1/grants', readGrant(realmId, reader));
        }
        return created;
      },
      async takeDownPost(postId, options) {
        return result(
          await send('POST', `/v1/posts/${postId}:takeDown`, options.actor, { reason: 'Hidden review' }, options.key),
          (json) => json,
        );
      },
      async removeRealm(realmId, options) {
        const path = `/v1/realms/${realmId}`;
        const { container } = await setup<{ container: { version: string; headRevisionId: string } }>(
          'GET',
          `${path}/lifecycle`,
          undefined,
          options.actor,
        );
        return result(
          await send(
            'POST',
            `${path}/removal`,
            options.actor,
            { expectedVersion: container.version, reason: 'Controlled Realm removal' },
            options.key,
            { 'if-match': JSON.stringify(container.headRevisionId) },
          ),
          (json) => json,
        );
      },
      async revokeRealmRead(realmId, viewer, options) {
        return result(
          await send('POST', '/v1/grants:revoke', options.actor, readGrant(realmId, viewer), options.key),
          (json) => json,
        );
      },
      async page(request) {
        const params = {
          limit: String(request.limit),
          ...(request.cursor ? { cursor: request.cursor } : {}),
        };
        const path =
          request.kind === 'threads'
            ? discussionThreadsPath(request, { ...params, sort: request.sort })
            : `/v1/threads/${request.threadId}/posts?${new URLSearchParams(params)}`;
        return result(await send('GET', path, request.actor), (json) => page<{ id: string }>(json));
      },
      async holdPage(request: PageRequest) {
        // This seam only delays the completed native selection/enrichment. It holds
        // no database lock and cannot prevent the independent mutation from committing.
        const key = request.kind === 'threads' ? policies.get(request.realmId) : request.threadId;
        if (!key) throw new Error('Missing disclosure policy');
        let enter!: () => void;
        const reached = new Promise<void>((resolve) => {
          enter = resolve;
        });
        let resume!: () => void;
        const released = new Promise<void>((resolve) => {
          resume = resolve;
        });
        pageHolds.set(key, { enter, released });
        const response = driver.page(request);
        void response.catch(() => {});
        let releasing: Promise<void> | undefined;
        const held: HeldPage = {
          reached: Promise.race([
            reached,
            response.then(() => {
              throw new Error('Page finished before final disclosure barrier');
            }),
          ]),
          response,
          release: () =>
            (releasing ??= (async () => {
              pageHolds.delete(key);
              resume();
              try {
                await response;
              } finally {
                holds.delete(held);
              }
            })()),
        };
        holds.add(held);
        return held;
      },
      effects,
    };
    return driver;
  } catch (error) {
    try {
      await close();
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], 'User cases construction failed');
    }
    throw error;
  }
}
