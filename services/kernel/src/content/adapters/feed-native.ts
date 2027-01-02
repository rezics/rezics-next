import type { Actor } from '../../request/access.ts';
import { AuthenticationError } from '../../access/contract/authentication.ts';
import { ProblemError } from '../../http/problem-error.ts';
import {
  ContentNotFoundError,
  discloseThreads,
  readPost,
  readThreadSearchMetadata,
  readCitationDisclosure,
  type PostEntry,
  type ThreadView,
} from '../reads.ts';
import { createFeedActivityStore, feedEventKey, type ActivityRef } from '../feed-activity.ts';
import { feedRoute, type FeedActivityTarget } from '../feed-activity-target.ts';
import { createConversationActivityBatch } from '../conversation-activity.ts';
import {
  feedActivityLanesForThreads,
  feedActivityReferences,
  projectFeedConversationActivity,
  staleFeedActivityThreads,
} from '../feed-conversation-activity.ts';
import { decodeFeedCursor, encodeFeedCursor, feedBinding, fingerprint } from '../feed-cursor.ts';
import { createFeedPhotoRead } from './feed-photos.ts';
import { feedAuthor, projectFeedPostProse, readFeedProse } from '../feed-summary.ts';
import type { FeedContentContextReference } from '../feed-context.ts';
import { projectFeedReactions } from '../feed-reactions.ts';
import { prepareFeedReactionAdvice } from '../feed-reaction-advice.ts';
import { prepareFeedSubjectReactions } from '../feed-subject-reactions.ts';
import { feedDiscoveryItem, homeDiscoverySelection, readFeedFocus } from '../feed-discovery.ts';
import { hitLanguagePreferences } from '../../search/index.ts';
import { prepareFeedRecommendations, readFeedIntroductionPins } from './feed-recommendations.ts';
import type { SubjectIntroduction } from '../../semantic/index.ts';
import { createFollowingCollectionCurators } from './feed-collection-curators.ts';
import { readFeedViewerFollows } from './feed-follows.ts';
import { createFeedQuestionSession } from '../feed-question.ts';
import { openFollowingRealm, type FollowingRealm } from '../feed-realm.ts';
import { openRealmSubjectPopulation, type RealmSubjectPopulation } from '../feed-subject-scope.ts';
import { createRealmCategoryMatcher } from '../realm-category-match.ts';
import type { FeedDependencies, FeedNativeSuppliers, FeedProducerCapabilities } from './feed-capabilities.ts';
export type { FeedDependencies } from './feed-capabilities.ts';
import { isDiscoveryReview, isFollowingPost, isFollowingThread } from '../core/index.ts';
import { followSupportTargetLimit } from '../../library/contract/index.ts';
import type {
  FeedActor,
  FeedApplicationPorts,
  FeedContinuationPort,
  FeedDiscoveryPort,
  FeedItem,
  FeedLaneCandidate,
  FeedLane,
  FeedPresentationPort,
  FeedPublicSummary,
  FeedPublicSummaryPort,
  FeedRefusalCode,
  FeedSourceState,
} from '../contract/index.ts';

// Only inside the authenticated Feed envelope. Guest continuations remain opaque Search cursors.
const GUEST_OPENING = 'home-opening:';

function asPlatformActor(actor: FeedActor, live: Actor): Actor {
  if (actor.kind === 'anonymous') return { kind: 'anonymous' };
  if (live.kind !== 'account' || live.accountId !== actor.accountId) throw new ProblemError('forbidden');
  return live;
}

function sourceState(error: unknown, suppliers: FeedProducerCapabilities): FeedSourceState {
  if (suppliers.isDeadline(error)) throw new ProblemError('deadline_exceeded');
  if (error instanceof AuthenticationError || suppliers.isAdmissionFailure(error)) throw error;
  if (error instanceof ProblemError) {
    if (
      [
        'forbidden',
        'platform_closed',
        'invalid_request',
        'unsupported_query',
        'invalid_cursor',
        'stale_cursor',
        'search_restart_required',
        'deadline_exceeded',
        'authentication_required',
        'invalid_credentials',
      ].includes(error.code)
    )
      throw error;
    if (['semantic_not_ready', 'index_not_ready'].includes(error.code)) return 'preparing';
  }
  return 'unavailable';
}

function refuse(code: FeedRefusalCode): never {
  if (code === 'authentication_required') throw new AuthenticationError(401, 'Bearer');
  throw new ProblemError(code);
}

function discoveryQuestionWitness(
  hit: Parameters<typeof feedDiscoveryItem>[0],
): Pick<FeedLaneCandidate, 'questionWitness' | 'questionWitnessState'> | Record<string, never> {
  if (hit.summary.kind !== 'review') return {};
  const context = hit.summary.value.searchContext;
  if (!context || context.state !== 'available' || context.target.state !== 'available')
    return { questionWitnessState: 'refused' };
  return {
    questionWitness: {
      kind: 'thread',
      subjectId: context.target.subject.id,
      threadId: hit.key.id,
      ...(context.citation.state === 'available'
        ? { voteRevision: context.citation.recorded.revision, voteQuestionId: context.citation.recorded.questionId }
        : {}),
    },
  };
}

function followingQuestionWitness(
  item: FeedItem,
  thread: ThreadView | undefined,
): Pick<FeedLaneCandidate, 'questionWitness' | 'questionWitnessState'> {
  if (item.key.owner !== 'content') return { questionWitnessState: 'absent' };
  if (!thread) throw new TypeError('Following content candidate lost its disclosed thread');
  if (thread.kind !== 'review') return { questionWitnessState: 'absent' };
  if (thread.subjectIds.length !== 1 || readCitationDisclosure(thread) === 'withheld')
    return { questionWitnessState: 'refused' };
  const opening = thread.firstPost;
  const citation = 'voteCitation' in opening ? opening.voteCitation : null;
  const witness = {
    subjectId: thread.subjectIds[0]!,
    threadId: thread.id,
    ...(citation === null ? {} : { voteRevision: citation.revision, voteQuestionId: citation.questionId }),
  };
  if (item.destination.kind === 'thread') return { questionWitness: { kind: 'thread', ...witness } };
  if (item.destination.kind === 'post')
    return { questionWitness: { kind: 'post', postId: item.destination.id, ...witness } };
  return { questionWitnessState: 'refused' };
}

// Only identical subscription reasons share an observation. Never reuse one across
// hydration, enrichment, or a selected-key reopen, even in this same request.
export async function selectFollowedActivities(
  activities: readonly Pick<ActivityRef, 'id' | 'target'>[],
  read: (targets: readonly FeedActivityTarget[]) => ReturnType<FeedNativeSuppliers['checkCurrentFollowSupport']>,
) {
  if (!activities.length) return new Set<string>();
  const key = (target: FeedActivityTarget) => `${target.type}:${target.id}`;
  const targets = [...new Map(activities.map(({ target }) => [key(target), target])).values()];
  const followed = new Set<string>();
  const check = async (batch: readonly FeedActivityTarget[]) => {
    const results = await read(batch);
    if (results.length !== batch.length) throw new ProblemError('dependency_unavailable');
    for (const [index, target] of batch.entries()) {
      const result = results[index];
      if (!result || key(result.target) !== key(target) || result.status === 'unavailable')
        throw new ProblemError('dependency_unavailable');
      if (result.status === 'following') followed.add(key(target));
    }
  };
  const checks: Promise<void>[] = [];
  const limit = followSupportTargetLimit(targets);
  for (let start = 0; start < targets.length; start += limit) checks.push(check(targets.slice(start, start + limit)));
  for (const outcome of await Promise.allSettled(checks)) if (outcome.status === 'rejected') throw outcome.reason;
  return new Set(activities.filter(({ target }) => followed.has(key(target))).map(({ id }) => id));
}

/** Request-scoped native producers for the Content feed application. */
export function createNativeFeedPorts(
  deps: FeedDependencies,
  liveActor: () => Actor,
  capabilities: FeedProducerCapabilities,
): FeedApplicationPorts {
  const activities = createFeedActivityStore(deps);
  const producers = capabilities.create(deps);
  const followingCurators = createFollowingCollectionCurators((ids, languages, deadline) =>
    producers.readAccounts({ kind: 'anonymous' }, ids, languages, deadline),
  );
  const content = { ...deps, access: deps.contentAccess };
  const contextSources = new Map<string, Readonly<{ thread: ThreadView; post?: PostEntry }>>();
  const activitySources = new Map<string, ActivityRef>();
  const contextWitnesses = new Map<string, string>();
  let contextReferences: Array<FeedContentContextReference & { source: 'discovery' | 'following' }> = [];
  let initialActivity: Awaited<ReturnType<ReturnType<typeof createConversationActivityBatch>['select']>> = [];
  let conversation = createConversationActivityBatch(deps.pool);
  let realm: FollowingRealm | undefined;
  let realmPopulation: RealmSubjectPopulation | undefined;

  function followedActivities(activities: readonly ActivityRef[], actor: Actor, deadline: number) {
    return selectFollowedActivities(activities, (targets) =>
      producers.checkCurrentFollowSupport(actor, { targets }, deadline),
    );
  }

  async function categoryCurrent(
    activity: ActivityRef,
    actor: Actor,
    deadline: number,
    matchesCategory: ReturnType<typeof createRealmCategoryMatcher>,
  ): Promise<boolean> {
    if (activity.target.type !== 'realm_category') return true;
    const thread = contextSources.get(activity.id)?.thread;
    if (thread?.firstPost.availability !== 'available') return false;
    const current = await readThreadSearchMetadata(content, thread.firstPost.threadId, {
      actor,
      deadline,
      authorRealmId: thread.placeId,
    });
    return (
      current.value?.openingId === thread.firstPost.id &&
      current.value.openingRevisionId === thread.firstPost.revisionId &&
      (await matchesCategory(thread, activity.target.id))
    );
  }

  async function retainFollowing(items: readonly FeedItem[], actor: Actor, deadline: number, scope: 'all' | 'realm') {
    const selected = new Map<string, ActivityRef>();
    for (const item of items) {
      if (item.source !== 'following') continue;
      const activity = activitySources.get(item.id);
      if (!activity) throw new ProblemError('dependency_unavailable');
      if (scope === 'all' || activity.target.type === 'realm' || activity.target.type === 'realm_category')
        selected.set(item.id, activity);
    }
    const matchesCategory = createRealmCategoryMatcher(content, actor, deadline);
    const matches = await Promise.all(
      items.map(async (item) => {
        const activity = selected.get(item.id);
        return activity && (await categoryCurrent(activity, actor, deadline, matchesCategory)) ? activity : null;
      }),
    );
    const supported = await followedActivities(
      matches.filter((activity) => activity !== null),
      actor,
      deadline,
    );
    return items.filter((item) => !selected.has(item.id) || supported.has(item.id));
  }

  async function hydrate(
    activity: ActivityRef,
    actor: Actor,
    deadline: number,
    summaries: ReadonlyMap<string, FeedPublicSummary | null>,
    threads: ReadonlyMap<string, ThreadView | null>,
    authors: Map<string, string>,
    matchesCategory: ReturnType<typeof createRealmCategoryMatcher>,
    followingRealm?: FollowingRealm,
  ): Promise<FeedItem | null> {
    const object = activity.object;
    if (activity.target.type === 'subject' && !summaries.get(activity.target.id)) return null;
    let item: FeedItem | null = null;
    if (object.owner === 'content') {
      const thread = threads.get(object.threadId);
      if (!thread || thread.availability !== 'available' || thread.firstPost.availability !== 'available') return null;
      if (
        object.kind === 'thread' &&
        activity.target.type === 'subject' &&
        !thread.subjectIds.includes(activity.target.id)
      )
        return null;
      if (followingRealm && followingRealm.realmId !== thread.placeId) return null;
      if (activity.target.type === 'realm_category') {
        if (object.kind !== 'thread' || thread.kind !== 'discussion') return null;
        if (!(await matchesCategory(thread, activity.target.id))) return null;
      }
      if (activity.target.type === 'realm' && activity.target.id !== thread.placeId) return null;
      let entry = thread.firstPost;
      let postAt = thread.createdAt;
      if (object.kind === 'post') {
        const post = (await readPost(content, object.threadId, object.id, { actor, deadline })).value;
        if (!post || post.availability !== 'available') return null;
        if (activity.target.type === 'subject' && !post.subjectIds.includes(activity.target.id)) return null;
        postAt = post.createdAt;
        entry = post;
      }
      // Keep the exact revision in the source witness. Project prose only for the selected page.
      const revision = { postId: entry.id, revisionId: entry.revisionId };
      authors.set(activity.id, entry.authorId);
      const summary = {
        revision,
        ...(thread.publishedByDelegate ? { publishedByDelegate: true as const } : {}),
        id: thread.id,
        kind: thread.kind,
        ...(thread.question ? { question: true as const } : {}),
        title: thread.title,
        createdAt: thread.createdAt,
      };
      item =
        object.kind === 'thread'
          ? {
              id: activity.id,
              source: 'following',
              key: { owner: 'content', kind: 'thread', route: object.route, id: object.id },
              occurredAt: activity.occurredAt,
              summary,
              destination: { kind: 'thread', id: object.id, title: thread.title },
            }
          : {
              id: activity.id,
              source: 'following',
              key: { owner: 'content', kind: 'post', route: object.route, id: object.id },
              occurredAt: activity.occurredAt,
              summary: {
                revision,
                ...(entry.publishedByDelegate ? { publishedByDelegate: true as const } : {}),
                id: object.id,
                threadId: thread.id,
                title: thread.title,
                createdAt: postAt,
              },
              destination: { kind: 'post', id: object.id, threadId: thread.id, postId: object.id, title: thread.title },
            };
      contextSources.set(activity.id, {
        thread,
        ...(object.kind === 'post' ? { post: entry } : {}),
      });
    } else if (object.owner === 'semantic') {
      if (followingRealm && object.realmId !== followingRealm.realmId) return null;
      if (activity.target.type === 'realm' && activity.target.id !== object.realmId) return null;
      const publication = await producers.readPublication(object.realmId, object.id, actor, deadline);
      if (!publication || publication.publicationId !== object.publicationId) return null;
      const summary = summaries.get(object.id);
      if (!summary) return null;
      item = {
        id: activity.id,
        source: 'following',
        key: { owner: 'semantic', kind: summary.type, route: feedRoute(summary.id), id: summary.id },
        occurredAt: activity.occurredAt,
        summary,
        destination: { kind: 'subject', id: summary.id, title: summary.label?.value ?? null },
      };
    } else {
      if (followingRealm) return null;
      const collection = await producers.readCollection(actor, object.id, deadline);
      if (collection.id !== object.id || collection.visibility !== 'public' || collection.title === null) return null;
      item = followingCurators.retain(
        {
          id: activity.id,
          source: 'following',
          key: { owner: 'library', kind: 'collection', route: object.route, id: object.id },
          occurredAt: activity.occurredAt,
          summary: {
            id: collection.id,
            title: collection.title,
            description: collection.description,
            curator: { state: 'unavailable', reason: 'native_projection' },
            presentationKind: collection.presentationKind,
            presentationKindSource: collection.presentationKindSource,
            cover: collection.cover,
            coverSource: collection.coverSource,
          },
          destination: { kind: 'collection', id: collection.id, title: collection.title },
        },
        collection.curatorAccountId,
      );
    }
    if (item) activitySources.set(item.id, activity);
    return item;
  }

  const continuation: FeedContinuationPort = {
    page(actor, query, deadline, languages) {
      return producers.continuation.list(asPlatformActor(actor, liveActor()), query, deadline, languages);
    },
  };
  const publicSummary: FeedPublicSummaryPort = {
    read(actor, ids, languages, deadline) {
      return producers.publicSummary.read(asPlatformActor(actor, liveActor()), { ids, languages, deadline });
    },
  };
  const presentation: FeedPresentationPort = { present: producers.present };

  // A retained read may exclude a changed placement, but can never substitute a new revision.
  const introductions = new Map<string, SubjectIntroduction>();
  const discovery: FeedDiscoveryPort | undefined =
    deps.feedDiscovery || deps.discovery
      ? {
          async page(input) {
            const actor = asPlatformActor(input.actor, liveActor());
            const principal = actor.kind === 'account' ? (`account:${actor.accountId}` as const) : 'anonymous';
            const { filter, publicCatalogue } = homeDiscoverySelection(input.kind);
            const signed = actor.kind === 'account';
            const guestOpening = !signed && input.cursor?.startsWith(GUEST_OPENING);
            const focus = input.focus ?? input.outsideFocus;
            const request = {
              representation: 'discovery-v1' as const,
              limit: input.limit,
              ...hitLanguagePreferences(input.languages),
              ...(!input.global && filter && { filter }),
              ...(input.realmId === undefined ? {} : { realmId: input.realmId }),
              ...(signed && { descriptions: true }),
              ...((signed || input.publishedHomeOrder) && { sort: 'id' as const }),
              ...(focus && { text: readFeedFocus(focus) }),
              ...(!signed && !guestOpening && input.cursor ? { cursor: input.cursor } : {}),
            };
            let replay: string | undefined;
            let positions: readonly string[] | undefined;
            const context = {
              access: deps.access,
              actor,
              deadline: input.deadline,
              feedIntroductions: {
                scope: !input.global && publicCatalogue ? ('subjects' as const) : ('mixed' as const),
                ...(!signed &&
                  !input.cursor && {
                    opening: {
                      onFirst(address: string) {
                        replay = GUEST_OPENING + address;
                      },
                    },
                  }),
                ...(guestOpening && { opening: { after: input.cursor!.slice(GUEST_OPENING.length) } }),
                async select(ids: readonly string[]) {
                  const eligible = new Set<string>();
                  // Discovery may present 200 candidates. Each placement read is bounded to 100.
                  for (let start = 0; start < ids.length; start += 100) {
                    const pins = await readFeedIntroductionPins(
                      deps,
                      capabilities,
                      ids.slice(start, start + 100),
                      actor,
                      input.languages,
                      input.deadline,
                    );
                    for (const [id, pin] of pins) {
                      const previous = introductions.get(id);
                      if (
                        previous &&
                        (previous.language !== pin.language ||
                          previous.postId !== pin.postId ||
                          previous.revisionId !== pin.revisionId)
                      )
                        continue;
                      introductions.set(id, pin);
                      eligible.add(id);
                    }
                  }
                  return eligible;
                },
              },
              ...(signed && {
                feedWindow: {
                  candidateLimit: input.candidateLimit,
                  ...(input.recentPrivate && {
                    recentObjects: new Set(input.recentPrivate.map((id) => id.replace(/^commerce:/, 'library:'))),
                  }),
                  ...(input.outsideFocus && { outsideFocus: true as const }),
                  ...(input.cursor && { after: input.cursor }),
                  onFirst(address: string) {
                    replay = address;
                  },
                  onPositions(addresses: readonly string[]) {
                    positions = addresses;
                  },
                },
              }),
              ...(input.publishedHomeOrder && { publishedHomeOrder: true as const }),
              ...(realmPopulation ? { realmPopulation } : {}),
            };
            const retained = deps.feedDiscovery ? await deps.feedDiscovery(principal, request, context) : undefined;
            try {
              const page = retained?.page ?? (await deps.discovery!(principal, request, context));
              const candidate = (hit: (typeof page.hits)[number]) => {
                const item = feedDiscoveryItem(hit);
                if (
                  !input.global &&
                  ((publicCatalogue && item.key.owner !== 'semantic') ||
                    (input.kind !== undefined && input.kind !== item.key.kind))
                )
                  throw new ProblemError('dependency_unavailable');
                return { item, ...discoveryQuestionWitness(hit) };
              };
              // Templates have their own catalogue and no Home card. Consume their native
              // positions without fetching replacements or shifting an item's authority.
              const keys = new Map<string, (typeof page.hits)[number]['key']>();
              const candidates = page.hits.flatMap((hit, index) => {
                if (input.global && hit.summary.kind === 'template') return [];
                const row = candidate(hit);
                keys.set(row.item.id, hit.key);
                const after = positions?.[index];
                return [{ ...row, ...(after && { after }) }];
              });
              return {
                candidates,
                next: page.next ?? false,
                ...(replay ? { replay } : {}),
                asOf: page.as_of,
                ...(retained
                  ? {
                      retainedDiscovery: {
                        async current(ids: readonly string[]) {
                          const requested = ids.map((id) => {
                            const key = keys.get(id);
                            if (!key) throw new TypeError('Home final must retain its original Discovery key');
                            return key;
                          });
                          const current = await retained.current(requested);
                          return current.flatMap((hit) => (hit ? [candidate(hit)] : []));
                        },
                        finish: () => retained.finish(),
                        close: () => retained.close(),
                      },
                    }
                  : {}),
              };
            } catch (error) {
              await retained?.close();
              throw error;
            }
          },
        }
      : undefined;

  return {
    continuation,
    publicSummary,
    presentation,
    ...(discovery === undefined ? {} : { discovery }),
    followingCurators,
    question: {
      open(actor, ratingQuestionId, deadline) {
        return createFeedQuestionSession(content, asPlatformActor(actor, liveActor()), ratingQuestionId, deadline);
      },
    },
    following: {
      async page(input) {
        const actor = asPlatformActor(input.actor, liveActor());
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const page =
          input.selectedActivityIds === undefined
            ? await activities.pageFollowingActivity(
                actor.accountId,
                {
                  limit: input.limit,
                  boundary: input.boundary,
                  ...(input.cursor ? { cursor: input.cursor } : {}),
                },
                input.deadline,
              )
            : {
                activities: await activities.readFollowingActivity(
                  actor.accountId,
                  input.selectedActivityIds,
                  input.boundary,
                  input.deadline,
                ),
                next: null,
              };
        const initialSupport = await followedActivities(page.activities, actor, input.deadline);
        // Keep every raw position for pagination but avoid opening a withdrawn subscription's sources.
        const supported = page.activities.filter(({ id }) => initialSupport.has(id));
        const ids = [
          ...new Set(
            supported.flatMap((activity) => [
              ...(activity.object.owner === 'semantic' ? [activity.object.id] : []),
              ...(activity.target.type === 'subject' ? [activity.target.id] : []),
            ]),
          ),
        ];
        const threadIds = [
          ...new Set(
            supported.flatMap((activity) => (activity.object.owner === 'content' ? [activity.object.threadId] : [])),
          ),
        ];
        const [subjectRead, threadRead] = await Promise.allSettled([
          publicSummary.read(input.actor, ids, input.languages, input.deadline),
          discloseThreads(content, threadIds, { actor, deadline: input.deadline }),
        ]);
        if (subjectRead.status === 'rejected') throw subjectRead.reason;
        if (threadRead.status === 'rejected') throw threadRead.reason;
        const summaries = subjectRead.value;
        const disclosed = threadRead.value;
        const threads = new Map(threadIds.map((id, index) => [id, disclosed[index]!.value]));
        const authorIds = new Map<string, string>();
        const matchesCategory = createRealmCategoryMatcher(content, actor, input.deadline);
        const hydrated = await Promise.all(
          page.activities.map(async (activity) => {
            if (!initialSupport.has(activity.id)) return { item: null };
            try {
              return {
                item: await hydrate(
                  activity,
                  actor,
                  input.deadline,
                  summaries,
                  threads,
                  authorIds,
                  matchesCategory,
                  realm,
                ),
              };
            } catch (error) {
              if (
                error instanceof ContentNotFoundError ||
                (error instanceof ProblemError && error.code === 'not_found')
              )
                return { item: null };
              throw error;
            }
          }),
        );
        const accounts = await producers.readAccounts(
          actor,
          [...new Set(authorIds.values())],
          input.languages,
          input.deadline,
        );
        const currentSupport = await followedActivities(
          page.activities.filter((_, index) => hydrated[index]!.item !== null),
          actor,
          input.deadline,
        );
        const candidates = hydrated.map(({ item }, index) => {
          const followingEvent = feedEventKey(page.activities[index]!.source);
          if (!item || !currentSupport.has(item.id)) return { item: null, followingEvent };
          if (item.key.owner === 'content' && 'createdAt' in item.summary) {
            const authorId = authorIds.get(item.id);
            const author = authorId ? feedAuthor(accounts.get(authorId)) : undefined;
            if (author) item.summary = { ...item.summary, author };
          }
          return { item, followingEvent, ...followingQuestionWitness(item, contextSources.get(item.id)?.thread) };
        });
        return { candidates, next: page.next ?? false };
      },
    },
    admission: {
      async following(actor, deadline) {
        const live = asPlatformActor(actor, liveActor());
        await producers.checkCurrentFollowSupport(live, { targets: [] }, deadline);
        await producers.admit(live, 'personal_library', 'follow:list', deadline);
      },
      async personalLibrary(actor, deadline) {
        const live = asPlatformActor(actor, liveActor());
        await producers.admit(live, 'personal_library', 'library_entry:list', deadline);
      },
      async readingProgress(actor, deadline) {
        const live = asPlatformActor(actor, liveActor());
        await producers.admit(live, 'reading_progress', 'progress_session:list', deadline);
      },
      async discovery(actor, kind, deadline, explore) {
        const live = asPlatformActor(actor, liveActor());
        if (!homeDiscoverySelection(kind).publicCatalogue)
          await producers.admit(live, 'search', 'subject:search', deadline);
        // Only an unqualified Explore request may opt into the full Search population.
        // Existing readers retain catalogue discovery when that optional capability is closed.
        if (explore && kind === undefined && actor.kind === 'account' && actor.scopes.includes('subject:search')) {
          try {
            await producers.admit(live, 'search', 'subject:search', deadline);
            return 'global' as const;
          } catch (error) {
            if (!(error instanceof ProblemError && (error.code === 'platform_closed' || error.code === 'forbidden')))
              throw error;
          }
        }
      },
    },
    cursor: {
      fingerprint,
      encode(actor, query, languages, position, now) {
        const live = asPlatformActor(actor, liveActor());
        return encodeFeedCursor(
          deps.tokens,
          feedBinding(live, query.stream ?? 'home', query.limit ?? 20, languages, query.kind, {
            ...(query.realmId === undefined ? {} : { realmId: query.realmId }),
            ...(query.ratingQuestionId === undefined ? {} : { ratingQuestionId: query.ratingQuestionId }),
            ...(query.mix && { mix: query.mix }),
            ...(query.global && { global: true as const }),
            ...(query.focus && { focus: fingerprint(query.focus) }),
          }),
          position,
          now,
        );
      },
      decode(actor, query, languages, cursor, now) {
        const live = asPlatformActor(actor, liveActor());
        return decodeFeedCursor(
          deps.tokens,
          feedBinding(live, query.stream ?? 'home', query.limit ?? 20, languages, query.kind, {
            ...(query.realmId === undefined ? {} : { realmId: query.realmId }),
            ...(query.ratingQuestionId === undefined ? {} : { ratingQuestionId: query.ratingQuestionId }),
            ...(query.mix && { mix: query.mix }),
            ...(query.global && { global: true as const }),
            ...(query.focus && { focus: fingerprint(query.focus) }),
          }),
          cursor,
          now,
        );
      },
    },
    realm: {
      async open(actor, realmId, deadline) {
        realm = await openFollowingRealm(deps, asPlatformActor(actor, liveActor()), realmId, deadline);
        return realm;
      },
      async openPopulation(actor, selected, deadline) {
        realmPopulation = await openRealmSubjectPopulation(
          deps,
          asPlatformActor(actor, liveActor()),
          selected.realmId,
          deadline,
        );
        return { realmId: selected.realmId, finish: () => realmPopulation!.finish() };
      },
    },
    finish: {
      async beginConversation(items, deadline) {
        const activityReferences = feedActivityReferences(items as Parameters<typeof feedActivityReferences>[0]);
        conversation = createConversationActivityBatch(deps.pool);
        initialActivity = [];
        if (!activityReferences.threadIds.length) return {};
        try {
          initialActivity = await conversation.select(activityReferences.threadIds, deadline);
          return {};
        } catch (error) {
          return {
            rewind: feedActivityLanesForThreads(activityReferences, new Set(activityReferences.threadIds)),
            error,
          };
        }
      },
      async confirmConversation(items, deadline) {
        if (!initialActivity.length) return { items };
        const activityReferences = feedActivityReferences(items as Parameters<typeof feedActivityReferences>[0]);
        try {
          const finalActivity = await conversation.confirm(initialActivity, deadline);
          const staleThreads = staleFeedActivityThreads(finalActivity);
          if (staleThreads.size) {
            return {
              items,
              rewind: feedActivityLanesForThreads(activityReferences, staleThreads),
              error: new ProblemError('dependency_unavailable'),
            };
          }
          projectFeedConversationActivity(
            items as Parameters<typeof projectFeedConversationActivity>[0],
            finalActivity,
          );
          return { items };
        } catch (error) {
          return {
            items,
            rewind: feedActivityLanesForThreads(activityReferences, new Set(activityReferences.threadIds)),
            error,
          };
        }
      },
      async contentContext(items, actor, languages, deadline) {
        const live = asPlatformActor(actor, liveActor());
        const discussionSubjects = new Map<string, string>();
        contextReferences = [];
        contextWitnesses.clear();
        for (const item of items) {
          if (isDiscoveryReview(item)) {
            const source = contextSources.get(item.id);
            contextReferences.push({
              key: item.id,
              source: item.source,
              threadId: item.key.id,
              ...(source ? { initialThread: source.thread } : {}),
            });
          } else if (isFollowingThread(item)) {
            const source = contextSources.get(item.id);
            const target = activitySources.get(item.id)?.target;
            if (source?.thread.kind === 'discussion' && target?.type === 'subject')
              discussionSubjects.set(item.id, target.id);
            contextReferences.push({
              key: item.id,
              source: item.source,
              threadId: item.key.id,
              ...(source ? { initialThread: source.thread } : {}),
            });
          } else if (isFollowingPost(item)) {
            const source = contextSources.get(item.id);
            contextReferences.push({
              key: item.id,
              source: item.source,
              threadId: item.summary.threadId,
              postId: item.key.id,
              ...(source ? { initialThread: source.thread, ...(source.post ? { initialPost: source.post } : {}) } : {}),
            });
          }
        }
        if (!contextReferences.length) return { items };
        try {
          const composition = await capabilities.prepareContentContext(
            content,
            contextReferences,
            { actor: live, deadline },
            languages,
            { readPhotos: createFeedPhotoRead(deps, live, deadline) },
          );
          const composed = await composition.finish();
          const visibleSubjects = discussionSubjects.size
            ? await publicSummary.read(actor, [...new Set(discussionSubjects.values())], languages, deadline)
            : null;
          const concealed = new Set<string>();
          const selectedPosts: Parameters<typeof projectFeedPostProse>[] = [];
          for (const reference of contextReferences) {
            const item = items.find((candidate) => candidate.id === reference.key);
            const context = composed.contexts.get(reference.key);
            if (context)
              contextWitnesses.set(reference.key, JSON.stringify({ thread: context.thread, post: context.post }));
            const thread = context?.thread;
            const discussionSubject = discussionSubjects.get(reference.key);
            const original = contextSources.get(reference.key)?.thread;
            if (
              !item ||
              !thread ||
              thread.availability !== 'available' ||
              thread.firstPost.availability !== 'available' ||
              (discussionSubject !== undefined &&
                (!visibleSubjects?.has(discussionSubject) || !thread.subjectIds.includes(discussionSubject))) ||
              (activitySources.get(reference.key)?.target.type === 'realm_category' &&
                (original?.firstPost.availability !== 'available' ||
                  thread.placeId !== original.placeId ||
                  thread.firstPost.revisionId !== original.firstPost.revisionId))
            ) {
              concealed.add(reference.key);
              continue;
            }
            const reviewContext = context.reviewContext;
            if (isDiscoveryReview(item)) {
              const summary = { ...item.summary };
              if (context.photos) summary.photos = context.photos;
              else delete summary.photos;
              summary.title = thread.title;
              selectedPosts.push([summary, thread.firstPost]);
              if (context.threadAuthor)
                summary.author = {
                  displayName: context.threadAuthor.displayName,
                  handle: context.threadAuthor.handle,
                };
              else delete summary.author;
              if (reviewContext?.target.state === 'available')
                summary.subject = {
                  id: reviewContext.target.subject.id,
                  title: reviewContext.target.subject.label?.value ?? null,
                };
              else summary.subject = null;
              if (reviewContext) summary.reviewContext = reviewContext;
              else delete summary.reviewContext;
              item.summary = summary;
              item.destination = { ...item.destination, title: thread.title };
            } else if (isFollowingThread(item)) {
              const summary = { ...item.summary };
              if (context.photos) summary.photos = context.photos;
              else delete summary.photos;
              summary.id = thread.id;
              summary.kind = thread.kind;
              if (thread.question) summary.question = true;
              else delete summary.question;
              summary.title = thread.title;
              summary.createdAt = thread.createdAt;
              if (thread.publishedByDelegate) summary.publishedByDelegate = true;
              else delete summary.publishedByDelegate;
              selectedPosts.push([summary, thread.firstPost]);
              if (context.threadAuthor) summary.author = context.threadAuthor;
              else delete summary.author;
              if (reviewContext) summary.reviewContext = reviewContext;
              else delete summary.reviewContext;
              item.summary = summary;
              item.destination = { ...item.destination, title: thread.title };
            } else if (isFollowingPost(item)) {
              const post = context.post;
              if (!post || post.availability !== 'available') {
                concealed.add(reference.key);
                continue;
              }
              const summary = { ...item.summary };
              if (context.photos) summary.photos = context.photos;
              else delete summary.photos;
              summary.threadId = thread.id;
              summary.title = thread.title;
              summary.createdAt = post.createdAt;
              if (post.publishedByDelegate) summary.publishedByDelegate = true;
              else delete summary.publishedByDelegate;
              selectedPosts.push([summary, post]);
              if (context.postAuthor) summary.author = context.postAuthor;
              else delete summary.author;
              if (reviewContext) summary.reviewContext = reviewContext;
              else delete summary.reviewContext;
              if (context.parentContext) summary.parentContext = context.parentContext;
              else delete summary.parentContext;
              item.summary = summary;
              item.destination = { ...item.destination, title: thread.title };
            }
          }
          const prose = await readFeedProse(
            selectedPosts.map(([, post]) => post.body),
            async (ids) => {
              try {
                return await publicSummary.read(actor, ids, languages, deadline);
              } catch (error) {
                // A failed optional reference must not hide the post. Propagate request-wide refusals.
                sourceState(error, capabilities);
              }
            },
          );
          for (const [summary, post] of selectedPosts) projectFeedPostProse(summary, post, prose.get(post.body));
          return { items: concealed.size ? items.filter((item) => !concealed.has(item.id)) : items };
        } catch (error) {
          return {
            items,
            rewind: new Set(contextReferences.map(({ source }) => source)),
            error,
          };
        }
      },
      async reactions(items, actor, deadline) {
        const live = asPlatformActor(actor, liveActor());
        try {
          const projected = await projectFeedReactions(
            content,
            live,
            items as Parameters<typeof projectFeedReactions>[2],
            deadline,
          );
          const hasFollowingTargets = items.some((item) => item.source === 'following' && item.key.owner === 'content');
          const hasDiscoveryReviews = items.some(
            (item) => item.source === 'discovery' && item.key.owner === 'content' && item.key.kind === 'review',
          );
          return {
            items: projected.items as FeedItem[],
            ...(projected.reactionsAsOf === undefined ? {} : { reactionsAsOf: projected.reactionsAsOf }),
            ...(hasFollowingTargets || hasDiscoveryReviews ? {} : {}),
          };
        } catch (error) {
          const rewind = new Set<FeedLane>();
          if (items.some((item) => item.source === 'following' && item.key.owner === 'content'))
            rewind.add('following');
          if (
            items.some(
              (item) => item.source === 'discovery' && item.key.owner === 'content' && item.key.kind === 'review',
            )
          )
            rewind.add('discovery');
          return { items, rewind, error };
        }
      },
      async reactionAdvice(items, actor, deadline, stream) {
        if (stream !== 'home') return { items };
        const live = asPlatformActor(actor, liveActor());
        const advice = prepareFeedReactionAdvice(
          items as Parameters<typeof prepareFeedReactionAdvice>[0],
          contextWitnesses,
          {
            pool: deps.pool,
            ...(deps.viewerActionRuntime === undefined ? {} : { viewerActionRuntime: deps.viewerActionRuntime }),
          },
          live,
          deadline,
        );
        return {
          items: advice.items as FeedItem[],
          hasTargets: advice.hasTargets,
          finish: async (current) =>
            (await advice.finish(current as Parameters<typeof advice.finish>[0])) as FeedItem[],
        };
      },
      async prepareRecommendations(items, actor, languages, deadline) {
        let failure: { error: unknown } | undefined;
        const publish = await prepareFeedRecommendations(
          deps,
          capabilities,
          items,
          asPlatformActor(actor, liveActor()),
          languages,
          deadline,
          (error) => sourceState(error, capabilities),
          (error) => {
            failure = { error };
          },
        );
        if (!publish && !items.some((item) => item.source === 'discovery' && item.destination.kind === 'subject'))
          return;
        return async (admitted: FeedItem[]) => {
          const current = publish ? await publish(admitted) : admitted;
          const released = current.filter((item) => {
            if (item.source !== 'discovery' || item.destination.kind !== 'subject') return true;
            const pin = introductions.get(item.key.id);
            const about = 'about' in item.summary ? item.summary.about : undefined;
            return (
              pin &&
              about &&
              pin.language === about.language &&
              pin.postId === about.revision.postId &&
              pin.revisionId === about.revision.revisionId
            );
          });
          return {
            items: released,
            ...(failure &&
              released.length < current.length && { rewind: new Set<FeedLane>(['discovery']), error: failure.error }),
          };
        };
      },
      async subjectReactions(items, actor, deadline) {
        const subjectLanes = new Set(
          items.filter((item) => item.destination.kind === 'subject').map((item) => item.source as FeedLane),
        );
        if (!subjectLanes.size) return { items };
        try {
          const live = asPlatformActor(actor, liveActor());
          const composition = await prepareFeedSubjectReactions(
            deps,
            live,
            items as Parameters<typeof prepareFeedSubjectReactions>[2],
            deadline,
          );
          return { items: (await composition.finish()) as FeedItem[] };
        } catch (error) {
          return { items, rewind: subjectLanes, error };
        }
      },
      async followSupport(items, actor, deadline) {
        const live = asPlatformActor(actor, liveActor());
        try {
          return { items: await retainFollowing(items, live, deadline, 'all') };
        } catch (error) {
          return { items, rewind: new Set<FeedLane>(['following']), error };
        }
      },
      viewerFollows(items, actor, deadline) {
        const live = asPlatformActor(actor, liveActor());
        return live.kind === 'account'
          ? readFeedViewerFollows(producers.readViewerFollows, live, items, deadline)
          : Promise.resolve(undefined);
      },
      async preparePersonalActions(items, actor, languages, deadline) {
        const live = asPlatformActor(actor, liveActor());
        if (live.kind !== 'account') return undefined;
        return capabilities.prepareViewerPersonalActions(deps, live, items, deadline, languages);
      },
      async reopenSelected(items, actor, _query, languages, deadline) {
        if (!contextReferences.length) return items;
        const live = asPlatformActor(actor, liveActor());
        const finalContexts = await (
          await capabilities.prepareContentContext(
            content,
            contextReferences.map(({ key, threadId, postId }) => ({
              key,
              threadId,
              ...(postId === undefined ? {} : { postId }),
            })),
            { actor: live, deadline },
            languages,
          )
        ).finish();
        const current = items.filter((item) => {
          if (!contextWitnesses.has(item.id)) return true;
          const context = finalContexts.contexts.get(item.id);
          return (
            !!context &&
            JSON.stringify({ thread: context.thread, post: context.post }) === contextWitnesses.get(item.id)
          );
        });
        return retainFollowing(current, live, deadline, 'realm');
      },
    },
    classifyFailure: (error) => sourceState(error, capabilities),
    refuse,
    now: () => deps.clock(),
  };
}
