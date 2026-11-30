import { cn, compactNumber, decimalNumber } from '@rezics/ui/utils';
import { websiteSignInHref } from '../../session/return-target';
import {
  Fragment,
  Suspense,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { lazyRouteComponent } from '@tanstack/react-router';
import { CheckIcon, EllipsisIcon, LibraryBigIcon, MessageCircleIcon, ReplyIcon, Share2Icon } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { ReactionCommandRecovery } from '../../threads/contract/reaction-recovery';
import { feedConversationActivity } from '../../threads/activity';
import { observeReactionSession } from '../../threads/reaction-session';
import { VoteControl, type FeedReaction } from './vote-control';
import type { FeedItem, FeedPage } from '../pages/home-feed-read';
import { homeFeedDestination, homeFeedTitle } from '../pages/home-feed-destination';
import type { VerificationConfig } from '../../report/turnstile';
import {
  homeNativeReactionAdviceInstalled,
  homeFeedReaction,
  homeFeedReactionStatus,
  homeFeedSubjectReactionProjection,
  type HomeFeedReactionStatus,
} from './home-feed-reaction';
import { admittedFeedWorkId } from './home-work-library/contract';
import { HomeWorkLibraryAction } from './home-work-library/view';
import { HomePublicOwnerActions } from './home-public-owner/view';

export type FeedCardLayout = (menu: ReactNode, actions: ReactNode) => ReactNode;
export type FeedActionBarProps = {
  /** Place the general menu in the card header while keeping a single action and recovery owner. */
  renderCard?: FeedCardLayout | undefined;
  locale: string;
  title: string;
  /** A public-owner card keeps its own destinations instead of discussion actions. */
  navigationOnly?: boolean;
  /** Show Share and Library for a reading card whose result has no reaction authority. */
  showReadingActions?: boolean;
  /** A native Board can deny reply even to public visitors. */
  replyUnavailable?: boolean;
  /** Use the public destination for native Share and Copy. */
  publicShareHref?: string | undefined;
  /** Already admitted localized canonical address. Missing addresses remain unavailable. */
  href?: string | undefined;
  signedIn: boolean;
  reaction?: FeedReaction | undefined;
  /** Current exact or lower-bound count for the linked reply destination; missing means unavailable. */
  replyCount?: number | Readonly<{ kind: 'exact' | 'lower-bound'; value: number }> | undefined;
  /** Existing reaction engine presentation; feed cards keep their vote layout unless a caller opts in. */
  reactionPresentation?: 'chips' | 'vote' | 'vote-plain' | 'feed' | undefined;
  reactionStatus?: HomeFeedReactionStatus | undefined;
  plain?: boolean | undefined;
  /** Detail pages retain the existing reply-intent owner. */
  reply?: { onReply(): void; disabled?: boolean; label?: string } | { href: string } | undefined;
  /** An existing Subject/Library control, or navigation to its admitted owner. No private row reads. */
  library?: { href: string } | { control: ReactNode } | undefined;
  /** Existing author/report menu. Its owner retains edit, erasure and report ceremonies. */
  overflow?: ReactNode | ((readEntries: MenuEntry[]) => ReactNode);
  /** Anonymous SSR has not yet observed the browser session; do not offer a stranger menu. */
  overflowPending?: boolean;
  /** Continue and other installed actions remain owned by the caller. */
  children?: ReactNode;
  /** Detail hosts can keep the reaction/menu cluster at top right and actions beside the body. */
  layout?: 'row' | 'detail';
  /** Source owners retire retained actions synchronously when a page visit is replaced. */
  origin?: { key: string; reader?: string | null; isCurrent(): boolean } | undefined;
  /** Refresh the owning page after a source-local projection becomes available. */
  onRetry?: (() => void) | undefined;
  pageBusy?: boolean | undefined;
  /** Feed-local source value, still typed by the mounted page schema at publication time. */
  subjectReactionProjection?: unknown;
  subjectTarget?: boolean | undefined;
};

const feedMenuClass = 'size-8 rounded-full max-sm:size-11 pointer-coarse:size-11 [&_svg]:size-4';
const actionClass = 'h-auto min-h-6 max-w-full whitespace-normal break-words';
const PostActions = lazyRouteComponent(() => import('../../report/content-actions'), 'PostActions');

/** Native feedback commands are not installed. Keep their absence explicit in the shared menu. */
export function feedFeedbackEntries(locale: string, signedIn: boolean, href: string): MenuEntry[] {
  const options = { locale: locale as Locale };
  const signIn = websiteSignInHref(href);
  return [m.feed_action_mute({}, options), m.feed_action_hide({}, options)].map((label) =>
    signedIn
      ? { type: 'item', label: `${label} · ${m.feed_action_unavailable({}, options)}`, disabled: true, onSelect() {} }
      : { type: 'link', label, href: signIn },
  );
}

/** Consume only the generated feed contract. No invented reaction fields and no per-row point reads. */
export function HomeFeedActions({
  item,
  locale,
  signedIn,
  children,
  renderCard,
  verification,
  origin,
  reactionsAsOf,
  hasReactionFreshness = false,
  onRetry,
  busy = false,
  commandRecovery,
  reactionPending = false,
}: {
  item: FeedItem;
  renderCard?: FeedCardLayout;
  commandRecovery?: ReactionCommandRecovery | undefined;
  reactionPending?: boolean;
  locale: string;
  signedIn: boolean;
  children?: ReactNode;
  verification?: VerificationConfig | undefined;
  origin?: FeedActionBarProps['origin'];
  reactionsAsOf?: FeedPage['reactionsAsOf'];
  hasReactionFreshness?: boolean;
  onRetry?: (() => void) | undefined;
  busy?: boolean;
}) {
  const href = homeFeedDestination(item, locale);
  const kind = item.destination.kind;
  if (kind !== 'thread' && kind !== 'post' && kind !== 'subject') {
    const actions =
      kind === 'collection' || kind === 'space' ? (
        <HomePublicOwnerActions item={item} locale={locale} signedIn={signedIn}>
          {children}
        </HomePublicOwnerActions>
      ) : (
        children
      );
    if (!renderCard) return actions;
    return (
      <FeedActionBar
        locale={locale}
        href={href}
        title={homeFeedTitle(item, locale)}
        signedIn={signedIn}
        renderCard={renderCard}
        navigationOnly
        publicShareHref={href}
      >
        {actions}
      </FeedActionBar>
    );
  }
  // Public Discovery rows carry navigation and sign-in advice. Only private reaction slots require a reader lease.
  const actionOrigin = !signedIn && item.source === 'discovery' ? undefined : origin;
  const workId = admittedFeedWorkId(item);
  const destination = item.destination;
  const reaction = homeFeedReaction(item, {
    signedIn,
    ...(actionOrigin === undefined ? {} : { origin: { ...actionOrigin, reader: actionOrigin.reader ?? null } }),
    reactionsAsOf,
    hasReactionFreshness,
  });
  const reactionStatus = homeFeedReactionStatus(item, { signedIn, reaction });
  const activity = feedConversationActivity(item.summary);
  const target =
    destination.kind === 'thread' || destination.kind === 'subject'
      ? { kind: destination.kind, id: destination.id }
      : destination.kind === 'post'
        ? { kind: 'post' as const, id: destination.postId }
        : undefined;
  return (
    <FeedActionBar
      renderCard={renderCard}
      publicShareHref={href}
      locale={locale}
      href={href}
      title={homeFeedTitle(item, locale)}
      signedIn={signedIn}
      reaction={
        reaction && {
          ...reaction,
          ...(kind !== 'subject' && homeNativeReactionAdviceInstalled && commandRecovery
            ? {
                commandRecovery,
                personalReady: reaction.personalReady && !reactionPending,
              }
            : {}),
          onMutation: async () => {
            if (kind !== 'subject' && homeNativeReactionAdviceInstalled && commandRecovery) return;
            if (origin?.isCurrent() ?? true) onRetry?.();
          },
        }
      }
      reactionStatus={reactionStatus}
      reactionPresentation="feed"
      replyCount={activity.state === 'current' ? activity.count : undefined}
      subjectReactionProjection={homeFeedSubjectReactionProjection(item)}
      subjectTarget={kind === 'subject'}
      onRetry={onRetry}
      pageBusy={busy}
      origin={actionOrigin}
      overflow={
        signedIn && target && verification && href
          ? (readEntries) => (
              <Suspense
                fallback={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className={feedMenuClass}
                    aria-label={m.report_more({}, { locale: locale as Locale })}
                    aria-busy
                    disabled
                  >
                    <EllipsisIcon aria-hidden />
                  </Button>
                }
              >
                <PostActions
                  target={target}
                  verification={verification}
                  triggerClassName={feedMenuClass}
                  closeOnNavigation
                  canonicalHref={href}
                  extraEntries={[...feedFeedbackEntries(locale, signedIn, href), ...readEntries]}
                />
              </Suspense>
            )
          : undefined
      }
      reply={
        (kind === 'thread' || kind === 'post') && href
          ? { href: `${href}${href.includes('#') ? '' : '#reply'}` }
          : undefined
      }
      library={
        workId && href
          ? {
              control: (
                <HomeWorkLibraryAction
                  rowKey={item.id}
                  subjectId={workId}
                  href={`${href}?slot=collections`}
                  locale={locale}
                  signedIn={signedIn}
                />
              ),
            }
          : undefined
      }
    >
      {children}
    </FeedActionBar>
  );
}

/** One exported card port. It renders supplied state and never hydrates rows or creates a mutation engine. */
export function FeedActionBar(props: FeedActionBarProps) {
  const client = useContext(QueryClientContext);
  const observation = useMemo(() => observeReactionSession(client), [client]);
  const revision = useSyncExternalStore(observation.subscribe, observation.snapshot, observation.serverSnapshot);
  const [provider, setProvider] = useState({ observation, visit: 0 });
  if (provider.observation !== observation) setProvider({ observation, visit: provider.visit + 1 });
  const identity = JSON.stringify([
    props.href,
    props.signedIn,
    props.origin?.key,
    props.reaction?.target,
    JSON.stringify(props.subjectReactionProjection ?? null),
    props.subjectTarget ?? false,
    props.reactionStatus ?? null,
    revision,
    provider.visit,
  ]);
  const desired = useRef(identity);
  desired.current = identity;
  // The public card keeps its controls and focus while a session update retires pending commands.
  const controlKey =
    !props.signedIn && !props.origin && props.publicShareHref
      ? JSON.stringify(['public', props.href, props.publicShareHref, props.locale, provider.visit])
      : identity;
  return (
    <ActionVisit
      key={props.href}
      visitKey={identity}
      controlKey={controlKey}
      {...props}
      isCurrent={() =>
        desired.current === identity && observation.snapshot() === revision && (props.origin?.isCurrent() ?? true)
      }
    />
  );
}

function ActionVisit({
  locale,
  href,
  title,
  signedIn,
  reaction,
  reactionStatus,
  replyCount,
  reactionPresentation,
  plain,
  reply,
  library,
  overflow,
  overflowPending = false,
  children,
  layout = 'row',
  renderCard,
  navigationOnly = false,
  showReadingActions = false,
  replyUnavailable = false,
  publicShareHref,
  origin,
  onRetry,
  pageBusy = false,
  subjectTarget = false,
  visitKey,
  controlKey,
  isCurrent,
}: FeedActionBarProps & { visitKey: string; controlKey: string; isCurrent(): boolean }) {
  const options = { locale: locale as Locale };
  const replyCountOperand =
    typeof replyCount === 'number'
      ? { kind: 'exact' as const, value: replyCount }
      : typeof replyCount === 'object' &&
          replyCount !== null &&
          (replyCount.kind === 'exact' || replyCount.kind === 'lower-bound')
        ? replyCount
        : undefined;
  const safeReplyCount =
    replyCountOperand && Number.isSafeInteger(replyCountOperand.value) && replyCountOperand.value >= 0
      ? replyCountOperand.value
      : undefined;
  const replyCountIsLowerBound = replyCountOperand?.kind === 'lower-bound';
  const replyLabel = m.feed_action_reply({}, options);
  const exactReplyCount =
    safeReplyCount === undefined
      ? undefined
      : `${decimalNumber(locale).format(safeReplyCount)}${replyCountIsLowerBound ? '+' : ''}`;
  const compactReplyCount =
    safeReplyCount === undefined
      ? undefined
      : `${compactNumber(locale).format(safeReplyCount)}${replyCountIsLowerBound ? '+' : ''}`;
  const replyName =
    (reply && 'onReply' in reply ? reply.label : undefined) ??
    (exactReplyCount === undefined ? replyLabel : `${replyLabel} ${exactReplyCount}`);
  const feed = renderCard !== undefined || reactionPresentation === 'feed';
  const ReplyGlyph = feed ? MessageCircleIcon : ReplyIcon;
  const buttonClass = feed
    ? 'h-auto min-h-8 min-w-8 max-w-full gap-1.5 rounded-full bg-muted px-2.5 text-[13px] whitespace-normal break-words hover:bg-accent max-sm:min-h-11 max-sm:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11'
    : actionClass;
  const replyContent = (
    <>
      <ReplyGlyph aria-hidden className={feed ? 'size-4' : undefined} />
      <span className={feed && compactReplyCount !== undefined ? 'sr-only sm:not-sr-only' : undefined}>
        {replyLabel}
      </span>
      {compactReplyCount === undefined ? null : (
        <span aria-hidden className="tabular-nums">
          {compactReplyCount}
        </span>
      )}
    </>
  );
  const [shareState, setShareState] = useState<{
    visit: string;
    feedback: 'copied' | 'manual' | null;
    url: string;
    busy: boolean;
  }>({ visit: visitKey, feedback: null, url: '', busy: false });
  if (shareState.visit !== visitKey) setShareState({ visit: visitKey, feedback: null, url: '', busy: false });
  const { feedback, url: manualUrl, busy } = shareState;
  const mounted = useRef(false);
  const attempt = useRef(0);
  const running = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const shareButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<'share' | 'menu'>('share');
  const fieldId = useId();
  const descriptionId = useId();
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      running.current = false;
      attempt.current++;
    };
  }, [visitKey]);
  useEffect(() => {
    if (feedback !== 'manual') return;
    // Menu dismissal restores its trigger first; then the explicit recovery takes focus.
    const frame = requestAnimationFrame(() => {
      if (mounted.current && isCurrent()) {
        field.current?.focus();
        field.current?.select();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [feedback, manualUrl, visitKey]);
  const current = () => mounted.current && isCurrent();
  const signIn = websiteSignInHref(href ?? `/${locale}`);
  const available = origin?.isCurrent() ?? true;

  const shareLabel = <span className="sr-only sm:not-sr-only">{m.thread_reading_share({}, options)}</span>;
  const shareClass = buttonClass;

  async function share(native: boolean) {
    const destination = publicShareHref ?? href;
    if (!destination || !current() || running.current) return;
    const url = new URL(destination, window.location.origin).href;
    const ticket = ++attempt.current;
    const active = () => current() && attempt.current === ticket;
    returnFocus.current = native ? 'share' : 'menu';
    running.current = true;
    setShareState({ visit: visitKey, feedback: null, url: '', busy: true });
    try {
      if (native && typeof navigator.share === 'function') {
        try {
          await navigator.share({ title, url });
          return;
        } catch (error) {
          // A deliberate dismissal is not a successful share or a clipboard request.
          if (error instanceof Error && error.name === 'AbortError') return;
          if (!active()) return;
        }
      }
      await navigator.clipboard.writeText(url);
      if (active()) setShareState({ visit: visitKey, feedback: 'copied', url: '', busy: false });
    } catch {
      if (active()) setShareState({ visit: visitKey, feedback: 'manual', url, busy: false });
    } finally {
      if (attempt.current === ticket) running.current = false;
      if (active()) setShareState((state) => (state.busy ? { ...state, busy: false } : state));
    }
  }

  const unavailable = m.feed_action_unavailable({}, options);
  const gatedEntry = (label: string): MenuEntry =>
    signedIn
      ? { type: 'item', label: `${label} · ${unavailable}`, disabled: true, onSelect() {} }
      : { type: 'link', label, href: signIn };
  const readEntries: MenuEntry[] = [];
  if (reactionStatus) {
    const canRetry = reactionStatus === 'unavailable' && onRetry;
    const label =
      reactionStatus === 'denied'
        ? m.reaction_forbidden({}, options)
        : `${m.reaction_reactions({}, options)} · ${unavailable}`;
    readEntries.push({
      type: 'item',
      label: canRetry ? `${label} · ${m.subject_section_retry({}, options)}` : label,
      disabled: !canRetry || pageBusy,
      onSelect: () => {
        if (canRetry && !pageBusy && current()) onRetry();
      },
    });
  }
  const activeOverflow = signedIn ? (typeof overflow === 'function' ? overflow(readEntries) : overflow) : undefined;
  const entries: MenuEntry[] = [
    ...readEntries,
    ...(navigationOnly
      ? []
      : [
          gatedEntry(m.report_action({}, options)),
          ...feedFeedbackEntries(locale, signedIn, href ?? `/${locale}/`),
          { type: 'separator' as const },
        ]),
    signedIn || publicShareHref
      ? {
          type: 'item',
          label: m.report_copy({}, options),
          disabled: !href || !available || busy,
          onSelect: () => {
            void share(false);
          },
        }
      : { type: 'link', label: m.report_copy({}, options), href: signIn },
  ];
  const actions = (
    <div
      className={feed ? 'contents' : 'flex min-w-0 max-w-full flex-wrap items-center gap-1'}
      data-slot="feed-secondary-actions"
    >
      {feed && subjectTarget && !reply ? null : !signedIn && !replyUnavailable ? (
        <a
          href={signIn}
          aria-label={replyName}
          data-slot="feed-reply-action"
          className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), buttonClass)}
        >
          {replyContent}
        </a>
      ) : reply && 'onReply' in reply ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={buttonClass}
          aria-label={replyName}
          data-slot="feed-reply-action"
          disabled={reply.disabled || !available}
          onClick={() => {
            if (current()) reply.onReply();
          }}
        >
          {replyContent}
        </Button>
      ) : reply && 'href' in reply ? (
        <a
          href={reply.href}
          aria-label={replyName}
          data-slot="feed-reply-action"
          className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), buttonClass)}
        >
          {replyContent}
        </a>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          className={buttonClass}
          aria-label={replyName}
          data-slot="feed-reply-action"
          disabled
          title={unavailable}
        >
          {replyContent}
        </Button>
      )}
      {!signedIn && !publicShareHref ? (
        <a href={signIn} className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), shareClass)}>
          <Share2Icon aria-hidden className={feed ? 'size-4' : undefined} />
          {shareLabel}
        </a>
      ) : (
        <Button
          ref={shareButton}
          type="button"
          variant="ghost"
          size="sm"
          className={shareClass}
          disabled={!href || !available || busy}
          aria-busy={busy}
          onClick={() => {
            void share(true);
          }}
        >
          {feedback === 'copied' ? (
            <CheckIcon aria-hidden className="text-primary" />
          ) : (
            <Share2Icon aria-hidden className={feed ? 'size-4' : undefined} />
          )}
          {shareLabel}
        </Button>
      )}
      {library ? (
        'control' in library ? (
          library.control
        ) : (
          <a
            href={signedIn ? library.href : websiteSignInHref(library.href)}
            className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), buttonClass)}
          >
            <LibraryBigIcon aria-hidden />
            {m.feed_action_library({}, options)}
          </a>
        )
      ) : null}
      {children}
    </div>
  );
  const menu = overflowPending
    ? null
    : (activeOverflow ?? (
        <Menu
          title={m.report_more({}, options)}
          entries={entries}
          closeOnNavigation={feed}
          trigger={
            <Button
              ref={menuButton}
              variant="ghost"
              size={feed ? 'icon-lg' : 'icon-sm'}
              className={feed ? feedMenuClass : undefined}
              aria-label={m.report_more({}, options)}
            >
              <EllipsisIcon aria-hidden />
            </Button>
          }
        />
      ));
  const footer = (
    <div
      key={controlKey}
      data-slot="feed-action-bar"
      className={cn(
        'relative z-10 flex min-w-0 max-w-full flex-wrap items-center gap-1',
        feed && 'gap-1.5',
        layout === 'detail' && 'justify-end',
      )}
    >
      {!navigationOnly && (
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1" data-slot="feed-reaction-cluster">
          <VoteControl
            reaction={reaction}
            signedIn={signedIn}
            href={href}
            locale={locale}
            plain={plain}
            presentation={reactionPresentation}
          />
          {!renderCard && layout === 'detail' ? menu : null}
        </div>
      )}
      {!navigationOnly || showReadingActions ? actions : children}
      {!renderCard && layout === 'row' ? menu : null}
      {feedback ? (
        <div className="basis-full min-w-0 space-y-2 text-sm">
          <p id={descriptionId} role="status">
            {feedback === 'copied'
              ? m.report_copy_success({}, options)
              : m.report_copy_recovery_description({}, options)}
          </p>
          {feedback === 'manual' ? (
            <>
              <label htmlFor={fieldId}>{m.report_copy_recovery_link_label({}, options)}</label>
              <Input
                id={fieldId}
                ref={field}
                readOnly
                dir="ltr"
                value={manualUrl}
                aria-describedby={descriptionId}
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button
                type="button"
                variant="outline"
                className="h-auto min-h-7 max-w-full whitespace-normal break-words"
                onClick={() => {
                  setShareState({ visit: visitKey, feedback: null, url: '', busy: false });
                  (returnFocus.current === 'share' ? shareButton : menuButton).current?.focus();
                }}
              >
                {m.report_copy_recovery_close({}, options)}
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
  const hasFooter = !navigationOnly || showReadingActions || children || feedback;
  return renderCard
    ? renderCard(menu && <Fragment key={`menu:${controlKey}`}>{menu}</Fragment>, hasFooter ? footer : undefined)
    : footer;
}
