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
  type ReactNode,
} from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { CheckIcon, EllipsisIcon, LibraryBigIcon, MessageCircleIcon, Share2Icon } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { Input } from '@rezics/ui/shadcn/input';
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
  reply?: { onReply(): void; disabled?: boolean; label?: string } | { href: string; public?: boolean } | undefined;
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

const actionClass = 'h-auto min-h-6 max-w-full whitespace-normal break-words';

const pillClass =
  'relative rounded-full bg-muted text-xs font-semibold text-foreground hover:bg-accent pointer-coarse:after:absolute pointer-coarse:after:-inset-y-1.5 pointer-coarse:after:inset-x-0 [&_svg]:size-4';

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
  const replyLabel = publicReply ? m.thread_posts_heading({}, options) : m.feed_action_reply({}, options);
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
    (exactReplyDetail === undefined ? visibleReplyName : `${visibleReplyName} (${exactReplyDetail})`);
  const replyContent = (
    <>
      <MessageCircleIcon aria-hidden />
      {compactReplyCount === undefined ? null : (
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
      attempt.current++;
    };
  }, []);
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
  }, [feedback, manualUrl]);
  const current = () => mounted.current && isCurrent();
  const signIn = websiteSignInHref(href ?? `/${locale}`);
  const shareHref = shareUnavailable ? undefined : (publicShareHref ?? href);
  const activeOverflow = layout === 'detail' || signedIn || allowGuestOverflow ? overflow : undefined;
  const shareLabel = m.thread_reading_share({}, options);
  const guardDestination = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!current()) event.preventDefault();
  };
  const linkPill = cn(buttonVariants({ variant: 'ghost', size: 'sm' }), pillClass);

  async function share(native: boolean) {
    if (!shareHref || !current() || running.current) return;
    const url = new URL(shareHref, window.location.origin).href;
    const ticket = ++attempt.current;
    const active = () => current() && attempt.current === ticket;
    returnFocus.current = native ? 'share' : 'menu';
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
  const gatedEntry = (label: string): MenuEntry =>
    signedIn
      ? { type: 'item', label: `${label} · ${unavailable}`, disabled: true, onSelect() {} }
      : { type: 'link', label, href: signIn };
  const entries: MenuEntry[] = [
    gatedEntry(m.report_action({}, options)),
    ...feedFeedbackEntries(locale, signedIn, href ?? `/${locale}/`),
    ...(shareHref
      ? [
          { type: 'separator' as const },
          signedIn
            ? {
                type: 'item' as const,
                label: m.report_copy({}, options),
                disabled: busy,
                onSelect: () => {
                  void share(false);
                },
              }
            : { type: 'link' as const, label: m.report_copy({}, options), href: signIn },
        ]
      : []),
  ];
  const actions = (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3" data-slot="feed-secondary-actions">
      {!signedIn && reply && !replyUnavailable && !publicReply ? (
        <a
          href={reply && 'href' in reply ? websiteSignInHref(reply.href) : signIn}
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
          className={pillClass}
          aria-label={replyName}
          data-slot="feed-reply-action"
          disabled={reply.disabled}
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
          data-slot={publicReply ? 'community-activity' : 'feed-reply-action'}
          className={linkPill}
          onClick={guardDestination}
          onAuxClick={guardDestination}
          onContextMenu={guardDestination}
        >
          {replyContent}
        </a>
      ) : subjectTarget || engagement ? null : (
        <Button
          variant="ghost"
          size="sm"
          className={pillClass}
          aria-label={replyName}
          data-slot="feed-reply-action"
          disabled
          title={unavailable}
        >
          {replyContent}
        </Button>
      )}
      {!shareHref ? null : !signedIn && !publicShareHref ? (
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
          className={pillClass}
          disabled={busy}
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
            <LibraryBigIcon aria-hidden />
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
      className="relative z-10 flex w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-2 pointer-coarse:gap-y-3"
    >
      {subjectTarget ? null : (
        <div className="flex min-w-0 max-w-full flex-wrap items-center" data-slot="feed-reaction-cluster">
          <VoteControl
            reaction={reaction}
            signedIn={signedIn}
            href={href}
            locale={locale}
            signInAllowed={unavailableReaction === 'sign-in'}
          />
        </div>
      )}
      {actions}
      {viewerReactionUnavailable ? (
        <p role="status" className="basis-full text-sm text-muted-foreground">
          {m.subject_community_viewer_reaction_unavailable({}, options)}
        </p>
      ) : null}
      {(moderation || activeOverflow || (layout !== 'engagement' && !overflowPending)) && (
        <div
          className="ms-auto flex min-w-0 max-w-full flex-wrap items-start justify-end gap-2"
          data-slot="feed-action-menu"
        >
          {overflowPending
            ? null
            : (activeOverflow ??
              (layout === 'engagement' ? null : (
                <Menu
                  title={m.report_more({}, options)}
                  entries={entries}
                  trigger={
                    <Button ref={menuButton} variant="ghost" size="icon-sm" aria-label={m.report_more({}, options)}>
                      <EllipsisIcon aria-hidden />
                    </Button>
                  }
                />
              )))}
          {moderation}
        </div>
      )}
      {reactionStatus ? (
        <div data-slot="feed-reaction-admission" className="basis-full min-w-0 text-sm text-muted-foreground">
          <p>{reactionStatus === 'denied' ? m.reaction_forbidden({}, options) : m.reaction_unavailable({}, options)}</p>
          {reactionStatus === 'unavailable' && onRetry && (!subjectTarget || reaction) ? (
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
                  setFeedback(null);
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
}
