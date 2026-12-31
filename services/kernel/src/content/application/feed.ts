import { discoveryWindow } from './discovery-window.ts';
import {
  FEED_CONTINUE_WIDTH,
  FEED_LANES,
  FEED_RECENT_PRIVATE_LIMIT,
  FeedRefusedError,
  type FeedActor,
  type FeedApplicationPorts,
  type FeedContinuationSubject,
  type FeedItem,
  type PublishedFeedItem,
  type FeedLane,
  type FeedLaneCandidate,
  type FeedLaneLoad,
  type FeedPage,
  type FeedPosition,
  type FeedReadQuery,
  type FeedReads,
  type FeedSourceState,
  type FeedRealmSession,
  type FeedStream,
} from '../contract/index.ts';
import {
  admitFeedCandidateReservation,
  admitFeedPageLimit,
  advanceFeedFrontier,
  canonicalFeedObject,
  feedDiscoveryBudget,
  feedHasReadyFrontier,
  feedLaneWidths,
  initialFeedPosition,
  initialFeedSources,
  mergeFeedLanes,
  rejectFeedKindMismatches,
  rewindFeedLanes,
} from '../core/index.ts';

function publishedItem(item: FeedItem): item is PublishedFeedItem {
  return (
    item.source !== 'discovery' ||
    item.destination.kind !== 'subject' ||
    ('about' in item.summary && !!item.summary.about?.revision)
  );
}

function asAccount(actor: FeedActor) {
  return actor.kind === 'account' ? actor : undefined;
}

function mutableSources(value: ReturnType<typeof initialFeedSources>): {
  discovery: FeedSourceState;
  following: FeedSourceState;
  continue: FeedSourceState;
} {
  return { ...value };
}

function continueCandidate(
  row: FeedContinuationSubject,
  fingerprint: (value: unknown) => string,
  route: (id: string) => number,
): FeedLaneCandidate {
  const after = fingerprint([row.subjectId, row.lastActivityAt]);
  const summary = row.subject;
  if (!summary) return { after, item: null };
  return {
    after,
    item: {
      id: `continue:${summary.id}`,
      source: 'continue',
      key: { owner: 'semantic', kind: summary.type, route: route(summary.id), id: summary.id },
      occurredAt: row.lastActivityAt,
      summary,
      continue: row,
      destination: { kind: 'subject', id: summary.id, title: summary.label?.value ?? null },
    },
  };
}

/** One bounded mixed Home page. Foreign producers are ports; missing authority is unavailable. */
export function createFeedApplication(
  ports: FeedApplicationPorts,
  options: Readonly<{ route?(id: string): number }> = {},
): FeedReads {
  const routeOf = options.route ?? ((id: string) => Number.parseInt(id.replaceAll('-', '').slice(0, 4), 16) % 65536);

  return {
    async list(actor, query, deadline, languages): Promise<FeedPage> {
      const stream: FeedStream = query.stream ?? 'home';
      let limit: number;
      try {
        limit = admitFeedPageLimit(query.limit);
      } catch {
        return ports.refuse('invalid_request');
      }
      const personal = actor.kind === 'account';
      if (stream === 'following' && !personal) return ports.refuse('authentication_required');
      const explore = query.mix === 'explore';
      if ((explore && stream !== 'home') || (query.focus !== undefined && !explore))
        return ports.refuse('invalid_request');
      if (explore && !personal) return ports.refuse('authentication_required');
      const widths = feedLaneWidths({ stream, personal, limit, explore });
      const account = asAccount(actor);
      const admissions: Promise<void | 'global'>[] = [];
      if (account) {
        if (
          !account.scopes.includes('follow:list') ||
          (stream === 'home' &&
            (!account.scopes.includes('library_entry:list') || !account.scopes.includes('progress_session:list')))
        )
          return ports.refuse('forbidden');
        admissions.push(ports.admission.following(account, deadline));
        if (stream === 'home') {
          admissions.push(ports.admission.personalLibrary(account, deadline));
          admissions.push(ports.admission.readingProgress(account, deadline));
        }
      }
      if (stream === 'home') admissions.push(ports.admission.discovery(actor, query.kind, deadline, explore));
      // Each owner admits its own boundary. Drain all reads and keep the same denial precedence.
      const grants = await Promise.allSettled(admissions);
      for (const admission of grants) if (admission.status === 'rejected') throw admission.reason;
      const globalDiscovery = grants.some((grant) => grant.status === 'fulfilled' && grant.value === 'global');
      const now = ports.now();
      const bindingQuery: FeedReadQuery & { global?: true } = {
        ...query,
        ...(globalDiscovery && { global: true as const }),
        stream,
        limit,
      };
      const position: FeedPosition = query.cursor
        ? await ports.cursor.decode(actor, bindingQuery, languages, query.cursor, now)
        : {
            ...initialFeedPosition({ stream, personal, boundary: now.toISOString() }),
            ...(explore && { continue: false as const }),
            ...(explore && widths.following === 0 && { following: false as const }),
          };
      const question =
        query.ratingQuestionId === undefined
          ? undefined
          : await ports.question.open(actor, query.ratingQuestionId, deadline);
      if (query.cursor !== undefined && question !== undefined && position.ratingQuestionRevision !== question.revision)
        return ports.refuse('invalid_cursor');
      let realm: FeedRealmSession | undefined;
      let realmPopulation: FeedRealmSession | undefined;
      if (query.realmId !== undefined) {
        realm = await ports.realm.open(actor, query.realmId, deadline);
        if (stream === 'home') realmPopulation = await ports.realm.openPopulation(actor, realm, deadline);
      }
      const sources = mutableSources(initialFeedSources({ stream, personal }));
      const lanes: Record<FeedLane, FeedLaneCandidate[]> = { continue: [], following: [], discovery: [] };
      const next: { -readonly [K in keyof FeedPosition]: FeedPosition[K] } = { ...position };
      if (question) next.ratingQuestionRevision = question.revision;
      let continueFingerprint = '';
      let discoveryAsOf: string | undefined;
      let retainedDiscovery: FeedLaneLoad['retainedDiscovery'];
      if (explore) {
        sources.continue = 'not_requested';
        if (!widths.following) sources.following = 'not_requested';
      }
      admitFeedCandidateReservation({
        ...widths,
        focused: !!query.focus,
        realmSelected: realm !== undefined,
      });

      const resetLane = (lane: FeedLane) => {
        lanes[lane] = [];
        next[lane] = position[lane];
        if (lane === 'continue') next.resume = position.resume;
      };
      const failLane = (lane: FeedLane, error: unknown) => {
        resetLane(lane);
        sources[lane] =
          error instanceof FeedRefusedError && error.code === 'dependency_unavailable'
            ? 'unavailable'
            : ports.classifyFailure(error);
      };

      let discoveryReplay: string | undefined;
      const loadLane = async (lane: FeedLane, selectedFollowing?: readonly string[]) => {
        if (position[lane] === false) return;
        try {
          if (lane === 'discovery') {
            if (!ports.discovery) throw new FeedRefusedError('dependency_unavailable');
            const page = await discoveryWindow(ports.discovery, {
              actor,
              limit: widths.discovery,
              candidateLimit: feedDiscoveryBudget(widths.discovery, widths.continued, !!query.focus),
              ...(position.recentPrivate && { recentPrivate: position.recentPrivate }),
              ...(globalDiscovery && { global: true as const }),
              ...(query.focus && { focus: query.focus }),
              languages,
              deadline,
              ...(stream === 'home' &&
                actor.kind === 'anonymous' &&
                query.kind === undefined &&
                query.realmId === undefined &&
                query.ratingQuestionId === undefined && { publishedHomeOrder: true as const }),
              ...(query.kind === undefined ? {} : { kind: query.kind }),
              ...(realm ? { realmId: realm.realmId } : {}),
              ...(position.discovery ? { cursor: position.discovery } : {}),
            });
            retainedDiscovery = page.retainedDiscovery;
            discoveryAsOf = page.asOf;
            discoveryReplay = page.replay;
            lanes.discovery = [...page.candidates];
            next.discovery = page.next;
            return;
          }
          if (lane === 'continue') {
            if (!ports.continuation) throw new FeedRefusedError('dependency_unavailable');
            const page = await ports.continuation.page(
              actor,
              {
                limit: FEED_CONTINUE_WIDTH,
                view: 'FULL',
                ...(realm ? { realmId: realm.realmId } : {}),
                ...(realm && query.kind !== undefined ? { kind: query.kind } : {}),
                ...(position.continue ? { cursor: position.continue } : {}),
              },
              deadline,
              languages,
            );
            const presented = ports.presentation
              ? page.subjects.map((row) => ports.presentation!.present(row))
              : page.subjects;
            continueFingerprint = ports.cursor.fingerprint(presented.map((row) => [row.subjectId, row.lastActivityAt]));
            if (position.resume && position.resume.fingerprint !== continueFingerprint)
              return ports.refuse('stale_cursor');
            const offset = position.resume
              ? presented.findIndex(
                  (row) => ports.cursor.fingerprint([row.subjectId, row.lastActivityAt]) === position.resume!.after,
                ) + 1
              : 0;
            if (position.resume && !offset) return ports.refuse('stale_cursor');
            lanes.continue = presented
              .slice(offset)
              .map((row) => continueCandidate(row, ports.cursor.fingerprint, routeOf));
            next.continue = page.next ?? false;
            next.resume = null;
            return;
          }
          if (!account) return;
          if (!ports.following) throw new FeedRefusedError('dependency_unavailable');
          const page = await ports.following.page({
            actor: account,
            limit: widths.following,
            ...(selectedFollowing === undefined ? {} : { selectedActivityIds: selectedFollowing }),
            languages,
            deadline,
            boundary: position.boundary,
            ...(query.kind === undefined ? {} : { kind: query.kind }),
            ...(position.following ? { cursor: position.following } : {}),
            ...(realm ? { realm } : {}),
          });
          // A delivered event can have additional independently checked reasons. Keep
          // their raw positions so even a duplicate-only page advances the source.
          lanes.following = page.candidates.map((candidate) =>
            candidate.followingEvent && candidate.followingEvent === position.followingEvent
              ? { ...candidate, item: null }
              : candidate,
          );
          next.following = page.next;
        } catch (error) {
          if (!(error instanceof FeedRefusedError) || error.code === 'dependency_unavailable') {
            failLane(lane, error);
            return;
          }
          throw error;
        }
      };

      const loadLanes = async (selected: readonly FeedLane[], selectedFollowing?: readonly string[]) => {
        const outcomes = await Promise.allSettled(selected.map((lane) => loadLane(lane, selectedFollowing)));
        for (const outcome of outcomes) if (outcome.status === 'rejected') throw outcome.reason;
      };
      try {
        // A Discovery position belongs to the last consumed key, so a private
        // lane need not delay the catalogue or predict how many places it needs.
        await loadLanes(FEED_LANES);
        const questionProgress = new Map<FeedLane, Record<string, string>>();
        delete next.ratingQuestionAfter;
        const qualifyQuestionLanes = async (selected: readonly FeedLane[], reopening = false) => {
          if (!question) return;
          const candidates = selected.flatMap((lane) =>
            lanes[lane].map((candidate, candidatePosition) => ({ lane, candidate, candidatePosition })),
          );
          const admissions = await question.qualify(
            candidates.map(({ candidate }) => candidate),
            position.ratingQuestionAfter,
          );
          if (admissions.length !== candidates.length) throw new TypeError('Question admission lost feed positions');
          const refused = new Set<FeedLane>();
          for (const [index, { lane, candidate, candidatePosition }] of candidates.entries()) {
            const result = admissions[index]!;
            if (result === 'refused') refused.add(lane);
            else if (result === 'absent') lanes[lane][candidatePosition] = { ...candidate, item: null };
            else if (result !== 'current') {
              if (candidate.item?.destination.kind !== 'subject') throw new TypeError('Missing question Subject');
              // Reopening may withdraw a selected item, but must never move its witness frontier.
              if (reopening) refused.add(lane);
              else {
                const after = questionProgress.get(lane) ?? {};
                after[candidate.item.destination.id] = result.after;
                questionProgress.set(lane, after);
              }
            }
          }
          for (const lane of refused) failLane(lane, new FeedRefusedError('dependency_unavailable'));
          if (reopening) return;
          for (const [lane, after] of questionProgress) {
            if (refused.has(lane)) continue;
            // Reopen this same source window while its review seeks advance. A
            // previously resolved sibling may itself need a late witness again.
            for (const { item } of lanes[lane]) {
              if (item?.destination.kind !== 'subject') continue;
              const id = item.destination.id;
              const previous = position.ratingQuestionAfter?.[id];
              if (previous) after[id] ??= previous;
            }
            resetLane(lane);
            if (lane === 'discovery' && next.discovery === null && discoveryReplay) next.discovery = discoveryReplay;
          }
        };
        await qualifyQuestionLanes(FEED_LANES);
        const witness = (item: FeedItem) =>
          JSON.stringify({ item, curatorOwner: ports.followingCurators?.witness(item) });
        const sourceWitnesses = new Map(
          FEED_LANES.flatMap((lane) =>
            lanes[lane].flatMap(({ item }) => (item ? [[item.id, witness(item)] as const] : [])),
          ),
        );
        const filtered = rejectFeedKindMismatches(lanes, query.kind);
        lanes.continue = filtered.continue;
        lanes.following = filtered.following;
        lanes.discovery = filtered.discovery;
        // Reopening later replaces the lane with only selected rows. The cursor
        // still refers to this original window, including any rejected tail.
        const followingWindow = lanes.following;
        const merged = mergeFeedLanes({ lanes, turn: position.turn, limit });
        let feedItems = merged.items;
        Object.assign(
          next,
          advanceFeedFrontier({
            position,
            loaded: next,
            lanes,
            offsets: merged.offsets,
            turn: merged.turn,
            continueFingerprint,
          }),
        );

        const rewind = (affected: ReadonlySet<FeedLane>, error: unknown) => {
          for (const lane of affected) failLane(lane, error);
          feedItems = rewindFeedLanes(feedItems, affected);
        };

        const conversation = await ports.finish.beginConversation(feedItems, deadline);
        if (conversation.rewind)
          rewind(conversation.rewind, conversation.error ?? new FeedRefusedError('dependency_unavailable'));

        const context = await ports.finish.contentContext(feedItems, actor, languages, deadline);
        feedItems = context.items;
        if (context.rewind) rewind(context.rewind, context.error ?? new FeedRefusedError('dependency_unavailable'));

        // Content context supplies the original review targets. Viewer preparation captures
        // those operands before reaction and activity enrichment can change the selected rows.
        const viewerRead =
          account && stream === 'home'
            ? ports.finish.preparePersonalActions(feedItems, account, languages, deadline)
            : undefined;

        const discoveryIds = feedItems.filter(({ source }) => source === 'discovery').map(({ id }) => id);
        // The selected keys are fixed here. Enrichment can withdraw a card, but it cannot select
        // a new key. Keep Search's full FINAL behind enrichment and viewer preparation.
        const selectedDiscovery =
          viewerRead && retainedDiscovery && !realm && discoveryIds.length
            ? Promise.allSettled([retainedDiscovery.current(discoveryIds)] as const).then(([result]) => result)
            : undefined;

        const enrichCards = async () => {
          const reactions = await ports.finish.reactions(feedItems, actor, deadline);
          feedItems = reactions.items;
          let reactionsAsOf = reactions.reactionsAsOf;
          if (reactions.rewind) {
            rewind(reactions.rewind, reactions.error ?? new FeedRefusedError('dependency_unavailable'));
            reactionsAsOf = undefined;
          }

          const advice = await ports.finish.reactionAdvice(feedItems, actor, deadline, stream);
          feedItems = advice.items;

          const subject = await ports.finish.subjectReactions(feedItems, actor, deadline);
          feedItems = subject.items;
          if (subject.rewind) rewind(subject.rewind, subject.error ?? new FeedRefusedError('dependency_unavailable'));

          await realm?.finish();
          await realmPopulation?.finish();

          const follows = await ports.finish.followSupport(feedItems, actor, deadline);
          if (follows.items.length < feedItems.length) next.following = position.following;
          feedItems = follows.items;
          if (follows.rewind) rewind(follows.rewind, follows.error ?? new FeedRefusedError('dependency_unavailable'));

          const confirmed = await ports.finish.confirmConversation(feedItems, deadline);
          feedItems = confirmed.items;
          if (confirmed.rewind)
            rewind(confirmed.rewind, confirmed.error ?? new FeedRefusedError('dependency_unavailable'));
          return { advice, reactionsAsOf };
        };

        let discoveryFinished = false;
        const publishDiscovery = async () => {
          if (discoveryFinished || !retainedDiscovery || sources.discovery !== 'ready') return;
          try {
            const current = await selectedDiscovery;
            if (current?.status === 'rejected') throw current.reason;
            await retainedDiscovery.finish();
            discoveryFinished = true;
          } catch (error) {
            rewind(new Set<FeedLane>(['discovery']), error);
          }
        };
        const reopenSelected = async () => {
          const retained = { ...next };
          const selected = [...new Set(feedItems.map((item) => item.source))];
          let discoveryFailure: PromiseRejectedResult | undefined;
          await realm?.finish();
          if (query.realmId !== undefined) realm = await ports.realm.open(actor, query.realmId, deadline);
          const loadCurrentLanes = async (selectedLanes: readonly FeedLane[]) => {
            // The native Following and Continue reads themselves authorize the
            // selected private activity after the viewer read has settled.
            await viewerRead;
            const followingIds = feedItems.filter(({ source }) => source === 'following').map(({ id }) => id);
            await loadLanes(selectedLanes, followingIds);
          };
          if (retainedDiscovery && selected.includes('discovery')) {
            const discovery = retainedDiscovery;
            const discoveryIds = feedItems.filter((item) => item.source === 'discovery').map(({ id }) => id);
            const loadCurrentDiscovery = async () => {
              const current = await selectedDiscovery;
              if (current?.status === 'rejected') throw current.reason;
              const candidates = current?.value ?? (await discovery.current(discoveryIds));
              await viewerRead;
              await discovery.finish();
              discoveryFinished = true;
              return candidates;
            };
            const current = await Promise.allSettled([
              loadCurrentLanes(selected.filter((lane) => lane !== 'discovery')),
              loadCurrentDiscovery(),
            ] as const);
            if (current[0].status === 'rejected') throw current[0].reason;
            if (current[1].status === 'rejected') discoveryFailure = current[1];
            else lanes.discovery = [...current[1].value];
          } else await loadCurrentLanes(selected);
          if (discoveryFailure) lanes.discovery = [];
          await qualifyQuestionLanes(selected, true);
          Object.assign(next, retained);
          if (discoveryFailure) rewind(new Set<FeedLane>(['discovery']), discoveryFailure.reason);
          const current = new Map(
            selected.flatMap((lane) =>
              lanes[lane].flatMap(({ item }) => (item ? [[item.id, witness(item)] as const] : [])),
            ),
          );
          feedItems = feedItems.filter((item) => {
            if (current.get(item.id) === sourceWitnesses.get(item.id)) return true;
            next[item.source] = position[item.source];
            if (item.source === 'continue') next.resume = position.resume;
            return false;
          });
          feedItems = await ports.finish.reopenSelected(feedItems, actor, bindingQuery, languages, deadline);
          await realm?.finish();
          await realmPopulation?.finish();
          await publishDiscovery();
        };

        const recommendations = ports.finish.prepareRecommendations(feedItems, actor, languages, deadline);
        const cards = enrichCards();
        const [enriched, viewer, admission] = await Promise.allSettled([
          cards,
          viewerRead,
          Promise.all([cards, recommendations]).then(async ([{ advice }, publishRecommendations]) => {
            const publishCurators = await ports.followingCurators?.prepare(feedItems, languages, deadline);
            if (viewerRead || (stream === 'home' && advice.hasTargets) || publishCurators) await reopenSelected();
            if (publishCurators) feedItems = publishCurators(feedItems);
            if (publishRecommendations) {
              const result = await publishRecommendations(feedItems);
              feedItems = result.items;
              if (result.rewind) rewind(result.rewind, result.error ?? new FeedRefusedError('dependency_unavailable'));
            }
          }),
          selectedDiscovery,
        ]);
        if (enriched.status === 'rejected') throw enriched.reason;
        if (viewer.status === 'rejected') throw viewer.reason;
        if (admission.status === 'rejected') throw admission.reason;
        const { advice, reactionsAsOf } = enriched.value;
        const viewerPersonalActions = await viewer.value?.(feedItems);
        if (advice.finish) feedItems = await advice.finish(feedItems);
        await question?.finish();
        await publishDiscovery();
        // A producer returning a provisional Subject after publication has violated the page contract.
        if (!feedItems.every(publishedItem)) throw new FeedRefusedError('dependency_unavailable');
        const viewerFollows = account ? await ports.finish.viewerFollows?.(feedItems, account, deadline) : undefined;

        if (questionProgress.size) {
          const active: Record<string, string> = {};
          for (const [lane, after] of questionProgress) {
            if (sources[lane] === 'ready') Object.assign(active, after);
          }
          if (Object.keys(active).length) next.ratingQuestionAfter = active;
        }

        // Equal-time reasons for one event are adjacent in activity ID order.
        // Only an advanced window can change its boundary. A withheld reason
        // cannot suppress the next one unless a sibling was actually returned.
        if (next.following !== position.following) {
          delete next.followingEvent;
          const tail = followingWindow.at(-1)?.followingEvent;
          if (next.following && tail) {
            const returned = new Set(
              feedItems.filter((item) => item.source === 'following').map((item) => item.id),
            );
            if (
              tail === position.followingEvent ||
              followingWindow.some(
                ({ item, followingEvent }) => followingEvent === tail && item && returned.has(item.id),
              )
            )
              next.followingEvent = tail;
          }
        }

        // Only published private objects affect later Discovery pages. A new
        // activity for that object still belongs in Following.
        if (personal && next.discovery !== false) {
          const delivered = feedItems.filter((item) => item.source !== 'discovery').map(canonicalFeedObject);
          if (delivered.length)
            next.recentPrivate = [...(position.recentPrivate ?? []), ...delivered].slice(-FEED_RECENT_PRIVATE_LIMIT);
        }
        return {
          feedItems,
          ...(viewerPersonalActions === undefined ? {} : { viewerPersonalActions }),
          ...(viewerFollows === undefined ? {} : { viewerFollows }),
          sources,
          asOf: personal ? position.boundary : (discoveryAsOf ?? position.boundary),
          ...(reactionsAsOf === undefined ? {} : { reactionsAsOf }),
          ...(!query.cursor &&
            (personal || (sources.discovery === 'ready' && discoveryReplay)) && {
              replay: await ports.cursor.encode(
                actor,
                bindingQuery,
                languages,
                {
                  ...position,
                  ...(sources.discovery === 'ready' && discoveryReplay && { discovery: discoveryReplay }),
                  ...(question && { ratingQuestionRevision: question.revision }),
                },
                now,
              ),
            }),
          next: feedHasReadyFrontier(next, sources)
            ? await ports.cursor.encode(actor, bindingQuery, languages, next, now)
            : null,
        };
      } finally {
        await retainedDiscovery?.close();
      }
    },
  };
}
