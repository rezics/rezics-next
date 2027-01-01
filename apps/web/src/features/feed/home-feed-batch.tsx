import { FeedCard } from '@rezics/ui/feed-card';
import { Button } from '@rezics/ui/shadcn/button';
import { useContext, useLayoutEffect, useMemo, useRef, type MouseEvent } from 'react';
import { FollowSignIn } from '../../library/follow-sign-in';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { VerificationConfig } from '../../report/contract/contribution-actions';
import type { FeedItemPresentation } from './feed-results';
import type { useHomeReactionRecovery } from './home-reaction-currentness-recovery';
import { useHomeReactionCurrentness } from './home-reaction-currentness';
import { homeFeedDestination } from './home-feed-destination';
import type { createHomeFeedWindow, FeedBatch, FeedWindow } from './home-feed-window';
import type { FeedInput, FeedItem, HomeFeedResult } from '../pages/home-feed-read';
import { homeFeedItemPresentation } from './home-feed-item';
import { HomeFeedActions, HomeFeedMenu } from './home-feed-actions';
import { homeFeedReaction, observedHomeVote } from './home-feed-reaction';
import { HomeWorkLibraryProvider } from './home-work-library/view';
import { homeFollowTargetType, HomeOwnerFollows, HomeOwnerFollowsContext } from './home-public-owner/follows';
import type {
  HomeWorkLibraryLease,
  HomeWorkLibraryProjection,
  HomeWorkLibraryScope,
} from './home-work-library/contract';

export type BatchBindings = {
  window: ReturnType<typeof createHomeFeedWindow>;
  snapshot: FeedWindow;
  reader: string | null | undefined;
  credentialEpoch: string | null | undefined;
  catalogueObservation: string | undefined;
  homeWorkLibrary: HomeWorkLibraryProjection | undefined;
  read: (input: FeedInput, signal: AbortSignal) => Promise<HomeFeedResult>;
};
type BatchProps = {
  tuning: (id: string) => import('@rezics/ui/menu').MenuEntry[];
  batch: FeedBatch;
  items: readonly FeedItem[];
  stale: boolean;
  signedIn: boolean;
  signedOut: boolean;
  locale: string;
  verification: VerificationConfig | undefined;
  onRetry: (() => void) | undefined;
  recovery: ReturnType<typeof useHomeReactionRecovery>;
  open: (event: MouseEvent<HTMLLIElement>, item: FeedItem, href: string | undefined, batch: FeedBatch) => void;
  bindings: BatchBindings | undefined;
};

export function HomeBatch(props: BatchProps) {
  if (!props.bindings) return <BatchRows {...props} />;
  return <BoundBatch {...props} bindings={props.bindings} />;
}

// Keep each original response and its bounded Library, Follow and reaction advice together.
function BoundBatch(props: BatchProps & { bindings: BatchBindings }) {
  const { batch, locale, signedIn } = props;
  const { reader, credentialEpoch, window: streamWindow, read, catalogueObservation, homeWorkLibrary } = props.bindings;
  const { result, input: displayed } = batch;
  const snapshot = useMemo<FeedWindow>(
    () => ({ result, input: displayed, busy: props.stale }),
    [result, displayed, props.stale],
  );
  const window = useMemo(
    () => ({
      subscribe: streamWindow.subscribe,
      snapshot: () => {
        const live = streamWindow.snapshot();
        return (live.result === result || live.earlier?.some((item) => item.result === result)) &&
          !!(
            live.busy ||
            live.refreshFailure ||
            live.refreshing?.result === result ||
            live.retryBatches?.some((retry) => retry.result === result)
          ) === snapshot.busy
          ? snapshot
          : live;
      },
    }),
    [streamWindow, result, snapshot],
  );
  const feedLease = useMemo<HomeWorkLibraryLease>(
    () => ({
      isCurrent: () => window.snapshot().result === result,
      snapshot: () => (window.snapshot().result === result ? 1 : 0),
      subscribe: (listener) => window.subscribe(listener),
    }),
    [window, result],
  );
  const privateObservation = JSON.stringify([
    result.page.asOf,
    result.page.feedItems.map((item) => [
      item.id,
      item.source,
      item.key,
      item.destination,
      'id' in item.summary ? item.summary.id : null,
      'creativeWork' in item.summary ? item.summary.creativeWork : null,
    ]),
    catalogueObservation ?? 'unavailable',
  ]);
  const homeWorkLibraryScope: HomeWorkLibraryScope = {
    reader: reader ?? '',
    credentialEpoch: credentialEpoch ?? '',
    source: JSON.stringify(displayed),
    observation: privateObservation,
    locale,
    route: '/',
  };
  // The installed page supplies personal facts for its own rows; the provider maps them under this window's lease.
  const personal = result.page.viewerPersonalActions;
  const feed = <BatchRows {...props} />;
  return (
    <HomeWorkLibraryProvider
      expectedScope={homeWorkLibraryScope}
      signedIn={signedIn}
      enabled
      {...(homeWorkLibrary ? { projection: homeWorkLibrary } : {})}
      {...(personal ? { personal } : {})}
      feedLease={feedLease}
    >
      {signedIn && reader && credentialEpoch ? (
        <HomeOwnerFollows
          snapshot={snapshot}
          reader={reader}
          credentialEpoch={credentialEpoch}
          locale={locale}
          read={read}
          retry={() => props.onRetry?.()}
          window={window}
        >
          {feed}
        </HomeOwnerFollows>
      ) : (
        feed
      )}
    </HomeWorkLibraryProvider>
  );
}

function BatchRows({
  tuning,
  batch,
  items,
  signedIn,
  signedOut,
  stale,
  locale,
  verification,
  recovery,
  bindings,
  onRetry,
  open,
}: BatchProps) {
  const { result, input: displayed } = batch;
  const page = result.page;
  const stream = displayed.stream;

  const renderFollow = useContext(HomeOwnerFollowsContext);
  const menuWindow = useMemo(
    () => ({ page, busy: stale, displayed, stream, locale }),
    [page, stale, displayed, stream, locale],
  );
  const currentMenuWindow = useRef<typeof menuWindow | null>(menuWindow);
  useLayoutEffect(() => {
    currentMenuWindow.current = menuWindow;
    return () => {
      currentMenuWindow.current = null;
    };
  }, [menuWindow]);
  const reactions = useHomeReactionCurrentness(result, displayed, stream, signedIn, stale);

  const rows = items.map((item) => {
    const presentation = homeFeedItemPresentation(item, locale, reactions.origin, {
      now: page.asOf,
      menu: (
        <HomeFeedMenu
          tuning={tuning(item.id)}
          item={item}
          locale={locale}
          signedIn={signedIn}
          verification={verification}
          origin={reactions.origin}
          sourceIsCurrent={() => currentMenuWindow.current === menuWindow && !menuWindow.busy}
        />
      ),
    });
    const port = recovery.recovery.port(item.id, homeFeedDestination(item, locale) ?? `/${locale}/`);
    const card: FeedItemPresentation = {
      ...presentation,
      tabIndex: -1,
      primaryLinkDataSlot: 'home-activity',
      onClick(event: MouseEvent<HTMLLIElement>) {
        if (currentMenuWindow.current === menuWindow) open(event, item, presentation.href, batch);
      },
      // The primary card link already opens its destination. Only give the row a second action when it can do something else.
      actions:
        item.destination.kind === 'realm' || item.destination.kind === 'collection' ? (
          signedIn && presentation.href ? (
            renderFollow?.(item)
          ) : signedOut && !stale && presentation.href && homeFollowTargetType(item) ? (
            <FollowSignIn />
          ) : null
        ) : item.destination.kind === 'account' ? null : (
          <HomeFeedActions
            key={item.id}
            item={item}
            commandRecovery={{
              ...port,
              start(command) {
                port.start(command);
                reactions.retire();
              },
              async uncertain(key, wanted) {
                const current = () =>
                  currentMenuWindow.current === menuWindow &&
                  reactions.sameSession() &&
                  document.visibilityState !== 'hidden' &&
                  window.navigator.onLine !== false;
                if (
                  bindings &&
                  wanted?.expectedReader &&
                  wanted.expectedReader === reactions.origin.reader &&
                  current()
                ) {
                  try {
                    const observed = await bindings.window.refreshBatch(batch, current);
                    if (observed && reactions.sameSession() && observedHomeVote(item, page, observed, wanted)) {
                      recovery.recovery.discard(key);
                      return;
                    }
                  } catch {
                    // A failed observation cannot replace the original command.
                  }
                }
                port.uncertain(key);
              },
            }}
            reactionPending={recovery.pending(item.id)}
            locale={locale}
            signedIn={signedIn}
            origin={reactions.origin}
            onRetry={onRetry}
            busy={stale}
            reactionsAsOf={page.reactionsAsOf}
            hasReactionFreshness={Object.hasOwn(page, 'reactionsAsOf')}
          >
            {presentation.actions}
          </HomeFeedActions>
        ),
    };
    return <FeedCard key={item.id} {...card} headingLevel={3} />;
  });

  // A retired origin cannot retry itself. Only this still-mounted response may request fresh advice.
  if (
    !reactions.retired ||
    stale ||
    !onRetry ||
    (!signedIn && !signedOut) ||
    !items.some((item) =>
      homeFeedReaction(item, {
        signedIn,
        origin: reactions.origin,
        reactionsAsOf: page.reactionsAsOf,
        hasReactionFreshness: Object.hasOwn(page, 'reactionsAsOf'),
      }),
    )
  )
    return rows;
  const options = { locale: locale as Locale };
  rows.unshift(
    <li
      key="reaction-retry"
      data-slot="home-reaction-retry"
      className="flex flex-wrap items-center gap-2 py-2 text-sm text-muted-foreground"
    >
      {m.subject_reactions_unavailable({}, options)}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => {
          if (currentMenuWindow.current === menuWindow && !menuWindow.busy) onRetry();
        }}
      >
        {m.subject_section_retry({}, options)}
      </Button>
    </li>,
  );
  return rows;
}
