import { useMemo } from 'react';
import { ContentItem, type ContentItemProps } from '@rezics/ui/content-item';
import type { VerificationConfig } from '../../report/turnstile';
import { HomeFeedActions } from '../feed/action-bar';
import { homeFeedItemPresentation } from '../feed/home-feed-item';
import { useHomeReactionCurrentness } from '../feed/home-reaction-currentness';
import type { useHomeReactionRecovery } from '../feed/home-reaction-currentness-recovery';
import { HomeOwnerFollows } from '../feed/home-public-owner/follows';
import type { HomeWorkLibraryLease, HomeWorkLibraryProjection } from '../feed/home-work-library/contract';
import { HomeWorkLibraryProvider } from '../feed/home-work-library/view';
import { homeFeedDestination } from './home-feed-destination';
import type { createHomeFeedWindow, FeedItem, FeedPage, FeedWindow, HomeFeedPageVisit } from './home-feed-read';

type Recovery = ReturnType<typeof useHomeReactionRecovery>;
type Reactions = ReturnType<typeof useHomeReactionCurrentness>;

export function HomeFeedCard({
  item,
  presentation,
  reactions,
  recovery,
  locale,
  signedIn,
  verification,
  page,
  busy,
  onRetry,
}: {
  item: FeedItem;
  presentation: ContentItemProps;
  reactions: Reactions;
  recovery: Recovery;
  locale: string;
  signedIn: boolean;
  verification?: VerificationConfig | undefined;
  page?: FeedPage | undefined;
  busy?: boolean | undefined;
  onRetry?: (() => void) | undefined;
}) {
  const command = recovery.recovery.port(item.id, homeFeedDestination(item, locale) ?? `/${locale}/`);
  return (
    <HomeFeedActions
      renderCard={(menu, actions) => <ContentItem {...presentation} menu={menu} actions={actions} />}
      item={item}
      commandRecovery={{
        ...command,
        start(intent) {
          command.start(intent);
          reactions.retire();
        },
      }}
      reactionPending={recovery.recovery.pending(item.id)}
      locale={locale}
      signedIn={signedIn}
      verification={verification}
      origin={reactions.origin}
      onRetry={onRetry}
      busy={busy ?? false}
      reactionsAsOf={page?.reactionsAsOf}
      hasReactionFreshness={page !== undefined && Object.hasOwn(page, 'reactionsAsOf')}
    >
      {presentation.actions}
    </HomeFeedActions>
  );
}

/** Each visible window keeps the exact cursor and observation that admitted its actions. */
export function HomeFeedWindowRows({
  window,
  visit,
  locale,
  signedIn,
  reader,
  credentialEpoch,
  verification,
  recovery,
  read,
  homeWorkLibrary,
  catalogueObservation,
}: {
  window: ReturnType<typeof createHomeFeedWindow>;
  visit: HomeFeedPageVisit;
  locale: string;
  signedIn: boolean;
  reader?: string | null | undefined;
  credentialEpoch?: string | null | undefined;
  verification?: VerificationConfig | undefined;
  recovery: Recovery;
  read: Parameters<typeof createHomeFeedWindow>[1];
  homeWorkLibrary?: HomeWorkLibraryProjection | undefined;
  catalogueObservation?: string | undefined;
}) {
  const { input, result } = visit;
  const { page } = result;
  const source = useMemo(() => {
    const snapshot: FeedWindow = { input, result, busy: false };
    const retired: FeedWindow = { input, result: { state: 'loading', code: 'loading' }, busy: true };
    const isCurrent = () => window.snapshot().pages.includes(visit);
    const lease: HomeWorkLibraryLease = {
      isCurrent,
      snapshot: () => (isCurrent() ? 1 : 0),
      subscribe: window.subscribe,
    };
    return {
      snapshot,
      lease,
      store: { snapshot: () => (isCurrent() ? snapshot : retired), subscribe: window.subscribe },
    };
  }, [window, visit, input, result]);
  const reactions = useHomeReactionCurrentness(result, input, input.stream, signedIn, false, source.lease.isCurrent);
  const retry = () => {
    void window.review(visit);
  };
  const unseen = new Set(visit.itemIds);
  const rows = page.feedItems
    .filter((item) => unseen.delete(item.id))
    .map((item) => (
      <HomeFeedCard
        key={item.id}
        item={item}
        presentation={{
          ...homeFeedItemPresentation(
            item,
            locale,
            reactions.origin,
            input.stream === 'following' ? 'following' : !signedIn ? 'discovery' : undefined,
          ),
          headingLevel: 3,
        }}
        reactions={reactions}
        recovery={recovery}
        locale={locale}
        signedIn={signedIn}
        verification={verification}
        page={page}
        onRetry={retry}
      />
    ));
  const scope = {
    reader: reader ?? '',
    credentialEpoch: credentialEpoch ?? '',
    source: JSON.stringify(input),
    observation: JSON.stringify([
      page.asOf,
      page.feedItems.map((item) => [
        item.id,
        item.source,
        item.key,
        item.destination,
        'id' in item.summary ? item.summary.id : null,
        'creativeWork' in item.summary ? item.summary.creativeWork : null,
      ]),
      catalogueObservation ?? 'unavailable',
    ]),
    locale,
    route: '/',
  };
  return (
    <HomeWorkLibraryProvider
      expectedScope={scope}
      signedIn={signedIn}
      enabled
      {...(homeWorkLibrary ? { projection: homeWorkLibrary } : {})}
      {...(page.viewerPersonalActions ? { personal: page.viewerPersonalActions } : {})}
      feedLease={source.lease}
    >
      {signedIn && reader && credentialEpoch ? (
        <HomeOwnerFollows
          snapshot={source.snapshot}
          reader={reader}
          credentialEpoch={credentialEpoch}
          locale={locale}
          read={read}
          retry={retry}
          window={source.store}
        >
          {rows}
        </HomeOwnerFollows>
      ) : (
        rows
      )}
    </HomeWorkLibraryProvider>
  );
}
