import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useDeliveryWake } from '../presence';
import { ListToolbar } from '@rezics/ui/toolbar';
import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { useRouter, useRouterState } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { choiceGroupClass, choiceItemClass } from '@rezics/ui/choice-controls';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { ListRow, ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { PageButton, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import {
  ArrowDown,
  ArrowRight,
  AtSign,
  Bell,
  Bookmark,
  CircleCheck,
  ListChecks,
  Ellipsis,
  Gavel,
  Info,
  Reply,
  Settings2,
  X,
} from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { EmptyState } from '@rezics/ui/empty-state';
import { ActivityTime } from '@rezics/ui/relative-time';
import {
  inboxPageQuery,
  inboxPageQueryKey,
  inboxViewerQueryKey,
  markInboxViewerNoticeSeen,
  markInboxViewerSeen,
  type InboxPageLoader,
} from './inbox-query';
import { useInboxAmbient } from './adapters/ambient-view.tsx';
import { InboxUnreadSummary } from './unread-badge';
import { inboxCatchUpEntries, renderInboxCatchUp, revealInboxConversation } from './conversation-catch-up';
import { inboxViewerCsrfToken, useInboxViewer, type InboxViewer } from './inbox-viewer';
import { isInboxKindFilter } from './inbox-decode';
import { InboxEntryState, retryInboxSession } from './inbox-entry-state';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { preferenceRetryDeadline, usePreferenceRetry } from '../settings/preference-failure-retry';
import {
  confirmLoadedInboxSeen,
  confirmInboxNoticeSeen,
  inboxPaginationFor,
  nextInboxPage,
  sparseInboxPage,
  previousInboxPage,
  readableInboxPage,
  receiveInboxPage,
  restartInboxPage,
  selectInboxPage,
  transientInboxPageFailure,
} from './inbox-pagination';
import {
  armInboxReturn,
  completeInboxReturn,
  inboxLinkVisit,
  inboxReturnFor,
  plainInboxVisit,
  restoreInboxRow,
  retireInboxReturn,
  subscribeInboxReturn,
  type InboxReturnReceipt,
} from './inbox-return';
import {
  inboxKindLabel,
  inboxTargetContext,
  inboxSeenFailure,
  type InboxKindFilter,
  type InboxNoticeSeenAttempt,
  type InboxPage,
  type InboxPageQuery,
  type InboxSeenAttempt,
  type InboxSelection,
  type NativeInboxFailure,
  type ResolvedInboxPage,
} from './inbox-read';
import { InboxActorLabel, InboxNoticeActorVisual, inboxNoticeActorPresentation } from './inbox-notice-actor';
import { mutedDiscussionsHref } from '../threads/discussion-mute-actions';
import { ConversationMute, mutableConversation } from './conversation-mute';
import type { InboxContentPort } from './ports/content';
import { inboxNoticeSummary, noticeDiscussionTitle, noticeSources } from './notice-summary';
import { NoticeAcknowledgement } from './notice-acknowledgement';
import { readableWatchReply, watchedReplies } from './watched-replies';
import { inboxNoticeDateFormat, repeatedNoticeTimes } from './notice-time';
import { inboxNoticeDetailHref } from './inbox-notice-detail';
import { InboxNoticeReason, inboxNoticeReason } from './notice-reason';
import {
  inboxAcknowledgementRecovery,
  inboxAcknowledgementRetryAllowed,
  inboxObservationRetryAllowed,
  type InboxAcknowledgementRecovery,
  type InboxObservationRecovery,
} from './inbox-acknowledgement-recovery';

type InboxLoadedSeenIntent = Readonly<{
  attempt: Readonly<InboxSeenAttempt>;
  eligibleNoticeIds: readonly string[];
}>;

type InboxPageIntent = Readonly<{
  viewer: InboxViewer;
  selection: InboxSelection;
  kind: InboxKindFilter | undefined;
  cursor: string | undefined;
  readId: number;
}>;

// When a two-notice group becomes a single row, its surviving button is a new element.
// Prefer the next visible notice, then work backwards. Never pick an arrival or a collapsed row.
function unreadNeighbours(row: HTMLElement) {
  const list = row.closest('[data-inbox-rows]');
  if (!list) return [];
  const rows = Array.from(list.querySelectorAll<HTMLElement>('[data-notice-id][data-unread="true"]')).filter(
    (candidate) => !candidate.closest('details:not([open])'),
  );
  const index = rows.indexOf(row);
  if (index < 0) return [];
  return [...rows.slice(index + 1), ...rows.slice(0, index).reverse()].map((candidate) => candidate.dataset.noticeId!);
}

function unreadNoticeFocus(intent: InboxPageIntent, event: MouseEvent<HTMLButtonElement>) {
  const origin = event.currentTarget;
  const keyboard = event.detail === 0;
  if (keyboard ? origin.ownerDocument.activeElement !== origin : intent.selection !== 'unread') return null;
  const row = origin.closest<HTMLElement>('[data-notice-id]');
  if (!row) return null;
  return { intent, origin, keyboard, neighbours: unreadNeighbours(row) };
}

function supplementalKind(item: ResolvedInboxPage['items'][number], title: string) {
  const label = inboxKindLabel(item);
  if (['geo_subscription', 'answer_change', 'status_change', 'discussion_view'].includes(item.kind) || label === title)
    return null;
  if (item.kind === 'moderation_decision' && item.actor?.state === 'system' && item.actions?.open) return null;
  if (!item.watch && !item.reportId) {
    if (item.kind === 'reply' && title === m.inbox_notice_reply_summary()) return null;
    if (item.kind === 'mention' && title === m.inbox_notice_mention_summary()) return null;
  }
  return label;
}

function noticeDestination(
  item: ResolvedInboxPage['items'][number],
  destination: InboxReturnReceipt['source'],
  detailHref?: (id: string) => string,
) {
  if (destination === 'detail') return detailHref?.(item.id);
  if (destination === 'preferences') return inboxNoticeReason(item, !!item.href)?.preference?.href;
  if (destination === 'mutes') return mutableConversation(item) ? mutedDiscussionsHref() : undefined;
  return item.href;
}

function accessRefused(failure: NativeInboxFailure | undefined) {
  return (
    failure?.status === 401 ||
    failure?.status === 403 ||
    failure?.code === 'unauthorized' ||
    failure?.code === 'forbidden'
  );
}

function acknowledgementFailureMessage(failure: NativeInboxFailure | undefined, scope: 'notice' | 'range') {
  if (failure?.code === 'platform_closed') return m.inbox_seen_closed();
  if (accessRefused(failure)) return m.inbox_seen_denied();
  if (failure?.status === 429) return m.inbox_seen_rate_limited();
  return scope === 'notice' ? m.inbox_notice_seen_unknown() : m.inbox_seen_unknown();
}

type OpenNoticeOptions = (noticeId: string, selector: string) => void;

export function InboxRows({
  page,
  content,
  groupConversations = false,
  loading = false,
  onMarkSeen,
  onRetrySeen,
  pendingNoticeId,
  uncertainNoticeId,
  noticeFailure,
  noticeWaiting = false,
  noticeRetryBlocked = false,
  acknowledgementBlocked = false,
  focusableWhilePending = false,
  confirmedNoticeId,
  returnNoticeId,
  optionsRef,
  closeMute,
  listRef,
  triage,
  watch,
  onOpenNotice,
  noticeDetailHref,
  renderConversationMute,
}: {
  page: Pick<ResolvedInboxPage, 'items' | 'next'>;
  content: InboxContentPort;
  groupConversations?: boolean;
  loading?: boolean;
  onMarkSeen?: (noticeId: string, event: MouseEvent<HTMLButtonElement>) => void;
  onRetrySeen?: (event: MouseEvent<HTMLButtonElement>) => void;
  pendingNoticeId?: string | null;
  uncertainNoticeId?: string | null;
  noticeFailure?: NativeInboxFailure | undefined;
  noticeWaiting?: boolean;
  noticeRetryBlocked?: boolean;
  acknowledgementBlocked?: boolean;
  focusableWhilePending?: boolean;
  confirmedNoticeId?: string | null;
  returnNoticeId?: string | null;
  listRef?: Ref<HTMLOListElement>;
  optionsRef?: Ref<OpenNoticeOptions>;
  closeMute?: () => void;
  watch?: { open: (noticeId: string) => void; busy: boolean } | undefined;
  triage?: { noticeId: string; jump: (id: string) => void; busy: boolean } | undefined;
  onOpenNotice?: (noticeId: string, destination?: InboxReturnReceipt['source']) => void;
  noticeDetailHref?: ((noticeId: string) => string) | undefined;
  renderConversationMute?: (item: ResolvedInboxPage['items'][number]) => ReactNode;
}) {
  const listId = useId();
  const [panel, setPanel] = useState<{ noticeId: string; selector?: string }>();
  const popup = useRef<HTMLDivElement>(null);
  useImperativeHandle(
    optionsRef,
    (): OpenNoticeOptions => (noticeId, selector) => setPanel({ noticeId, selector }),
    [],
  );
  const locale = getLocale();
  const exactDate = inboxNoticeDateFormat(locale);
  const sources = noticeSources(page.items, content.realmReference);
  const labels = new Map(
    page.items.map((item) => {
      const hasComposedDisclosure = !!item.actor && !!item.target && !!item.actions;
      const hiddenLegacyItem = item.unavailable && !hasComposedDisclosure;
      const actor = inboxNoticeActorPresentation(
        {
          ...(item.actor ? { actor: item.actor } : {}),
          actorId: item.actorId,
          ...(item.actorName !== undefined ? { actorName: item.actorName } : {}),
          kind: item.kind,
          reportId: item.reportId,
          hideLegacy: hiddenLegacyItem,
        },
        content.initials,
      );
      const summary = hiddenLegacyItem
        ? m.inbox_unavailable_item()
        : (inboxNoticeSummary(item) ?? item.text ?? m.inbox_unavailable_item());
      const discussion = hiddenLegacyItem ? undefined : noticeDiscussionTitle(item);
      return [item.id, { actor, summary, hasComposedDisclosure, hiddenLegacyItem, discussion }] as const;
    }),
  );
  const times = repeatedNoticeTimes(page.items, locale, (item) => {
    const { actor, summary, discussion, hiddenLegacyItem } = labels.get(item.id)!;
    const source = !hiddenLegacyItem && item.threadId ? sources.get(item.threadId) : undefined;
    return [item.kind, actor.label, actor.handle, summary, discussion, source];
  });
  const entries = inboxCatchUpEntries(page.items, groupConversations);
  const ordered = triage ? entries.flatMap((entry) => ('notices' in entry ? entry.notices : [entry])) : [];
  const position = ordered.findIndex((item) => item.id === triage?.noticeId);
  const nextUnread = ordered.find((item, index) => index > position && item.unread);
  const currentNotice = ordered[position];
  // Use the same order as the grouped rows, including discussions still collapsed.
  const later = watch && currentNotice ? ordered.slice(position + 1).filter(readableWatchReply) : [];
  const sameDiscussion = later.find((notice) => notice.threadId === currentNotice?.threadId);
  // A handoff after an acknowledgement or a discussion jump points at a reply still to open.
  const watchTarget =
    watch && currentNotice && currentNotice.id !== returnNoticeId && readableWatchReply(currentNotice)
      ? currentNotice
      : sameDiscussion;
  const otherDiscussion = later.find((notice) => notice.threadId !== currentNotice?.threadId);
  const copy = watchedReplies[locale];
  const endMessage = position >= 0 && !nextUnread ? m.rwtriage_end() : '';
  return (
    <>
      <ol
        ref={listRef}
        data-inbox-rows=""
        aria-label={m.inbox_heading()}
        className="mt-2 space-y-1 border-t pt-2"
        onClickCapture={(event: MouseEvent<HTMLOListElement>) => {
          if (!plainInboxVisit(event)) return;
          const target = event.target;
          if (!(target instanceof Element)) return;
          const anchor = target.closest<HTMLAnchorElement>('a[href]');
          if (!anchor || (anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return;
          const row = anchor.closest<HTMLElement>('[data-notice-id]');
          // Portalled options still bubble through this list. Resolve their owner against the admitted page.
          const noticeId =
            row?.dataset.noticeId ?? anchor.closest<HTMLElement>('[data-inbox-options-for]')?.dataset.inboxOptionsFor;
          const item = noticeId ? page.items.find((candidate) => candidate.id === noticeId) : undefined;
          if (!noticeId || !item || !onOpenNotice) return;
          const source = anchor.hasAttribute('data-inbox-notice-detail')
            ? 'detail'
            : anchor.hasAttribute('data-inbox-notice-preference')
              ? 'preferences'
              : anchor.hasAttribute('data-inbox-muted-discussions')
                ? 'mutes'
                : undefined;
          const href = noticeDestination(item, source, noticeDetailHref);
          if (!href || anchor.getAttribute('href') !== href) return;
          event.preventDefault();
          onOpenNotice(noticeId, source);
        }}
      >
        {renderInboxCatchUp(entries, content.initials, sources, (item, groupTitle) => {
          const current = triage?.noticeId === item.id;
          const conversationMute = renderConversationMute?.(item);
          const { actor, summary, hasComposedDisclosure, hiddenLegacyItem, discussion } = labels.get(item.id)!;
          const href = hiddenLegacyItem ? undefined : item.href || undefined;
          const title = groupTitle ? undefined : discussion;
          const actorHeading =
            !!groupTitle &&
            ((item.kind === 'reply' && summary === m.inbox_notice_reply_summary()) ||
              (item.kind === 'thread_watch' && summary === m.inbox_kind_thread_activity()));
          const text = title ?? summary;
          const kind = title || actorHeading ? summary : supplementalKind(item, text);
          const reason =
            hasComposedDisclosure || item.threadId || item.watch ? inboxNoticeReason(item, !!href) : undefined;
          const readState = item.unread ? m.inbox_notice_unread() : m.inbox_notice_read();
          const date = exactDate.format(new Date(item.createdAt));
          const eventTime = times.get(item.id);
          const source = item.threadId ? sources.get(item.threadId) : undefined;
          const context = hiddenLegacyItem
            ? undefined
            : title || (!item.target?.threadTitle?.trim() && source)
              ? (source ?? item.target?.boardTitle)
              : groupTitle && item.target?.threadTitle?.trim() === groupTitle
                ? undefined
                : (item.context ?? inboxTargetContext(item.target));
          const retryNotice = uncertainNoticeId === item.id;
          const noticePending = pendingNoticeId === item.id;
          const confirmed = confirmedNoticeId === item.id && !item.unread;
          const titleId = `${listId}-notice-${item.id}`;
          const chosenAction =
            onMarkSeen && (item.unread || retryNotice) ? (
              <NoticeAcknowledgement
                compact={!watch || !current}
                describedBy={titleId}
                state={noticePending ? 'pending' : retryNotice ? 'retry' : 'ready'}
                message={retryNotice ? acknowledgementFailureMessage(noticeFailure, 'notice') : undefined}
                waiting={retryNotice && noticeWaiting}
                disabled={
                  loading ||
                  (retryNotice
                    ? noticeRetryBlocked
                    : acknowledgementBlocked || (pendingNoticeId !== null && pendingNoticeId !== undefined))
                }
                focusableWhilePending={focusableWhilePending}
                onActivate={retryNotice ? onRetrySeen : (event) => onMarkSeen(item.id, event)}
              />
            ) : null;
          const compactAction = chosenAction && !retryNotice && !noticePending && !(watch && current);
          const details =
            noticeDetailHref && hasComposedDisclosure ? (
              <a
                data-inbox-notice-detail=""
                aria-describedby={titleId}
                className="inline-flex min-h-11 min-w-11 max-w-full items-center gap-1.5 rounded-sm text-foreground underline underline-offset-4 wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
                href={noticeDetailHref(item.id)}
              >
                <Info aria-hidden="true" className="size-4 shrink-0" />
                {m.inbox_notice_detail_heading()}
              </a>
            ) : null;
          const options = reason || details;
          const actorLabel = actor.handle ? `${actor.label} @${actor.handle}` : actor.label;
          const delegate =
            item.target?.state === 'available' && item.target.publishedByDelegate && m.publishing_byline();
          const primaryLinkLabel = [
            groupTitle,
            groupTitle && source,
            !actorHeading && text,
            context,
            actorLabel,
            kind,
            delegate,
            readState,
            date,
            eventTime?.reference,
          ]
            .filter(Boolean)
            .join('. ');
          const visual = (
            <InboxNoticeActorVisual
              presentation={actor}
              avatarClassName="mt-0.5 shrink-0"
              fallbackClassName="mt-1 shrink-0 text-muted-foreground"
              notice={item}
            />
          );
          return (
            <ListRow
              key={item.id}
              data-notice-id={item.id}
              tabIndex={listRef || item.id === returnNoticeId ? -1 : undefined}
              data-unread={item.unread}
              data-kind={item.reportId ? 'report_outcome' : item.kind}
              data-actor-id={actor.actorId ?? undefined}
              data-current={current || undefined}
              className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] rounded-lg px-1 py-2.5 focus-visible:outline-2 focus-visible:outline-ring data-current:bg-muted data-current:scroll-mb-[calc(var(--bottom-nav-height,0px)+1rem)] sm:px-3 sm:py-3"
            >
              <article className="relative grid min-h-11 min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-2.5 sm:gap-x-3">
                <div data-content-item-slot="visual" className="relative flex w-8 justify-center self-start">
                  {visual}
                  {item.unread ? (
                    <span
                      aria-hidden="true"
                      className="absolute -end-0.5 top-0 size-2.5 rounded-full bg-primary ring-2 ring-background"
                    />
                  ) : null}
                </div>
                <div className="min-w-0 wrap-anywhere">
                  {compactAction || options ? (
                    <span
                      aria-hidden="true"
                      className={`float-end h-11 ${compactAction && options ? 'w-22' : 'w-11'}`}
                    />
                  ) : null}
                  <div data-content-item-slot="title">
                    {href ? <ListRowLink id={titleId} href={href} aria-label={primaryLinkLabel} /> : null}
                    <h2
                      id={href ? undefined : titleId}
                      className={`flex max-w-prose items-start text-base leading-snug wrap-anywhere ${item.unread ? 'font-semibold' : 'font-medium'}`}
                    >
                      <bdi className="min-w-0">{actorHeading ? <InboxActorLabel actor={actor} /> : text}</bdi>
                      {item.unread && item.kind === 'mention' && title ? (
                        <AtSign aria-hidden="true" className="ms-2 mt-0.5 size-4 shrink-0" />
                      ) : null}
                    </h2>
                  </div>
                  <div
                    data-content-item-slot="metadata"
                    className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground"
                  >
                    <span data-notice-byline="true" aria-hidden={href ? true : undefined} className="contents">
                      {!actorHeading ? (
                        <span className="min-w-0 wrap-anywhere">
                          <InboxActorLabel actor={actor} />
                        </span>
                      ) : null}
                      {kind && !(watch && kind === m.inbox_kind_thread_activity()) ? (
                        <span className="min-w-0 wrap-anywhere">{kind}</span>
                      ) : null}
                      {delegate && <span>{delegate}</span>}
                    </span>
                    <span aria-hidden="true" className="text-xs">
                      {eventTime?.day ? (
                        <time dateTime={item.createdAt} title={date}>
                          {eventTime.day}
                        </time>
                      ) : (
                        <ActivityTime value={item.createdAt} locale={locale} />
                      )}
                      {eventTime?.time ? <span className="ms-1 whitespace-nowrap">{eventTime.time}</span> : null}
                      {eventTime?.reference ? (
                        <bdi className="ms-1 whitespace-nowrap">{eventTime.reference}</bdi>
                      ) : null}
                    </span>
                    {!href ? (
                      <time className="sr-only" dateTime={new Date(item.createdAt).toISOString()}>
                        {date}
                      </time>
                    ) : null}
                    <span
                      data-content-item-slot="state"
                      role={confirmed ? 'status' : undefined}
                      aria-hidden={href && !confirmed ? true : undefined}
                      className="flex min-w-0 items-center gap-1.5 text-xs"
                    >
                      {confirmed ? (
                        m.inbox_notice_marked_seen()
                      ) : (
                        <span className={href ? 'sr-only' : undefined}>{readState}</span>
                      )}
                    </span>
                  </div>
                  {context && context.trim() !== groupTitle && context !== text ? (
                    <p
                      data-content-item-slot="context"
                      className="mt-0.5 max-w-prose text-sm text-muted-foreground wrap-anywhere"
                    >
                      <span className="sr-only">{m.inbox_notice_context()} </span>
                      <bdi>{context}</bdi>
                    </p>
                  ) : null}
                </div>
                {chosenAction ? (
                  <ListRowControl
                    data-content-item-slot="actions"
                    className={
                      compactAction
                        ? `absolute top-0 text-muted-foreground ${options ? 'end-11' : 'end-0'}`
                        : 'col-span-2 mt-2 text-sm sm:col-start-2 sm:col-span-1'
                    }
                  >
                    {chosenAction}
                  </ListRowControl>
                ) : null}
                {options ? (
                  <Dialog
                    open={panel?.noticeId === item.id}
                    onOpenChange={(open) => {
                      if (open) setPanel({ noticeId: item.id });
                      else {
                        setPanel(undefined);
                        closeMute?.();
                      }
                    }}
                  >
                    <DialogTrigger
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          data-inbox-reason=""
                          title={m.rw_messages_delivery()}
                          aria-label={m.rw_messages_delivery()}
                          aria-describedby={titleId}
                          className="absolute end-0 top-0 z-10 size-11 text-muted-foreground"
                        />
                      }
                    >
                      <Ellipsis aria-hidden="true" className="size-5" />
                    </DialogTrigger>
                    <DialogContent
                      ref={popup}
                      data-inbox-options-for={item.id}
                      initialFocus={() =>
                        popup.current?.querySelector<HTMLElement>(panel?.selector ?? '[data-inbox-notice-detail]') ??
                        true
                      }
                      finalFocus={() =>
                        document
                          .getElementById(titleId)
                          ?.closest('[data-notice-id]')
                          ?.querySelector<HTMLButtonElement>('[data-inbox-reason]') ?? false
                      }
                      className="max-h-[90dvh] gap-3 overflow-y-auto"
                    >
                      <DialogTitle className="pe-8">{m.rw_messages_delivery()}</DialogTitle>
                      <p className="font-medium wrap-anywhere">
                        <bdi>{groupTitle ?? text}</bdi> · <bdi>{actorLabel}</bdi>
                      </p>
                      {reason ? (
                        <InboxNoticeReason reason={reason} details={details}>
                          {conversationMute}
                        </InboxNoticeReason>
                      ) : (
                        details
                      )}
                    </DialogContent>
                  </Dialog>
                ) : null}
                {current && triage && watch ? (
                  <ListRowControl className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-3 text-sm sm:col-start-2 sm:col-span-1">
                    {watchTarget && (
                      <Button
                        type="button"
                        variant="link"
                        className="ui-control h-auto max-w-full whitespace-normal px-0"
                        disabled={watch.busy}
                        onClick={() => watch.open(watchTarget.id)}
                      >
                        {watchTarget === item ? m.inbox_notice_open_reply() : copy.next}{' '}
                        <ArrowRight aria-hidden className="rtl:rotate-180" />
                      </Button>
                    )}
                    {otherDiscussion && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="ui-control h-auto max-w-full whitespace-normal px-0"
                        disabled={watch.busy}
                        onClick={() => triage.jump(otherDiscussion.id)}
                      >
                        <ArrowDown aria-hidden /> {copy.skip}
                      </Button>
                    )}
                    {endMessage && (
                      <span aria-hidden="true" className="py-3 text-muted-foreground">
                        {endMessage}
                      </span>
                    )}
                  </ListRowControl>
                ) : current && triage ? (
                  <ListRowControl className="col-start-2 w-fit max-w-full text-sm text-muted-foreground">
                    {nextUnread ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="ui-control-sm px-0 font-semibold text-foreground"
                        disabled={triage.busy}
                        onClick={() => triage.jump(nextUnread.id)}
                      >
                        <ArrowDown aria-hidden="true" />
                        {m.rwtriage_next()}
                      </Button>
                    ) : (
                      <span aria-hidden="true" className="block py-3 wrap-anywhere">
                        {endMessage}
                      </span>
                    )}
                  </ListRowControl>
                ) : null}
                {item.id === returnNoticeId ? (
                  <p role="status" className="col-start-2 mt-1 text-sm text-muted-foreground wrap-anywhere">
                    {m.inbox_return_notice_restored()}
                  </p>
                ) : null}
              </article>
            </ListRow>
          );
        })}
      </ol>
      {listRef ? (
        <span role="status" aria-atomic="true" className="sr-only">
          {endMessage}
        </span>
      ) : null}
    </>
  );
}

export function InboxPreferencesLink({
  onOpen,
  ref,
}: {
  onOpen?: (href: string) => void;
  ref?: Ref<HTMLAnchorElement>;
}) {
  const href = `/${getLocale()}/settings#notifications`;
  return (
    <a
      className="ui-control inline-flex min-h-11 min-w-11 max-w-[55%] items-center justify-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      ref={ref}
      href={href}
      onClick={inboxLinkVisit(href, onOpen)}
    >
      <Settings2 className="size-5 shrink-0 sm:size-4" aria-hidden />
      <span className="max-sm:sr-only">{m.inbox_notification_preferences()}</span>
    </a>
  );
}

type NoticeSeenStoryTransport = (attempt: InboxNoticeSeenAttempt, csrfToken: string) => Promise<void>;

type AdditionalNotices = ReactNode | ((rememberOrigin?: (source?: 'achievements' | 'openings') => void) => ReactNode);

export function InboxPageView({
  loadPage,
  acknowledgeNotice,
  historyKey: suppliedHistoryKey,
  initialAddress = { selection: 'all' },
  content,
  additionalNotices,
}: {
  loadPage?: InboxPageLoader;
  acknowledgeNotice?: NoticeSeenStoryTransport;
  historyKey?: string;
  initialAddress?: InboxPageQuery;
  content: InboxContentPort;
  additionalNotices?: AdditionalNotices;
}) {
  const router = useRouter({ warn: false });
  const routedHistoryKey = useRouterState({
    select: (state) => {
      const routeState = state.location.state as { key?: unknown; __TSR_key?: unknown };
      const key = typeof routeState.key === 'string' ? routeState.key : routeState.__TSR_key;
      return typeof key === 'string' ? key : state.location.href;
    },
  });
  const historyKey = suppliedHistoryKey ?? routedHistoryKey;
  const queryClient = useQueryClient();
  const { state, csrfToken, viewer, sessionRead } = useInboxViewer();
  useEffect(() => {
    if (!viewer) retireInboxReturn(router);
  }, [router, viewer]);
  const ownerEpisode = useRef<{
    client: typeof queryClient;
    viewer: InboxViewer | null;
    csrfToken: string | null;
    id: number;
  } | null>(null);
  if (
    !ownerEpisode.current ||
    ownerEpisode.current.client !== queryClient ||
    ownerEpisode.current.viewer !== viewer ||
    ownerEpisode.current.csrfToken !== csrfToken
  )
    ownerEpisode.current = {
      client: queryClient,
      viewer,
      csrfToken,
      id: (ownerEpisode.current?.id ?? 0) + 1,
    };
  const episode = ownerEpisode.current!.id;
  if (viewer)
    return (
      <ViewerInboxPage
        key={JSON.stringify([episode, initialAddress.selection, initialAddress.kind, initialAddress.cursor])}
        viewer={viewer}
        csrfToken={csrfToken}
        episode={episode}
        historyKey={historyKey}
        initialAddress={initialAddress}
        loadPage={loadPage}
        acknowledgeNotice={acknowledgeNotice}
        content={content}
        additionalNotices={additionalNotices}
      />
    );
  return (
    <>
      <div className="mx-auto w-full max-w-4xl pb-8">
        <h1 className="font-display text-2xl font-semibold tracking-tight wrap-anywhere sm:text-3xl">
          {m.inbox_heading()}
        </h1>
        <InboxEntryState state={state} sessionRead={sessionRead} SignInPrompt={content.SignInPrompt} />
      </div>
      {typeof additionalNotices === 'function' ? additionalNotices() : additionalNotices}
    </>
  );
}

/** Pagination retains only the current bounded page inside this immutable viewer boundary. */
export function ViewerInboxPage({
  viewer,
  csrfToken,
  episode,
  historyKey,
  initialAddress,
  loadPage,
  acknowledgeNotice,
  content,
  additionalNotices,
}: {
  viewer: InboxViewer;
  csrfToken: string | null;
  episode: number;
  historyKey: string;
  initialAddress: InboxPageQuery;
  loadPage?: InboxPageLoader | undefined;
  acknowledgeNotice?: NoticeSeenStoryTransport | undefined;
  content: InboxContentPort;
  additionalNotices?: AdditionalNotices;
}) {
  const ambient = useInboxAmbient();
  const router = useRouter({ warn: false });
  const pageInstance = useId();
  const queryClient = useQueryClient();
  const [returnReceipt, setReturnReceipt] = useState<InboxReturnReceipt | null>(() =>
    inboxReturnFor(router, historyKey),
  );
  const admittedReturn =
    returnReceipt?.historyKey === historyKey && returnReceipt.owner.isCurrent() ? returnReceipt : null;
  useEffect(() => {
    const unsubscribe = subscribeInboxReturn(router, setReturnReceipt);
    return () => {
      unsubscribe();
    };
  }, [router]);
  useEffect(() => {
    if (returnReceipt && returnReceipt.phase !== 'departed' && !admittedReturn)
      retireInboxReturn(router, returnReceipt.id);
  }, [admittedReturn, returnReceipt, router]);
  const episodeOwnerCurrent = useCallback(
    () => viewer.isCurrent() && inboxViewerCsrfToken(queryClient, viewer) === csrfToken,
    [csrfToken, queryClient, viewer],
  );
  const [pagination, setPagination] = useState<ReturnType<typeof inboxPaginationFor>>(() => {
    const address = admittedReturn ?? initialAddress;
    return {
      ...inboxPaginationFor(address.selection, episode, 0, address.cursor, address.kind, admittedReturn?.trail),
      hold: !!admittedReturn || address.cursor !== undefined,
    };
  });
  const boundaryId = useId();
  const boundary = useRef<HTMLHeadingElement>(null);
  const settingsLink = useRef<HTMLAnchorElement>(null);
  const continuationAction = useRef<HTMLButtonElement>(null);
  const noticeList = useRef<HTMLOListElement>(null);
  const openOptions = useRef<OpenNoticeOptions>(null);
  const [triage, setTriage] = useState<{ intent: InboxPageIntent; noticeId: string } | null>(null);
  const continuation = useRef<{
    cursor: string | undefined;
    readId: number;
    direction: 'next' | 'previous' | 'first';
    focusVersion: number;
  } | null>(null);
  const focusVersion = useRef(0);
  const noticeFocus = useRef<ReturnType<typeof unreadNoticeFocus>>(null);
  const [continuing, setContinuing] = useState(false);
  const [continuationMessage, setContinuationMessage] = useState('');
  const [returnNoticeState, setReturnNoticeState] = useState<'found' | 'missing' | 'read' | null>(null);
  const [returnNoticeId, setReturnNoticeId] = useState<string | null>(null);
  const resolvedReturnId = useRef<string | null>(null);
  const returnDataUpdateCount = useRef<number | null>(null);
  const { cursor, selection, kind, readId } = pagination;
  const pageIntentRef = useRef<InboxPageIntent | null>(null);
  if (
    !pageIntentRef.current ||
    pageIntentRef.current.viewer !== viewer ||
    pageIntentRef.current.selection !== selection ||
    pageIntentRef.current.kind !== kind ||
    pageIntentRef.current.cursor !== cursor ||
    pageIntentRef.current.readId !== readId
  )
    pageIntentRef.current = Object.freeze({ viewer, selection, kind, cursor, readId });
  const pageIntent = pageIntentRef.current!;
  const pageRetryAtRef = useRef<{ intent: InboxPageIntent; deadline: number }>({ intent: pageIntent, deadline: 0 });
  const markedThrough = useRef<string | null>(null);
  const seenIntent = useRef<InboxLoadedSeenIntent | null>(null);
  const marking = useRef(false);
  const noticeAttempt = useRef<InboxNoticeSeenAttempt | null>(null);
  const noticeMarking = useRef(false);
  const [noticeAttemptView, setNoticeAttemptView] = useState<InboxNoticeSeenAttempt | null>(null);
  const [noticePendingId, setNoticePendingId] = useState<string | null>(null);
  const noticeRecovery = useRef<InboxAcknowledgementRecovery<InboxNoticeSeenAttempt> | null>(null);
  const [noticeRecoveryView, setNoticeRecoveryView] =
    useState<InboxAcknowledgementRecovery<InboxNoticeSeenAttempt> | null>(null);
  const [noticeConfirmedId, setNoticeConfirmedId] = useState<string | null>(null);
  const active = useRef(false);
  const seenRecovery = useRef<InboxAcknowledgementRecovery<Readonly<InboxSeenAttempt>> | null>(null);
  const [seenRecoveryView, setSeenRecoveryView] = useState<InboxAcknowledgementRecovery<
    Readonly<InboxSeenAttempt>
  > | null>(null);
  const observationRecovery = useRef<InboxObservationRecovery | null>(null);
  const [observationRecoveryView, setObservationRecoveryView] = useState<InboxObservationRecovery | null>(null);
  const seenRetryPolicy = useRef({ pageReady: false, allowed: false });
  const [seenConfirmed, setSeenConfirmed] = useState(false);
  const [markingPending, setMarkingPending] = useState(false);
  const accessPending = useRef(false);
  const [checkingAccess, setCheckingAccess] = useState(false);
  const [accessCheck, setAccessCheck] = useState<'checked' | 'unavailable'>();
  const [openMute, setOpenMute] = useState<{ intent: InboxPageIntent; noticeId: string } | null>(null);
  const pageQueryOptions = inboxPageQuery(
    viewer,
    cursor,
    loadPage,
    selection,
    episode,
    episodeOwnerCurrent,
    pageInstance,
    readId,
    kind,
  );
  const pageQuery = useQuery(pageQueryOptions);
  useDeliveryWake('inbox', () => {
    // Keep an older page, a pending acknowledgement and its retry target stable.
    if (
      cursor === undefined &&
      active.current &&
      episodeOwnerCurrent() &&
      !pageQuery.isFetching &&
      !marking.current &&
      !noticeMarking.current &&
      !accessPending.current &&
      !continuation.current &&
      !observationRecovery.current &&
      !pageWaitActive(pageIntent) &&
      pageQuery.data?.signedIn &&
      pageQuery.data.state === 'ready'
    )
      void pageQuery.refetch({ cancelRefetch: false });
  });
  const received = receiveInboxPage(pagination, pageQuery.data, pageQuery.isError);
  // Reconcile in this render so a native denial cannot commit even one frame of retained rows.
  if (received !== pagination) setPagination(received);
  const readable = readableInboxPage(received);
  const appliedSelection = readable?.selection ?? selection;
  const appliedKind = readable ? readable.kind : kind;
  const [manualRetry, setManualRetry] = useState<InboxPageIntent | null>(null);
  useLoadingFeedback(pageQuery.isFetching && (continuing || !!received.earlier || manualRetry === pageIntent));
  const visibleItems = readable?.items ?? [];
  const page =
    !observationRecoveryView?.page &&
    !pageQuery.isError &&
    pageQuery.data?.signedIn &&
    pageQuery.data.state === 'ready' &&
    pageQuery.data.selection === selection &&
    pageQuery.data.kind === kind
      ? pageQuery.data
      : null;
  // The native cutoff includes the newest displayed notice and everything older.
  // An opaque cursor leaves newer pages outside that range, even after a direct visit.
  const admittedMarkSeen = page?.actions?.markSeen ?? null;
  const markLabel = cursor === undefined ? m.inbox_triage_mark() : m.inbox_triage_mark_older();
  const triagePage =
    page?.viewer.accountId === viewer.subject &&
    received.current !== null &&
    visibleItems.length > 0 &&
    episodeOwnerCurrent();
  const loadedUnread = visibleItems.reduce((count, item) => count + Number(item.unread), 0);
  const hasUnread = loadedUnread > 0;
  // A receipt confirms the original range. A refresh can show newer arrivals or a different page.
  let rangeConfirmation: string | null = null;
  if (seenConfirmed) {
    rangeConfirmation = m.rwnoticeseen_accepted();
    if (page && !pageQuery.isFetching) {
      if (hasUnread) rangeConfirmation = m.rwnoticeseen_remaining();
      else if (visibleItems[0]?.id === markedThrough.current) rangeConfirmation = m.inbox_triage_marked();
    }
  }
  const detailHref = (noticeId: string) =>
    inboxNoticeDetailHref(noticeId, {
      selection,
      ...(kind === undefined ? {} : { kind }),
      ...(cursor === undefined ? {} : { cursor }),
    });
  const noticeRow = (noticeId?: string) =>
    Array.from(noticeList.current?.querySelectorAll<HTMLElement>('[data-notice-id]') ?? []).find((row) =>
      noticeId === undefined ? row.dataset.unread === 'true' : row.dataset.noticeId === noticeId,
    );
  const watchCopy = watchedReplies[getLocale()];
  const watching = appliedKind === 'thread_watch';
  const firstWatch =
    watching && triagePage
      ? inboxCatchUpEntries(visibleItems, true)
          .flatMap((entry) => ('notices' in entry ? entry.notices : [entry]))
          .find(readableWatchReply)
      : undefined;
  const watchBusy = pageQuery.isFetching || noticeAttemptView !== null || markingPending || checkingAccess;

  function openWatchedReply(noticeId: string) {
    if (
      !watching ||
      !triagePage ||
      watchBusy ||
      !active.current ||
      !episodeOwnerCurrent() ||
      pageIntentRef.current !== pageIntent ||
      noticeAttempt.current ||
      marking.current
    )
      return;
    const current = queryClient.getQueryState<InboxPage>(pageQueryOptions.queryKey);
    if (current?.status !== 'success' || current.fetchStatus !== 'idle' || current.data !== page) return;
    const item = visibleItems.find((notice) => notice.id === noticeId);
    const row = noticeRow(noticeId);
    if (!row || !item || !readableWatchReply(item)) return;
    revealInboxConversation(row);
    captureNoticeDeparture(noticeId);
  }

  function jumpUnread(noticeId?: string) {
    if (!triagePage || !active.current || !episodeOwnerCurrent() || pageIntentRef.current !== pageIntent) return;
    const current = queryClient.getQueryState<InboxPage>(pageQueryOptions.queryKey);
    if (current?.status !== 'success' || current.fetchStatus !== 'idle' || current.data !== page) return;
    const row = noticeRow(noticeId);
    const id = row?.dataset.noticeId;
    if (!row || !id || !visibleItems.some((item) => item.id === id && item.unread)) return;
    revealInboxConversation(row);
    setTriage({ intent: pageIntent, noticeId: id });
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'center' });
  }
  const isConversationMuteCurrent = (noticeId: string, threadId: string) => {
    if (!active.current || !episodeOwnerCurrent() || pageIntentRef.current !== pageIntent) return false;
    const current = queryClient.getQueryState<InboxPage>(pageQueryOptions.queryKey);
    if (
      current?.status !== 'success' ||
      current.fetchStatus !== 'idle' ||
      !current.data?.signedIn ||
      current.data.state !== 'ready' ||
      current.data.selection !== pageIntent.selection ||
      current.data.kind !== pageIntent.kind ||
      current.data.viewer.accountId !== viewer.subject
    )
      return false;
    const notice = current.data.items.findLast((candidate) => candidate.id === noticeId);
    return !!notice && mutableConversation(notice) === threadId;
  };
  const renderConversationMute = (item: ResolvedInboxPage['items'][number]) => {
    const threadId = mutableConversation(item);
    if (!page || received.result !== page || pageQuery.isFetching || !csrfToken || !threadId) return null;
    const expanded = openMute?.intent === pageIntent && openMute.noticeId === item.id;
    return (
      <ConversationMute
        owner={{ viewer, csrfToken, admission: pageIntent, isCurrent: isConversationMuteCurrent }}
        noticeId={item.id}
        threadId={threadId}
        expanded={expanded}
        onToggle={() => {
          if (isConversationMuteCurrent(item.id, threadId))
            setOpenMute(expanded ? null : { intent: pageIntent, noticeId: item.id });
        }}
      />
    );
  };
  const operationState = pageQuery.data?.signedIn && pageQuery.data.state !== 'ready' ? pageQuery.data : null;
  const pageRetryAt = operationState
    ? preferenceRetryDeadline(operationState.failure.retryAfter, pageQuery.dataUpdatedAt)
    : 0;
  pageRetryAtRef.current = { intent: pageIntent, deadline: pageRetryAt };
  const pageWaitActive = (intent: InboxPageIntent) =>
    pageRetryAtRef.current.intent === intent && pageRetryAtRef.current.deadline > ambient.now();
  const waiting = usePreferenceRetry(operationState?.failure, pageRetryAt);
  const noticeRecoveryViewCurrent = noticeRecoveryView?.attempt === noticeAttempt.current ? noticeRecoveryView : null;
  const seenRecoveryViewCurrent =
    seenRecoveryView && seenRecoveryView.attempt === seenIntent.current?.attempt ? seenRecoveryView : null;
  const noticeFailure = noticeRecoveryViewCurrent?.failure;
  const seenFailure = seenRecoveryViewCurrent?.failure;
  const noticeWaiting = usePreferenceRetry(noticeFailure, noticeRecoveryViewCurrent?.retryAt ?? 0);
  const seenWaiting = usePreferenceRetry(seenFailure, seenRecoveryViewCurrent?.retryAt ?? 0);
  const observationWaiting = usePreferenceRetry(
    observationRecoveryView?.page ? observationRecoveryView.failure : undefined,
    observationRecoveryView?.retryAt ?? 0,
  );
  const pageSignedOut = pageQuery.data !== undefined && !pageQuery.data.signedIn;
  const seenNeedsAccess = seenFailure?.code === 'platform_closed' || accessRefused(seenFailure);
  // A successful page read only establishes read access; the separate marker retry can still be refused.
  const offerSeenRetry =
    seenFailure?.code !== 'platform_closed' &&
    page !== null &&
    (accessRefused(seenFailure) ? accessCheck === 'checked' : seenFailure?.retryable !== false);
  seenRetryPolicy.current = { pageReady: page !== null, allowed: offerSeenRetry };

  useEffect(() => {
    const cancelNoticeFocus = () => {
      noticeFocus.current = null;
    };
    const moved = () => {
      focusVersion.current += 1;
      cancelNoticeFocus();
    };
    const blurred = (event: FocusEvent) => {
      const request = noticeFocus.current;
      if (!request?.keyboard || event.target !== request.origin || event.relatedTarget) return;
      // Browsers can also blur the button while React is removing its row.
      queueMicrotask(() => {
        if (noticeFocus.current === request && request.origin.isConnected) cancelNoticeFocus();
      });
    };
    document.addEventListener('focusin', moved, true);
    document.addEventListener('focusout', blurred, true);
    document.addEventListener('pointerdown', cancelNoticeFocus, true);
    window.addEventListener('blur', cancelNoticeFocus);
    const stopNavigation = router.subscribe('onBeforeNavigate', cancelNoticeFocus);
    return () => {
      stopNavigation();
      document.removeEventListener('focusin', moved, true);
      document.removeEventListener('focusout', blurred, true);
      document.removeEventListener('pointerdown', cancelNoticeFocus, true);
      window.removeEventListener('blur', cancelNoticeFocus);
    };
  }, [router]);

  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      continuation.current = null;
      noticeFocus.current = null;
      seenIntent.current = null;
      seenRecovery.current = null;
      observationRecovery.current = null;
      noticeAttempt.current = null;
      noticeRecovery.current = null;
      const episodeQueryKey = [...inboxViewerQueryKey(viewer), episode];
      void queryClient.cancelQueries({ queryKey: episodeQueryKey });
      queryClient.removeQueries({ queryKey: episodeQueryKey });
    };
  }, [episode, queryClient, viewer]);

  const settledPage =
    !pageQuery.isFetching &&
    !pageQuery.isError &&
    !noticeAttemptView &&
    !markingPending &&
    !seenRecoveryView &&
    !observationRecoveryView &&
    !checkingAccess &&
    episodeOwnerCurrent()
      ? page
      : null;
  const sparse = settledPage ? sparseInboxPage(received) : undefined;
  useVisibleRead(pageIntent, sparse ? 0 : null, () => {
    if (
      !sparse ||
      !active.current ||
      !episodeOwnerCurrent() ||
      pageIntentRef.current !== pageIntent ||
      noticeAttempt.current ||
      marking.current ||
      accessPending.current ||
      pageWaitActive(pageIntent)
    )
      return;
    const query = queryClient.getQueryState(pageQueryOptions.queryKey);
    if (
      query?.status !== 'success' ||
      query.fetchStatus !== 'idle' ||
      query.isInvalidated ||
      query.data !== received.result
    )
      return;
    const request = continuation.current;
    if (request) {
      if (request.cursor !== cursor || request.readId !== readId) return;
      continuation.current = { ...request, cursor: sparse.cursor, readId: sparse.readId };
    }
    setPagination(sparse);
  });

  useLayoutEffect(() => {
    if (sparse) return;
    const request = continuation.current;
    if (
      !request ||
      !active.current ||
      !episodeOwnerCurrent() ||
      pageQuery.isFetching ||
      received.cursor !== request.cursor ||
      received.readId !== request.readId ||
      !received.result
    )
      return;
    continuation.current = null;
    setContinuing(false);
    if (!pageQuery.isError && received.result.signedIn && received.result.state === 'ready') {
      setContinuationMessage(
        request.direction === 'first'
          ? ''
          : request.direction === 'previous'
            ? m.inbox_previous_page_loaded()
            : received.current?.next
              ? m.inbox_page_loaded()
              : m.inbox_page_end(),
      );
      if (focusVersion.current === request.focusVersion && episodeOwnerCurrent()) boundary.current?.focus();
    } else {
      // Next becomes Retry in place. A numbered jump can remove its own control.
      if (
        request.direction !== 'next' &&
        focusVersion.current === request.focusVersion &&
        document.activeElement === document.body
      )
        continuationAction.current?.focus();
      setContinuationMessage('');
    }
  });

  useLayoutEffect(() => {
    const request = noticeFocus.current;
    if (!request || noticePendingId !== null || noticeAttemptView !== null) return;
    noticeFocus.current = null;
    if (
      request.intent !== pageIntent ||
      !episodeOwnerCurrent() ||
      !noticeConfirmedId ||
      !page ||
      page.viewer.accountId !== viewer.subject ||
      pageQuery.isFetching ||
      request.origin.isConnected
    )
      return;
    const doc = request.origin.ownerDocument;
    if (doc.activeElement !== doc.body) return;
    if (request.intent.selection === 'all') {
      const row = noticeRow(noticeConfirmedId);
      if (row?.dataset.unread === 'false' && !row.closest('details:not([open])')) {
        (row.querySelector<HTMLElement>('[data-inbox-reason]') ?? row).focus();
      }
      return;
    }
    if (page.items.some((item) => item.id === noticeConfirmedId)) return;
    const next = request.neighbours
      .map((id) => noticeRow(id)?.querySelector<HTMLButtonElement>('[data-inbox-notice-action]'))
      .find(
        (button) =>
          button &&
          !button.closest('details:not([open])') &&
          !button.disabled &&
          button.getAttribute('aria-disabled') !== 'true',
      );
    const nextId = next?.closest<HTMLElement>('[data-notice-id]')?.dataset.noticeId;
    if (nextId) setTriage({ intent: pageIntent, noticeId: nextId });
    if (request.keyboard) (next ?? boundary.current)?.focus();
  });

  const pageQueryFetching = useCallback(
    (intent: InboxPageIntent) => {
      if (intent.viewer !== viewer || !episodeOwnerCurrent()) return true;
      return (
        queryClient.getQueryState(inboxPageQueryKey(viewer, episode, intent, pageInstance))?.fetchStatus === 'fetching'
      );
    },
    [episode, episodeOwnerCurrent, pageInstance, queryClient, viewer],
  );

  const finishAcknowledged = useCallback(
    (
      confirm: (state: typeof pagination) => typeof pagination,
      consume: () => void,
      observation: InboxObservationRecovery | null,
    ) => {
      if (!active.current || !episodeOwnerCurrent()) return;
      setPagination((current) => {
        if (!active.current || !episodeOwnerCurrent()) return current;
        const refreshed = queryClient.getQueryState<InboxPage>(
          inboxPageQueryKey(viewer, episode, current, pageInstance),
        );
        return confirm(
          receiveInboxPage(current, refreshed?.data, refreshed?.status === 'error' || (observation?.page ?? false)),
        );
      });
      consume();
      const next = observation?.page ? observation : null;
      observationRecovery.current = next;
      setObservationRecoveryView(next);
    },
    [episode, episodeOwnerCurrent, pageInstance, queryClient, viewer],
  );

  useLayoutEffect(() => {
    const receipt = admittedReturn;
    if (!receipt || resolvedReturnId.current === receipt.id || pageQuery.isFetching || pageQuery.isError) return;
    const data = pageQuery.data;
    const queryState = queryClient.getQueryState<InboxPage>(pageQueryOptions.queryKey);
    if (!data || !queryState || queryState.status !== 'success' || queryState.dataUpdateCount === 0) return;
    if (data.signedIn && data.state !== 'ready' && transientInboxPageFailure(data)) return;
    if (!data.signedIn || data.state !== 'ready') {
      resolvedReturnId.current = receipt.id;
      retireInboxReturn(router, receipt.id);
      return;
    }

    const currentPage = received.current;
    const matchesAddress =
      data.selection === receipt.selection &&
      data.kind === receipt.kind &&
      data.viewer.accountId === viewer.subject &&
      received.selection === receipt.selection &&
      received.kind === receipt.kind &&
      received.cursor === receipt.cursor &&
      currentPage?.viewer.accountId === viewer.subject;
    const item = matchesAddress ? currentPage?.items.find((candidate) => candidate.id === receipt.noticeId) : undefined;
    const completed = completeInboxReturn(router, receipt.id);
    if (!completed) return;
    resolvedReturnId.current = receipt.id;
    // Each additional panel restores its own link after reading its current notice.
    if (completed.receipt.source === 'achievements' || completed.receipt.source === 'openings') return;
    if (completed.receipt.source === 'settings') {
      if (matchesAddress && completed.restoreFocus && episodeOwnerCurrent()) settingsLink.current?.focus();
      return;
    }
    returnDataUpdateCount.current = queryState.dataUpdateCount;
    setReturnNoticeState(item ? 'found' : matchesAddress && completed.receipt.markedRead ? 'read' : 'missing');
    setReturnNoticeId(null);
    if (!completed.restoreFocus || !episodeOwnerCurrent() || !completed.receipt.owner.isCurrent()) return;
    const preferences = completed.receipt.source === 'preferences';
    const detail = completed.receipt.source === 'detail';
    const mutes = completed.receipt.source === 'mutes';
    if (item) {
      const row = noticeRow(item.id);
      revealInboxConversation(row);
      if (detail || (!completed.receipt.source && item.unread)) setTriage({ intent: pageIntent, noticeId: item.id });
      const selector = detail
        ? '[data-inbox-notice-detail]'
        : preferences
          ? '[data-inbox-notice-preference]'
          : mutes
            ? '[data-inbox-notice-mute]'
            : '[data-inbox-notice-action]:not(:disabled)';
      const inOptions = detail || preferences || mutes;
      const origin = row?.querySelector<HTMLElement>(inOptions ? '[data-inbox-reason]' : selector);
      if (mutes && origin) setOpenMute({ intent: pageIntent, noticeId: item.id });
      const action = origin ?? row?.querySelector<HTMLAnchorElement>('a[data-slot="list-row-link"]') ?? row;
      if (row && action) {
        setReturnNoticeId(item.id);
        restoreInboxRow(row, action, completed.receipt.rowTop);
        if (inOptions && origin) openOptions.current?.(item.id, selector);
      } else boundary.current?.focus();
    } else {
      const next =
        matchesAddress && completed.receipt.markedRead
          ? currentPage?.items.find((candidate) => candidate.unread && candidate.id === completed.receipt.neighbourId)
          : undefined;
      const row = next && noticeRow(next.id);
      const action = row?.querySelector<HTMLButtonElement>('[data-inbox-notice-action]:not(:disabled)');
      if (next && row && action) {
        revealInboxConversation(row);
        setTriage({ intent: pageIntent, noticeId: next.id });
        restoreInboxRow(row, action, completed.receipt.rowTop);
      } else boundary.current?.focus();
    }
  });

  // The returned row grows after focus restoration to show its continuation controls.
  useLayoutEffect(() => {
    if (!watching || !returnNoticeId || triage?.intent !== pageIntent || triage.noticeId !== returnNoticeId) return;
    const row = noticeList.current?.querySelector<HTMLElement>('[data-current="true"][data-notice-id]');
    if (row?.dataset.noticeId === returnNoticeId && row.contains(row.ownerDocument.activeElement)) {
      row.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }, [watching, returnNoticeId, triage, pageIntent]);

  useEffect(() => {
    if (returnDataUpdateCount.current === null) return;
    const currentCount = queryClient.getQueryState<InboxPage>(pageQueryOptions.queryKey)?.dataUpdateCount ?? null;
    if (currentCount === null || currentCount === returnDataUpdateCount.current) return;
    returnDataUpdateCount.current = currentCount;
    setReturnNoticeState(null);
    setReturnNoticeId(null);
  }, [pageQuery.dataUpdatedAt, pageQueryOptions.queryKey, queryClient]);

  const sendSeenAttempt = useCallback(
    async (intent: InboxLoadedSeenIntent, deliberateRetry = false, dispatchIntent: InboxPageIntent = pageIntent) => {
      const attempt = intent.attempt;
      const recovery = seenRecovery.current;
      if (
        !active.current ||
        marking.current ||
        noticeAttempt.current !== null ||
        seenIntent.current !== intent ||
        !episodeOwnerCurrent() ||
        (!deliberateRetry && pageIntentRef.current !== dispatchIntent) ||
        (deliberateRetry ? !inboxAcknowledgementRetryAllowed(recovery, attempt, ambient.now()) : recovery !== null) ||
        (deliberateRetry && (!seenRetryPolicy.current.pageReady || !seenRetryPolicy.current.allowed)) ||
        pageQueryFetching(pageIntentRef.current ?? dispatchIntent)
      )
        return;
      const token = inboxViewerCsrfToken(queryClient, viewer);
      if (!token) return;
      if (deliberateRetry) {
        seenRecovery.current = null;
        setSeenRecoveryView(null);
        setAccessCheck(undefined);
      }
      marking.current = true;
      setMarkingPending(true);
      try {
        const observation = await markInboxViewerSeen(queryClient, viewer, attempt, token, ambient.now);
        if (!active.current || !episodeOwnerCurrent() || seenIntent.current !== intent) return;
        finishAcknowledged(
          (current) => confirmLoadedInboxSeen(current, new Set(intent.eligibleNoticeIds)),
          () => {
            markedThrough.current = attempt.through;
            seenIntent.current = null;
            seenRecovery.current = null;
            setSeenRecoveryView(null);
            setSeenConfirmed(true);
          },
          observation,
        );
      } catch (error: unknown) {
        if (active.current && episodeOwnerCurrent() && seenIntent.current === intent) {
          const failure = inboxSeenFailure(error).failure;
          const next = inboxAcknowledgementRecovery(attempt, failure, ambient.now());
          seenRecovery.current = next;
          setSeenRecoveryView(next);
        }
      } finally {
        if (active.current && episodeOwnerCurrent()) {
          marking.current = false;
          setMarkingPending(false);
        }
      }
    },
    [ambient, episodeOwnerCurrent, finishAcknowledged, pageIntent, pageQueryFetching, queryClient, viewer],
  );

  const sendNoticeSeenAttempt = useCallback(
    async (attempt: InboxNoticeSeenAttempt, event: MouseEvent<HTMLButtonElement>, deliberateRetry = false) => {
      const recovery = noticeRecovery.current;
      if (
        !active.current ||
        noticeMarking.current ||
        noticeAttempt.current !== attempt ||
        seenIntent.current !== null ||
        !episodeOwnerCurrent() ||
        pageIntentRef.current !== pageIntent ||
        (deliberateRetry ? !inboxAcknowledgementRetryAllowed(recovery, attempt, ambient.now()) : recovery !== null) ||
        pageQueryFetching(pageIntent)
      )
        return;
      const token = inboxViewerCsrfToken(queryClient, viewer);
      if (!token) return;
      noticeFocus.current = unreadNoticeFocus(pageIntent, event);
      if (pageIntent.selection === 'all') setTriage({ intent: pageIntent, noticeId: attempt.noticeId });
      if (deliberateRetry) {
        noticeRecovery.current = null;
        setNoticeRecoveryView(null);
      }
      noticeMarking.current = true;
      setNoticePendingId(attempt.noticeId);
      try {
        let observation: InboxObservationRecovery | null = null;
        if (acknowledgeNotice) await acknowledgeNotice(attempt, token);
        else observation = await markInboxViewerNoticeSeen(queryClient, viewer, attempt, token, ambient.now);
        if (!active.current || !episodeOwnerCurrent() || noticeAttempt.current !== attempt) return;
        if (observation) noticeFocus.current = null;
        finishAcknowledged(
          (current) => confirmInboxNoticeSeen(current, attempt.noticeId),
          () => {
            noticeAttempt.current = null;
            noticeRecovery.current = null;
            setNoticeAttemptView(null);
            setNoticeRecoveryView(null);
            setNoticeConfirmedId(attempt.noticeId);
          },
          observation,
        );
      } catch (error: unknown) {
        if (active.current && episodeOwnerCurrent() && noticeAttempt.current === attempt) {
          noticeFocus.current = null;
          const failure = inboxSeenFailure(error).failure;
          const next = inboxAcknowledgementRecovery(attempt, failure, ambient.now());
          noticeRecovery.current = next;
          setNoticeRecoveryView(next);
        }
      } finally {
        if (active.current && episodeOwnerCurrent()) {
          noticeMarking.current = false;
          setNoticePendingId(null);
        }
      }
    },
    [
      acknowledgeNotice,
      ambient,
      episodeOwnerCurrent,
      finishAcknowledged,
      pageIntent,
      pageQueryFetching,
      queryClient,
      viewer,
    ],
  );

  const markLoadedThroughLatest = () => {
    if (
      !active.current ||
      pageIntentRef.current !== pageIntent ||
      !inboxViewerCsrfToken(queryClient, viewer) ||
      !episodeOwnerCurrent() ||
      !page ||
      !admittedMarkSeen ||
      noticeAttempt.current !== null ||
      seenIntent.current ||
      seenFailure ||
      marking.current ||
      accessPending.current ||
      pageQueryFetching(pageIntent)
    )
      return;
    if (markedThrough.current === admittedMarkSeen.through) return;
    const attempt = Object.freeze({ through: admittedMarkSeen.through, idempotencyKey: ambient.id() });
    const intent: InboxLoadedSeenIntent = Object.freeze({
      attempt,
      // Keep this bounded original eligible range with the key; later arrivals cannot join an exact retry.
      eligibleNoticeIds: Object.freeze(readable?.items.map((item) => item.id) ?? []),
    });
    seenIntent.current = intent;
    seenRecovery.current = null;
    setSeenRecoveryView(null);
    setNoticeConfirmedId(null);
    setSeenConfirmed(false);
    void sendSeenAttempt(intent, false, pageIntent);
  };

  const captureNoticeDeparture = (noticeId: string, destination?: InboxReturnReceipt['source']) => {
    const item = readable?.items.find((candidate) => candidate.id === noticeId);
    if (!item) return;
    const href = noticeDestination(item, destination, detailHref);
    if (href) navigateFromInbox(href, noticeId, destination);
  };

  function rememberOrigin(noticeId: string | null, destination?: InboxReturnReceipt['source']) {
    const read = queryClient.getQueryState<InboxPage>(pageQueryOptions.queryKey);
    if (
      historyKey &&
      active.current &&
      pageIntentRef.current === pageIntent &&
      episodeOwnerCurrent() &&
      !pageQueryFetching(pageIntent) &&
      read?.status === 'success' &&
      read.data?.signedIn &&
      read.data.state === 'ready' &&
      read.data.selection === selection &&
      read.data.kind === kind &&
      read.data.viewer.accountId === viewer.subject &&
      (noticeId === null || read.data.items.some((candidate) => candidate.id === noticeId))
    ) {
      const responseVersion = read.dataUpdateCount;
      const currentLocale = getLocale();
      const row = noticeId === null ? undefined : noticeRow(noticeId);
      const neighbourId =
        row && destination === 'detail' && selection === 'unread' ? unreadNeighbours(row)[0] : undefined;
      let departed = false;
      armInboxReturn(router, {
        ...(neighbourId && { neighbourId }),
        ...(row && { rowTop: row.getBoundingClientRect().top }),
        historyKey,
        selection,
        ...(kind === undefined ? {} : { kind }),
        cursor,
        trail: { position: received.position, history: received.history },
        noticeId,
        ...(destination ? { source: destination } : {}),
        owner: {
          admitDeparture: () => {
            const current = queryClient.getQueryState<InboxPage>(pageQueryOptions.queryKey);
            if (
              departed ||
              !active.current ||
              pageIntentRef.current !== pageIntent ||
              !episodeOwnerCurrent() ||
              getLocale() !== currentLocale ||
              current?.status !== 'success' ||
              current.dataUpdateCount !== responseVersion ||
              !current.data?.signedIn ||
              current.data.state !== 'ready' ||
              current.data.selection !== selection ||
              current.data.kind !== kind ||
              current.data.viewer.accountId !== viewer.subject ||
              (noticeId !== null && !current.data.items.some((candidate) => candidate.id === noticeId))
            )
              return false;
            departed = true;
            return true;
          },
          isCurrent: () =>
            departed &&
            getLocale() === currentLocale &&
            viewer.isCurrent() &&
            inboxViewerCsrfToken(queryClient, viewer) === csrfToken,
        },
      });
    }
  }

  function navigateFromInbox(href: string, noticeId: string | null, destination?: InboxReturnReceipt['source']) {
    rememberOrigin(noticeId, destination);
    void router.navigate({ href });
  }

  const chooseFilters = (nextSelection: InboxSelection, nextKind: InboxKindFilter | undefined) => {
    if (
      !active.current ||
      pageIntentRef.current !== pageIntent ||
      !episodeOwnerCurrent() ||
      pageQueryFetching(pageIntent) ||
      noticeAttempt.current !== null ||
      accessPending.current ||
      pageWaitActive(pageIntent)
    )
      return;
    const first = selectInboxPage(received, nextSelection, nextKind);
    if (first === received) return;
    retireInboxReturn(router);
    setReturnNoticeState(null);
    setReturnNoticeId(null);
    returnDataUpdateCount.current = null;
    void queryClient.cancelQueries({ queryKey: inboxViewerQueryKey(viewer) });
    queryClient.removeQueries({ queryKey: inboxViewerQueryKey(viewer) });
    setPagination(first);
  };

  const markNoticeSeen = (noticeId: string, event: MouseEvent<HTMLButtonElement>) => {
    const item = readable?.items.find((candidate) => candidate.id === noticeId);
    if (
      !active.current ||
      pageIntentRef.current !== pageIntent ||
      !episodeOwnerCurrent() ||
      !inboxViewerCsrfToken(queryClient, viewer) ||
      !page ||
      !item?.unread ||
      noticeAttempt.current !== null ||
      seenIntent.current !== null ||
      marking.current ||
      pageQueryFetching(pageIntent)
    )
      return;
    const attempt = Object.freeze({
      accountId: viewer.subject,
      noticeId: item.id,
      idempotencyKey: ambient.id(),
    });
    noticeAttempt.current = attempt;
    noticeRecovery.current = null;
    setNoticeAttemptView(attempt);
    setNoticeRecoveryView(null);
    setSeenConfirmed(false);
    setNoticeConfirmedId(null);
    void sendNoticeSeenAttempt(attempt, event);
  };

  const retryNoticeSeen = (event: MouseEvent<HTMLButtonElement>) => {
    const attempt = noticeAttempt.current;
    const recovery = noticeRecovery.current;
    if (
      !attempt ||
      !inboxAcknowledgementRetryAllowed(recovery, attempt, ambient.now()) ||
      noticeMarking.current ||
      pageIntentRef.current !== pageIntent ||
      pageQueryFetching(pageIntent) ||
      !episodeOwnerCurrent()
    )
      return;
    void sendNoticeSeenAttempt(attempt, event, true);
  };

  const retryLoadedSeen = () => {
    const intent = seenIntent.current;
    if (
      !intent ||
      !inboxAcknowledgementRetryAllowed(seenRecovery.current, intent.attempt, ambient.now()) ||
      marking.current ||
      pageIntentRef.current !== pageIntent ||
      pageQueryFetching(pageIntent) ||
      !inboxViewerCsrfToken(queryClient, viewer) ||
      !episodeOwnerCurrent()
    )
      return;
    void sendSeenAttempt(intent, true, pageIntent);
  };

  const checkAccess = async () => {
    if (
      !active.current ||
      pageIntentRef.current !== pageIntent ||
      accessPending.current ||
      marking.current ||
      noticeMarking.current ||
      pageQueryFetching(pageIntent) ||
      pageWaitActive(pageIntent) ||
      !episodeOwnerCurrent()
    )
      return;
    accessPending.current = true;
    setCheckingAccess(true);
    setAccessCheck(undefined);
    try {
      // Session freshness alone grants nothing. The unchanged viewer must pass the same bounded page read.
      await retryInboxSession(queryClient);
      if (!active.current || !episodeOwnerCurrent()) return;
      const result = await pageQuery.refetch({ cancelRefetch: false });
      if (active.current && episodeOwnerCurrent())
        setAccessCheck(
          !result.isError && result.data?.signedIn && result.data.state === 'ready' ? 'checked' : 'unavailable',
        );
    } catch {
      if (active.current && episodeOwnerCurrent()) setAccessCheck('unavailable');
    } finally {
      if (active.current && episodeOwnerCurrent()) {
        accessPending.current = false;
        setCheckingAccess(false);
      }
    }
  };

  const visitPage = (target: typeof received) => {
    if (
      target === received ||
      !active.current ||
      pageIntentRef.current !== pageIntent ||
      !episodeOwnerCurrent() ||
      continuation.current ||
      noticeAttempt.current !== null ||
      pageQueryFetching(pageIntent) ||
      pageWaitActive(pageIntent) ||
      accessPending.current
    )
      return;
    retireInboxReturn(router);
    setReturnNoticeState(null);
    setReturnNoticeId(null);
    returnDataUpdateCount.current = null;
    continuation.current = {
      cursor: target.cursor,
      readId: target.readId,
      direction: target.direction ?? 'first',
      focusVersion: focusVersion.current,
    };
    setContinuing(true);
    setContinuationMessage(m.inbox_page_loading());
    if (target.direction === null) {
      // A deliberate restart retires cached pages before the first-page query.
      void queryClient.cancelQueries({ queryKey: inboxViewerQueryKey(viewer) });
      queryClient.removeQueries({ queryKey: inboxViewerQueryKey(viewer) });
    }
    setPagination(target);
  };
  const loadMore = () => {
    if (received.current?.next) visitPage(nextInboxPage(received));
  };
  const loadPrevious = (distance = 1) => visitPage(previousInboxPage(received, distance));
  const startAtFirstPage = (forceRead = false) => visitPage(restartInboxPage(received, forceRead));
  const retryPage = () => {
    if (
      !active.current ||
      pageIntentRef.current !== pageIntent ||
      !episodeOwnerCurrent() ||
      continuation.current ||
      pageQueryFetching(pageIntent) ||
      accessPending.current ||
      pageWaitActive(pageIntent) ||
      (observationRecovery.current?.page && !inboxObservationRetryAllowed(observationRecovery.current, ambient.now()))
    )
      return;
    if (cursor !== undefined || received.direction !== null) {
      continuation.current = {
        cursor,
        readId,
        direction: received.direction ?? 'next',
        focusVersion: focusVersion.current,
      };
      setContinuing(true);
      setContinuationMessage(m.inbox_page_loading());
    }
    setManualRetry(pageIntent);
    void pageQuery.refetch({ cancelRefetch: false }).then((result) => {
      if (!active.current || !episodeOwnerCurrent()) return;
      setManualRetry((current) => (current === pageIntent ? null : current));
      if (
        !observationRecovery.current?.page ||
        result.isError ||
        !result.data?.signedIn ||
        result.data.state !== 'ready'
      )
        return;
      const next = observationRecovery.current.count ? { ...observationRecovery.current, page: false } : null;
      observationRecovery.current = next;
      setObservationRecoveryView(next);
    });
  };
  const failed = pageQuery.isError || operationState !== null;
  const recoveringPageObservation =
    observationRecoveryView?.page === true && (!operationState || transientInboxPageFailure(operationState));
  const showPageFailure = failed && !recoveringPageObservation;
  const following = !!sparse || (!!received.skipped?.length && !received.result);
  const showLatest = !following && cursor !== undefined && !failed && page !== null && returnNoticeState !== 'missing';
  const position = received.position;
  const pageLabel =
    position === null ? m.subject_connections_current_page() : m.subject_connections_page_status({ page: position });
  const recentHistory = received.history.slice(-2);
  const firstVisiblePosition = position === null ? null : position - recentHistory.length;
  const canPage = !following && !!readable && !failed && (!!readable.next || !!cursor || !!received.history.length);
  const navigationBusy =
    continuing || pageQueryFetching(pageIntent) || checkingAccess || pageWaitActive(pageIntent) || observationWaiting;
  const noticeAttemptRowVisible =
    noticeAttemptView !== null && visibleItems.some((item) => item.id === noticeAttemptView.noticeId);
  const findUnconfirmedNotice = () => {
    if (
      !active.current ||
      !episodeOwnerCurrent() ||
      pageIntentRef.current !== pageIntent ||
      !noticeAttemptView ||
      noticeRecovery.current?.attempt !== noticeAttemptView
    )
      return;
    const row = noticeRow(noticeAttemptView.noticeId);
    if (!row) return;
    revealInboxConversation(row);
    const target = row.querySelector<HTMLButtonElement>('[data-inbox-notice-action]:not(:disabled)') ?? row;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
  };
  function emptyPageTitle() {
    const unread = appliedSelection === 'unread';
    if (readable?.next || cursor !== undefined)
      return unread ? m.inbox_triage_no_unread_loaded() : m.inbox_triage_no_loaded();
    if (watching) return unread ? watchCopy.caughtUp : watchCopy.empty;
    if (appliedKind === 'reply') return unread ? m.inbox_triage_no_unread_replies() : m.inbox_triage_no_replies();
    if (appliedKind === 'moderation_decision')
      return unread ? m.inbox_triage_no_unread_moderation() : m.inbox_triage_no_moderation();
    if (appliedKind === 'mention') return unread ? m.inbox_triage_no_unread_mentions() : m.inbox_triage_no_mentions();
    return unread ? m.inbox_triage_no_unread_loaded() : appliedKind ? m.inbox_triage_no_loaded() : m.inbox_empty();
  }
  const failure = showPageFailure ? (
    <section
      id={`${boundaryId}-failure`}
      role="status"
      data-response-status={operationState?.failure.status ?? ''}
      data-response-code={operationState?.failure.code ?? ''}
      data-retry-after={operationState?.failure.retryAfter}
      className="min-w-0 basis-full wrap-anywhere"
    >
      <p className="text-muted-foreground">
        {operationState?.state === 'closed'
          ? m.inbox_closed()
          : operationState?.state === 'preparing'
            ? m.inbox_preparing()
            : operationState?.failure.code === 'invalid_cursor'
              ? m.inbox_invalid_cursor()
              : accessRefused(operationState?.failure)
                ? m.inbox_read_denied()
                : m.inbox_unavailable()}
      </p>
      {cursor !== undefined && readable?.items.length ? (
        <p className="mt-2 text-sm text-muted-foreground">{m.inbox_page_retry_hint()}</p>
      ) : null}
      {waiting ? <p className="mt-2 text-sm text-muted-foreground">{m.settings_retry_wait()}</p> : null}
    </section>
  ) : null;
  const acknowledgementRecovery = (
    <>
      {noticeFailure && noticeAttemptRowVisible ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <p role="status">{m.inbox_seen_unavailable()}</p>
          <Button type="button" variant="outline" className="ui-control" onClick={findUnconfirmedNotice}>
            {m.rwnoticeseen_find()}
          </Button>
        </div>
      ) : null}
      {noticeAttemptView && !noticeAttemptRowVisible ? (
        <section
          role="status"
          data-response-status={noticeFailure?.status ?? ''}
          data-response-code={noticeFailure?.code ?? ''}
          data-retry-after={noticeFailure?.retryAfter}
          aria-busy={noticePendingId === noticeAttemptView.noticeId}
          className="mt-4 space-y-2"
        >
          <p>
            {noticeFailure
              ? acknowledgementFailureMessage(noticeFailure, 'notice')
              : noticePendingId === noticeAttemptView.noticeId
                ? m.inbox_notice_marking_seen()
                : m.inbox_notice_seen_unknown()}
          </p>
          {noticeWaiting ? <p>{m.settings_retry_wait()}</p> : null}
          {noticeFailure ? (
            <Button
              variant="outline"
              className="h-auto min-h-11 min-w-11 max-w-full whitespace-normal wrap-anywhere"
              disabled={
                noticeWaiting ||
                noticeMarking.current ||
                pageQueryFetching(pageIntent) ||
                !csrfToken ||
                !episodeOwnerCurrent()
              }
              onClick={retryNoticeSeen}
            >
              {m.inbox_notice_seen_retry()}
            </Button>
          ) : null}
        </section>
      ) : null}
      {observationRecoveryView?.page ? (
        <section
          role="status"
          data-response-status={observationRecoveryView.failure.status ?? ''}
          data-response-code={observationRecoveryView.failure.code ?? ''}
          data-retry-after={observationRecoveryView.failure.retryAfter}
          className="mt-4 space-y-2"
        >
          <p>{m.inbox_acknowledged_observation_unavailable()}</p>
          <p>{m.inbox_acknowledged_observation_stale()}</p>
          {observationWaiting ? <p>{m.settings_retry_wait()}</p> : null}
          {(!failed || recoveringPageObservation) && !pageSignedOut ? (
            <Button
              variant="outline"
              className="ui-control"
              disabled={observationWaiting || pageQueryFetching(pageIntent) || checkingAccess || !episodeOwnerCurrent()}
              onClick={retryPage}
            >
              {m.rwnoticeseen_reload()}
            </Button>
          ) : null}
        </section>
      ) : null}
      {seenFailure ? (
        <section
          role="status"
          data-response-status={seenFailure.status ?? ''}
          data-response-code={seenFailure.code ?? ''}
          data-retry-after={seenFailure.retryAfter}
          aria-busy={checkingAccess || markingPending}
          className="mt-4 space-y-2"
        >
          <p id={`${boundaryId}-range`} className="text-sm font-medium">
            {m.rwnoticeseen_range()}
          </p>
          <p>{m.inbox_seen_unavailable()}</p>
          <p>{acknowledgementFailureMessage(seenFailure, 'range')}</p>
          {readable && !pageSignedOut ? <p>{m.inbox_seen_readable()}</p> : null}
          {seenWaiting ? <p>{m.settings_retry_wait()}</p> : null}
          <div className="flex flex-wrap items-start gap-3">
            <Button
              variant="outline"
              className="ui-control"
              disabled={
                pageWaitActive(pageIntent) ||
                checkingAccess ||
                markingPending ||
                pageQueryFetching(pageIntent) ||
                !episodeOwnerCurrent()
              }
              onClick={() => void checkAccess()}
            >
              {m.inbox_check_access()}
            </Button>
            {offerSeenRetry ? (
              <fieldset aria-labelledby={`${boundaryId}-range`} className="min-w-0 max-w-full">
                <Button
                  variant="outline"
                  className="h-auto min-h-11 min-w-11 max-w-full whitespace-normal wrap-anywhere"
                  disabled={
                    seenWaiting ||
                    noticeAttempt.current !== null ||
                    markingPending ||
                    checkingAccess ||
                    pageQueryFetching(pageIntent) ||
                    !csrfToken ||
                    !episodeOwnerCurrent()
                  }
                  onClick={retryLoadedSeen}
                >
                  {m.inbox_seen_retry()}
                </Button>
              </fieldset>
            ) : null}
          </div>
          {accessCheck ? (
            <p>{accessCheck === 'checked' ? m.inbox_seen_access_checked() : m.inbox_seen_access_unavailable()}</p>
          ) : null}
        </section>
      ) : null}
    </>
  );

  const inbox = (
    <div className="mx-auto w-full max-w-4xl pb-8">
      <header className="flex min-w-0 items-start justify-between gap-x-3">
        <div className="flex min-h-11 min-w-0 flex-1 flex-wrap items-baseline gap-x-3 pt-1">
          <h1
            id={boundaryId}
            ref={boundary}
            tabIndex={-1}
            className="font-display text-2xl font-semibold tracking-tight wrap-anywhere sm:text-3xl"
          >
            {m.inbox_heading()}
          </h1>
          <InboxUnreadSummary
            receipt={settledPage}
            loadedUnread={loadedUnread}
            refreshOnReturn={
              admittedReturn?.phase === 'arrived' &&
              !!admittedReturn.noticeId &&
              !admittedReturn.markedRead &&
              (!admittedReturn.source || admittedReturn.source === 'detail')
            }
            showPageStatus={triagePage && !hasUnread && !rangeConfirmation && !pageQuery.isFetching}
          />
        </div>
        {!pageSignedOut ? (
          <InboxPreferencesLink ref={settingsLink} onOpen={(href) => navigateFromInbox(href, null, 'settings')} />
        ) : null}
      </header>
      <p role="status" aria-atomic="true" className="sr-only">
        {continuationMessage}
      </p>
      {returnNoticeState === 'found' && !visibleItems.some((item) => item.id === returnNoticeId) ? (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          {m.inbox_return_notice_restored()}
        </p>
      ) : returnNoticeState === 'read' ? (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          {m.inbox_notice_marked_seen()}
        </p>
      ) : returnNoticeState === 'missing' ? (
        <section role="status" className="mt-4 flex min-w-0 flex-wrap items-center gap-3">
          <p className="min-w-0 text-sm text-muted-foreground">{m.inbox_return_notice_missing()}</p>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={pageQueryFetching(pageIntent) || checkingAccess || waiting || !episodeOwnerCurrent()}
            onClick={() => startAtFirstPage(true)}
          >
            {m.inbox_start_first_page()}
          </Button>
        </section>
      ) : null}
      {pageSignedOut ? (
        <>
          {acknowledgementRecovery}
          <div className="mt-6 space-y-3">
            <p role="status" className="text-muted-foreground">
              {m.inbox_read_denied()}
            </p>
            {!seenFailure ? (
              <Button
                variant="outline"
                className="ui-control"
                disabled={checkingAccess || waiting}
                onClick={() => void checkAccess()}
              >
                {m.inbox_check_access()}
              </Button>
            ) : null}
          </div>
        </>
      ) : (
        <>
          {readable || pageQuery.isPending ? (
            <section aria-label={m.inbox_triage_scope()} className="mt-3 min-w-0 space-y-2">
              <ListToolbar
                label={m.inbox_triage_scope()}
                className="gap-x-2 gap-y-1"
                fields={
                  <div className="flex min-w-0 flex-wrap items-center gap-2 sm:me-auto">
                    <ToggleGroup
                      aria-label={m.inbox_triage_filter_group()}
                      variant="outline"
                      spacing={0}
                      className={choiceGroupClass}
                      value={[appliedSelection]}
                      onValueChange={([next]) => {
                        if (next === 'all' || next === 'unread') chooseFilters(next, appliedKind);
                      }}
                    >
                      <ToggleGroupItem
                        value="all"
                        aria-label={m.inbox_triage_filter_all()}
                        aria-disabled={pageQuery.isFetching}
                        className={`${choiceItemClass} min-w-15`}
                      >
                        {m.rw_messages_all()}
                      </ToggleGroupItem>
                      <ToggleGroupItem
                        value="unread"
                        aria-label={m.inbox_triage_filter_unread()}
                        aria-disabled={pageQuery.isFetching}
                        className={`${choiceItemClass} min-w-20`}
                      >
                        {m.rw_messages_unread()}
                      </ToggleGroupItem>
                    </ToggleGroup>
                    <ToggleGroup
                      aria-label={m.inbox_triage_filter_kind()}
                      variant="outline"
                      className={`${choiceGroupClass} flex-wrap gap-1.5`}
                      value={appliedKind ? [appliedKind] : []}
                      onValueChange={([next]) => {
                        if (next === undefined || isInboxKindFilter(next)) chooseFilters(appliedSelection, next);
                      }}
                    >
                      <ToggleGroupItem value="reply" aria-disabled={pageQuery.isFetching} className={choiceItemClass}>
                        {appliedKind === 'reply' ? <X aria-hidden="true" /> : <Reply aria-hidden="true" />}
                        {m.inbox_kind_reply()}
                      </ToggleGroupItem>
                      <ToggleGroupItem
                        value="thread_watch"
                        aria-disabled={pageQuery.isFetching}
                        className={choiceItemClass}
                      >
                        {watching ? <X aria-hidden="true" /> : <Bell aria-hidden="true" />}
                        {watchCopy.filter}
                      </ToggleGroupItem>
                      <ToggleGroupItem value="mention" aria-disabled={pageQuery.isFetching} className={choiceItemClass}>
                        {appliedKind === 'mention' ? <X aria-hidden="true" /> : <AtSign aria-hidden="true" />}
                        {m.inbox_kind_mention()}
                      </ToggleGroupItem>
                      <ToggleGroupItem
                        value="moderation_decision"
                        title={m.settings_notification_moderation_decision()}
                        aria-description={m.settings_notification_moderation_decision()}
                        aria-disabled={pageQuery.isFetching}
                        className={choiceItemClass}
                      >
                        {appliedKind === 'moderation_decision' ? (
                          <X aria-hidden="true" />
                        ) : (
                          <Gavel aria-hidden="true" />
                        )}
                        {m.inbox_triage_filter_moderation()}
                      </ToggleGroupItem>
                      {(
                        [
                          ['answer_change', CircleCheck],
                          ['status_change', ListChecks],
                          ['discussion_view', Bookmark],
                        ] as const
                      ).map(([value, Icon]) => (
                        <ToggleGroupItem
                          key={value}
                          value={value}
                          aria-disabled={pageQuery.isFetching}
                          className={choiceItemClass}
                        >
                          {appliedKind === value ? <X aria-hidden="true" /> : <Icon aria-hidden="true" />}
                          {inboxKindLabel({ kind: value, reportId: null })}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </div>
                }
                actions={
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    {firstWatch ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="ui-control h-auto max-w-full whitespace-normal"
                        disabled={watchBusy}
                        onClick={() => openWatchedReply(firstWatch.id)}
                      >
                        {watchCopy.start} <ArrowRight aria-hidden className="rtl:rotate-180" />
                      </Button>
                    ) : triagePage && selection === 'all' && hasUnread ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="ui-control px-2"
                        disabled={pageQuery.isFetching}
                        onClick={() => jumpUnread()}
                      >
                        <ArrowDown aria-hidden="true" />
                        {m.rwtriage_first()}
                      </Button>
                    ) : null}
                    {markingPending ? (
                      <p role="status" className="px-2 text-sm text-muted-foreground wrap-anywhere">
                        {m.inbox_notice_marking_seen()}
                      </p>
                    ) : admittedMarkSeen &&
                      hasUnread &&
                      !seenFailure &&
                      admittedMarkSeen.through !== markedThrough.current ? (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          aria-describedby={`${boundaryId}-cutoff`}
                          className="h-auto min-h-11 min-w-11 max-w-full px-3 whitespace-normal wrap-anywhere"
                          disabled={
                            noticeAttempt.current !== null ||
                            checkingAccess ||
                            pageQueryFetching(pageIntent) ||
                            !csrfToken ||
                            !episodeOwnerCurrent() ||
                            seenIntent.current !== null
                          }
                          onClick={markLoadedThroughLatest}
                        >
                          {markLabel}
                        </Button>
                        <span
                          id={`${boundaryId}-cutoff`}
                          className="w-full text-sm text-muted-foreground wrap-anywhere sm:w-auto sm:max-w-sm"
                        >
                          {cursor === undefined ? m.inbox_triage_mark_help() : m.inbox_triage_mark_older_help()}
                        </span>
                      </>
                    ) : null}
                  </div>
                }
              />
              {watching && <p className="text-sm text-muted-foreground">{watchCopy.help}</p>}
              {received.history.length > 0 || showLatest ? (
                <div
                  role="group"
                  aria-label={
                    received.history.length > 0 && showLatest
                      ? `${m.inbox_previous_page()}. ${m.inbox_start_first_page()}`
                      : received.history.length > 0
                        ? m.inbox_previous_page()
                        : m.inbox_start_first_page()
                  }
                  className="flex min-w-0 flex-wrap gap-2"
                >
                  {received.history.length > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control"
                      aria-busy={continuing && received.direction === 'previous'}
                      aria-disabled={
                        continuing ||
                        failed ||
                        pageQueryFetching(pageIntent) ||
                        checkingAccess ||
                        pageWaitActive(pageIntent)
                      }
                      onClick={() => loadPrevious()}
                    >
                      {m.inbox_previous_page()}
                    </Button>
                  ) : null}
                  {showLatest ? <span className="self-center text-sm text-muted-foreground">{pageLabel}</span> : null}
                  {showLatest ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control"
                      onClick={() => startAtFirstPage()}
                      disabled={pageQueryFetching(pageIntent) || checkingAccess || waiting}
                    >
                      {m.inbox_start_first_page()}
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {rangeConfirmation ? (
                <p role="status" className="max-w-prose text-sm wrap-anywhere">
                  {rangeConfirmation}
                </p>
              ) : null}
            </section>
          ) : null}
          {acknowledgementRecovery}
          {following || (pageQuery.isPending && !readable) ? (
            <div role="status" className="mt-4 space-y-6 border-t py-5">
              <span className="sr-only">{m.inbox_loading()}</span>
              {[0, 1, 2].map((index) => (
                <div key={index} aria-hidden className="flex gap-3">
                  <Skeleton className="size-7 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-1/4" />
                    <Skeleton className={index === 1 ? 'h-5 w-2/3' : 'h-5 w-1/2'} />
                    <Skeleton className="h-4 w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : readable ? (
            readable.items.length === 0 ? (
              readable.next || (!failed && !pageQuery.isFetching) ? (
                <EmptyState
                  className="mt-6"
                  density="compact"
                  role="status"
                  title={emptyPageTitle()}
                  description={
                    readable.next ? (
                      <>
                        <span>{m.inbox_selection_sparse()}</span> <span>{m.inbox_triage_older_pages()}</span>
                      </>
                    ) : undefined
                  }
                />
              ) : null
            ) : (
              <InboxRows
                listRef={noticeList}
                optionsRef={openOptions}
                closeMute={() => setOpenMute(null)}
                watch={watching ? { open: openWatchedReply, busy: watchBusy } : undefined}
                triage={
                  triagePage && hasUnread && triage?.intent === pageIntent
                    ? { noticeId: triage.noticeId, jump: jumpUnread, busy: pageQuery.isFetching }
                    : undefined
                }
                page={{
                  ...readable,
                  items: visibleItems,
                }}
                content={content}
                groupConversations={readable.viewer.accountId === viewer.subject && episodeOwnerCurrent()}
                onMarkSeen={markNoticeSeen}
                focusableWhilePending={noticeFocus.current?.keyboard === true}
                onRetrySeen={retryNoticeSeen}
                pendingNoticeId={noticePendingId}
                uncertainNoticeId={noticeFailure ? (noticeAttemptView?.noticeId ?? null) : null}
                noticeFailure={noticeFailure}
                noticeWaiting={noticeWaiting}
                noticeRetryBlocked={
                  noticeMarking.current || pageQueryFetching(pageIntent) || !csrfToken || !episodeOwnerCurrent()
                }
                acknowledgementBlocked={
                  noticeAttemptView !== null ||
                  seenIntent.current !== null ||
                  markingPending ||
                  checkingAccess ||
                  pageQueryFetching(pageIntent) ||
                  page === null ||
                  !csrfToken ||
                  !episodeOwnerCurrent()
                }
                confirmedNoticeId={noticeConfirmedId}
                returnNoticeId={returnNoticeId}
                onOpenNotice={captureNoticeDeparture}
                noticeDetailHref={received.current ? detailHref : undefined}
                renderConversationMute={renderConversationMute}
              />
            )
          ) : null}
          {(pageQuery.isFetching && readable && !continuing) ||
          failure ||
          canPage ||
          (failed && showPageFailure && !seenNeedsAccess) ? (
            <div data-inbox-continuation className="mt-4 flex min-w-0 flex-wrap items-center gap-3 border-t pt-4">
              {pageQuery.isFetching && readable && !continuing ? (
                <p role="status" className="text-muted-foreground">
                  {m.inbox_loading()}
                </p>
              ) : null}
              {failure}
              <PageNavigation aria-label={m.inbox_heading()}>
                {canPage && !continuing ? (
                  <>
                    {firstVisiblePosition === null || firstVisiblePosition > 1 ? (
                      <PageButton
                        aria-label={m.subject_connections_page_status({ page: 1 })}
                        aria-disabled={navigationBusy}
                        onClick={() => startAtFirstPage()}
                      >
                        1
                      </PageButton>
                    ) : null}
                    {firstVisiblePosition === null || firstVisiblePosition > 2 ? (
                      <span aria-hidden="true" className="text-muted-foreground">
                        …
                      </span>
                    ) : null}
                    {position !== null
                      ? recentHistory.map((_, i, recent) => {
                          const distance = recent.length - i;
                          const pageNumber = position - distance;
                          return (
                            <PageButton
                              key={pageNumber}
                              direction={distance === 1 ? 'previous' : undefined}
                              aria-label={m.subject_connections_page_status({ page: pageNumber })}
                              aria-disabled={navigationBusy}
                              onClick={() => loadPrevious(distance)}
                            >
                              {pageNumber}
                            </PageButton>
                          );
                        })
                      : null}
                    <PagePosition>{pageLabel}</PagePosition>
                  </>
                ) : null}
                {(failed ? showPageFailure && !seenNeedsAccess : !following && readable?.next) ? (
                  <PageButton
                    direction={failed || continuing ? undefined : 'next'}
                    aria-controls={boundaryId}
                    ref={continuationAction}
                    aria-describedby={failed ? `${boundaryId}-failure` : undefined}
                    aria-busy={continuing}
                    aria-disabled={
                      continuing ||
                      pageQueryFetching(pageIntent) ||
                      checkingAccess ||
                      (failed && pageWaitActive(pageIntent)) ||
                      observationWaiting
                    }
                    onClick={failed ? retryPage : loadMore}
                  >
                    {continuing ? m.inbox_page_loading() : failed ? m.inbox_retry() : m.inbox_next_page()}
                  </PageButton>
                ) : null}
                {showPageFailure && cursor !== undefined ? (
                  <PageButton
                    onClick={() => startAtFirstPage()}
                    disabled={pageQueryFetching(pageIntent) || checkingAccess || waiting}
                  >
                    {m.inbox_start_first_page()}
                  </PageButton>
                ) : null}
              </PageNavigation>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
  return (
    <>
      {inbox}
      {appliedKind === undefined &&
        (typeof additionalNotices === 'function'
          ? additionalNotices((source = 'achievements') => rememberOrigin(null, source))
          : additionalNotices)}
    </>
  );
}
