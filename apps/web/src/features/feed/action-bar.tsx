import { ActionBar } from '@rezics/ui/toolbar';
import { AccountActionDialog } from '../../session/account-action-dialog';
import { pillClass } from './pill-class';
import { websiteSignInHref } from '../../session/return-target';
import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type RefObject,
  type ReactNode,
} from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { CheckIcon, LibraryIcon, LinkIcon, MessageCircleIcon, Share2Icon } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import type { MenuEntry } from '@rezics/ui/menu';
import { ContentActionMenu } from '@rezics/ui/content-actions';
import { ShareLinkField } from '../../media/share-link-field';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { ConversationReplyCount } from '../../threads/activity';
import { observeReactionSession } from '../../threads/reaction-session';
import { VoteControl, type FeedReaction } from './vote-control';
import type { HomeFeedReactionStatus } from './home-feed-reaction';

export type FeedActionBarProps = {
  locale: string;
  title: string;
  /** Already admitted localized canonical address. Missing addresses remain unavailable. */
  href?: string | undefined;
  signedIn: boolean;
  reaction?: FeedReaction | undefined;
  /** Current exact or lower-bound count for the linked reply destination; missing means unavailable. */
  replyCount?: number | Readonly<ConversationReplyCount> | undefined;
  reactionStatus?: HomeFeedReactionStatus | undefined;
  /** The caller could not establish aggregate coverage. Native advice may still admit sign-in. */
  unavailableReaction?: 'read-only' | 'sign-in' | undefined;
  /** A matching reader is present, but their selection is unknown. */
  viewerReactionUnavailable?: boolean;
  /** Public links read the conversation; detail callbacks open the installed composer. */
  reply?:
    | {
        onReply(): void;
        disabled?: boolean;
        label?: string;
        guestReply?: { returnTo: string; target: string } | undefined;
      }
    | { href: string; public?: boolean; id?: string }
    | { href: string | undefined; public: true; activity: ReactNode; id?: never }
    | undefined;
  /** The source has withheld reply, including a guest sign-in invitation. */
  replyUnavailable?: boolean;
  /** Canonical link explicitly admitted for public sharing by the source. */
  publicShareHref?: string;
  /** The source withholds a shareable destination. */
  shareUnavailable?: boolean;
  /** An existing Subject/Library control, or navigation to its admitted owner. No private row reads. */
  library?: { href: string } | { control: ReactNode } | undefined;
  /** Existing author/report menu. Its owner retains edit, erasure and report ceremonies. */
  overflow?: ReactNode;
  /** Replies place Share alongside Copy link in their own More menu. */
  shareMenu?:
    | {
        triggerRef: RefObject<HTMLButtonElement | null>;
        render(entry: MenuEntry | undefined): ReactNode;
      }
    | undefined;
  /** Permission-scoped controls supplied by the owning page. */
  moderation?: ReactNode;
  /** The row's owner supplies a public-safe overflow for signed-out viewers. */
  allowGuestOverflow?: boolean;
  /** Anonymous SSR has not yet observed the browser session; do not offer a stranger menu. */
  overflowPending?: boolean;
  /** Continue and other installed actions remain owned by the caller. */
  children?: ReactNode;
  /** Detail and engagement hosts retain their existing overflow ownership. */
  layout?: 'row' | 'detail' | 'engagement';
  /** Source owners retire retained actions synchronously when a page visit is replaced. */
  origin?: { key: string; reader?: string | null; isCurrent(): boolean } | undefined;
  /** Refresh the owning page after a source-local projection becomes available. */
  onRetry?: (() => void) | undefined;
  pageBusy?: boolean | undefined;
  subjectTarget?: boolean | undefined;
};

const actionClass = 'ui-control-sm';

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
    props.publicShareHref,
    props.shareUnavailable,
    props.subjectTarget ?? false,
    props.reactionStatus ?? null,
    revision,
    provider.visit,
  ]);
  const desired = useRef(identity);
  desired.current = identity;
  return (
    <ActionVisit
      key={identity}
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
  unavailableReaction,
  viewerReactionUnavailable = false,
  replyCount,
  reply,
  replyUnavailable = false,
  publicShareHref,
  shareUnavailable = false,
  library,
  overflow,
  shareMenu,
  moderation,
  allowGuestOverflow = false,
  overflowPending = false,
  children,
  layout = 'row',
  onRetry,
  pageBusy = false,
  subjectTarget = false,
  isCurrent,
}: FeedActionBarProps & { isCurrent(): boolean }) {
  const options = { locale: locale as Locale };
  const engagement = layout === 'engagement';
  const publicReply = reply && 'href' in reply && reply.public;
  const discussion = reply && 'activity' in reply;
  const comment = layout === 'detail' && !!reply && !publicReply;
  const actionStyle = comment
    ? 'ui-control-sm px-2 text-xs font-semibold text-muted-foreground hover:text-foreground [&_svg]:size-4'
    : pillClass;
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
  const replyLabel = subjectTarget
    ? m.board_threads_heading({}, options)
    : publicReply
      ? m.thread_posts_heading({}, options)
      : m.feed_action_reply({}, options);
  const exactReplyCount =
    safeReplyCount === undefined
      ? undefined
      : `${new Intl.NumberFormat(locale).format(safeReplyCount)}${replyCountIsLowerBound ? '+' : ''}`;
  const compactReplyCount =
    safeReplyCount === undefined
      ? undefined
      : `${new Intl.NumberFormat(locale, { notation: 'compact' }).format(safeReplyCount)}${replyCountIsLowerBound ? '+' : ''}`;
  const visibleReplyName =
    compactReplyCount === undefined
      ? replyLabel
      : publicReply
        ? m.board_thread_replies({ count: compactReplyCount }, options)
        : `${replyLabel} ${compactReplyCount}`;
  const exactReplyDetail =
    publicReply && replyCountIsLowerBound && exactReplyCount !== undefined
      ? m.board_thread_replies_lower_bound({ count: exactReplyCount.slice(0, -1) }, options)
      : compactReplyCount === exactReplyCount
        ? undefined
        : exactReplyCount;
  const replyName =
    (reply && 'onReply' in reply ? reply.label : undefined) ??
    (discussion && exactReplyCount !== undefined
      ? exactReplyDetail && replyCountIsLowerBound
        ? exactReplyDetail
        : m.board_thread_replies({ count: exactReplyCount }, options)
      : exactReplyDetail === undefined
        ? visibleReplyName
        : `${visibleReplyName} (${exactReplyDetail})`);
  const replyContent = (
    <>
      <MessageCircleIcon aria-hidden />
      {comment ? (
        <span className={shareMenu ? '@max-[13rem]/feed-actions:sr-only' : '@max-[19rem]/feed-actions:sr-only'}>
          {m.feed_action_reply({}, options)}
        </span>
      ) : compactReplyCount === undefined ? null : (
        <span aria-hidden className="tabular-nums">
          {compactReplyCount}
        </span>
      )}
    </>
  );
  const [feedback, setFeedback] = useState<'copied' | 'manual' | null>(null);
  const [manualUrl, setManualUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  const attempt = useRef(0);
  const running = useRef(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const shareButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<'share' | 'menu'>('share');
  function copyOrigin() {
    return (returnFocus.current === 'share' ? shareButton : (shareMenu?.triggerRef ?? menuButton)).current;
  }
  function closeRecovery() {
    setFeedback(null);
    copyOrigin()?.focus();
  }
  const fieldId = useId();
  const descriptionId = useId();
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      attempt.current++;
    };
  }, []);
  useEffect(() => {
    if (feedback !== 'manual') return;
    // Menu dismissal restores its trigger first; then the explicit recovery takes focus.
    const frame = requestAnimationFrame(() => {
      if (mounted.current && isCurrent() && document.activeElement === copyOrigin()) {
        field.current?.focus();
        field.current?.select();
        if (shareMenu) field.current?.scrollIntoView?.({ block: 'nearest' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [feedback, manualUrl]);
  const current = () => mounted.current && isCurrent();
  const signIn = websiteSignInHref(href ?? `/${locale}`);
  const shareHref = shareUnavailable ? undefined : (publicShareHref ?? href);
  const activeOverflow = shareMenu
    ? shareMenu.render(
        shareHref
          ? signedIn || publicShareHref
            ? {
                type: 'item',
                icon: <Share2Icon />,
                label: m.thread_reading_share({}, options),
                disabled: busy,
                onSelect: () => void share(true),
              }
            : { type: 'link', icon: <Share2Icon />, label: m.thread_reading_share({}, options), href: signIn }
          : undefined,
      )
    : layout === 'detail' || signedIn || allowGuestOverflow
      ? overflow
      : undefined;
  const shareLabel =
    layout === 'detail' ? (
      <span className="@max-[28rem]/feed-actions:sr-only">{m.thread_reading_share({}, options)}</span>
    ) : (
      m.thread_reading_share({}, options)
    );
  const guardDestination = (event: MouseEvent<HTMLElement>) => {
    if (!current()) event.preventDefault();
  };
  const linkPill = cn(buttonVariants({ variant: 'ghost', size: 'sm' }), actionStyle);

  async function share(native: boolean) {
    if (!shareHref || !current() || running.current) return;
    const url = new URL(shareHref, window.location.origin).href;
    const ticket = ++attempt.current;
    const active = () => current() && attempt.current === ticket;
    returnFocus.current = native && !shareMenu ? 'share' : 'menu';
    running.current = true;
    setBusy(true);
    setFeedback(null);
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
      if (active()) setFeedback('copied');
    } catch {
      if (active()) {
        setManualUrl(url);
        setFeedback('manual');
      }
    } finally {
      running.current = false;
      if (active()) setBusy(false);
    }
  }

  const unavailable = m.feed_action_unavailable({}, options);
  const entries: MenuEntry[] = [
    ...(shareHref
      ? [
          signedIn || publicShareHref
            ? {
                type: 'item' as const,
                label: m.report_copy({}, options),
                icon: <LinkIcon />,
                disabled: busy,
                onSelect: () => {
                  void share(false);
                },
              }
            : { type: 'link' as const, label: m.report_copy({}, options), href: signIn, icon: <LinkIcon /> },
        ]
      : []),
  ];
  const replyLink =
    reply && 'href' in reply && reply.href ? (
      <a
        href={reply.href}
        id={reply.id}
        aria-label={replyName}
        data-slot={publicReply ? 'community-activity' : 'feed-reply-action'}
        aria-description={discussion ? m.rw_discussion_first_reply({}, options) : undefined}
        title={discussion ? m.rw_discussion_first_reply({}, options) : undefined}
        className={linkPill}
        onClick={guardDestination}
        onAuxClick={guardDestination}
        onContextMenu={guardDestination}
      >
        {replyContent}
      </a>
    ) : null;
  const actions = (
    <div
      className={layout === 'row' ? 'flex min-w-0 max-w-full flex-wrap items-center gap-3' : 'contents'}
      data-slot="feed-secondary-actions"
    >
      {discussion ? (
        <div role="status" aria-atomic="true" className="contents">
          {replyLink ?? (
            <Button
              variant="ghost"
              size="sm"
              className={actionStyle}
              data-slot="community-activity"
              aria-label={replyName}
              disabled
            >
              {replyContent}
            </Button>
          )}
          {reply.activity}
        </div>
      ) : !signedIn && reply && 'onReply' in reply && reply.guestReply && !replyUnavailable ? (
        <AccountActionDialog
          action={{ label: replyName, target: reply.guestReply.target }}
          returnTo={reply.guestReply.returnTo}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={actionStyle}
              aria-label={replyName}
              data-slot="feed-reply-action"
              onClickCapture={guardDestination}
            >
              {replyContent}
            </Button>
          }
        />
      ) : !signedIn && reply && !replyUnavailable && !publicReply ? (
        <a
          href={reply && 'href' in reply && reply.href ? websiteSignInHref(reply.href) : signIn}
          aria-label={replyName}
          data-slot="feed-reply-action"
          className={linkPill}
          onClick={guardDestination}
          onAuxClick={guardDestination}
          onContextMenu={guardDestination}
        >
          {replyContent}
        </a>
      ) : reply && 'onReply' in reply ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={actionStyle}
          aria-label={replyName}
          data-slot="feed-reply-action"
          disabled={replyUnavailable || reply.disabled}
          onClick={() => {
            if (current()) reply.onReply();
          }}
        >
          {replyContent}
        </Button>
      ) : replyLink ? (
        replyLink
      ) : subjectTarget || engagement || layout === 'detail' ? null : (
        <Button
          variant="ghost"
          size="sm"
          className={actionStyle}
          aria-label={replyName}
          data-slot="feed-reply-action"
          disabled
          title={unavailable}
        >
          {replyContent}
        </Button>
      )}
      {engagement || shareMenu || !shareHref ? null : !signedIn && !publicShareHref ? (
        <a
          href={signIn}
          className={linkPill}
          data-slot="feed-share-button"
          onClick={guardDestination}
          onAuxClick={guardDestination}
          onContextMenu={guardDestination}
        >
          <Share2Icon aria-hidden />
          {shareLabel}
        </a>
      ) : (
        <Button
          ref={shareButton}
          data-slot="feed-share-button"
          type="button"
          variant="ghost"
          size="sm"
          className={actionStyle}
          aria-disabled={busy}
          aria-busy={busy}
          onClick={() => {
            void share(true);
          }}
        >
          {feedback === 'copied' ? <CheckIcon aria-hidden className="text-primary" /> : <Share2Icon aria-hidden />}
          {shareLabel}
        </Button>
      )}
      {library ? (
        'control' in library ? (
          library.control
        ) : (
          <a
            href={signedIn ? library.href : signIn}
            className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), actionClass)}
          >
            <LibraryIcon aria-hidden />
            {m.feed_action_library({}, options)}
          </a>
        )
      ) : null}
      {children}
    </div>
  );
  return (
    <div
      data-slot="feed-action-bar"
      className={cn('relative z-10 w-full min-w-0', layout === 'detail' && '@container/feed-actions')}
    >
      <ActionBar
        label={m.library_entry_actions({ title }, options)}
        className={layout === 'detail' ? 'gap-x-1 gap-y-0.5' : 'gap-x-3 gap-y-2'}
      >
        {reaction || unavailableReaction ? (
          <div className="flex min-w-0 max-w-full flex-wrap items-center" data-slot="feed-reaction-cluster">
            <VoteControl
              reaction={reaction}
              signedIn={signedIn}
              href={href}
              locale={locale}
              signInAllowed={unavailableReaction === 'sign-in'}
            />
          </div>
        ) : null}
        {actions}
        {viewerReactionUnavailable ? (
          <p role="status" className="basis-full text-sm text-muted-foreground">
            {m.subject_community_viewer_reaction_unavailable({}, options)}
          </p>
        ) : null}
        {(moderation || activeOverflow || (layout !== 'engagement' && !overflowPending && entries.length > 0)) && (
          <div
            className={cn('flex min-w-0 max-w-full flex-wrap items-start justify-end gap-2', !comment && 'ms-auto')}
            data-slot="feed-action-menu"
          >
            {overflowPending
              ? null
              : (activeOverflow ??
                (layout === 'engagement' || !entries.length ? null : (
                  <ContentActionMenu
                    title={m.report_more({}, options)}
                    contentTitle={title}
                    entries={entries}
                    triggerRef={menuButton}
                  />
                )))}
            {moderation}
          </div>
        )}
        {reactionStatus ? (
          <div data-slot="feed-reaction-admission" className="basis-full min-w-0 text-sm text-muted-foreground">
            <p>
              {reactionStatus === 'denied'
                ? m.reaction_forbidden({}, options)
                : m.feed_action_votes_unavailable({}, options)}
            </p>
            {reactionStatus === 'unavailable' && onRetry ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={actionClass}
                disabled={pageBusy}
                onClick={() => {
                  if (!pageBusy && isCurrent()) onRetry();
                }}
              >
                {m.subject_section_retry({}, options)}
              </Button>
            ) : null}
          </div>
        ) : null}
        {feedback ? (
          <div className={cn('basis-full min-w-0 space-y-2 text-sm', comment && 'pe-3')}>
            <p id={descriptionId} role="status">
              {feedback === 'copied'
                ? m.report_copy_success({}, options)
                : m.report_copy_recovery_description({}, options)}
            </p>
            {feedback === 'manual' ? (
              <>
                <label htmlFor={fieldId}>{m.report_copy_recovery_link_label({}, options)}</label>
                <ShareLinkField
                  id={fieldId}
                  ref={field}
                  value={manualUrl}
                  aria-describedby={descriptionId}
                  onDismiss={closeRecovery}
                />
                <Button type="button" variant="outline" className="ui-control" onClick={closeRecovery}>
                  {m.report_copy_recovery_close({}, options)}
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
      </ActionBar>
    </div>
  );
}
