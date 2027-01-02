import { useRouter } from '@tanstack/react-router';
import { compareWorksHref, realmReadingSelection, subjectShelfReturn } from '../../community/realm-reading-return';
import { managedHref } from '../../community/realm-community/managed-address';
import { useOperationAdmission, usePublicDiscussionAdmission } from '../../kernel/exposure';
import { realmChoiceReferences } from '../../community/realm-place';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { questionListReturn } from '../../threads/publication-return';
import { SortOption, SortSelector } from '@rezics/ui/sort-selector';
import { FeedCard } from '@rezics/ui/feed-card';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CircleHelp, ListFilter, Quote, UsersRound } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { useAdmittedWindow } from '../../search/use-admitted-page-trail';
import { subjectCompanionHref } from '../../subject/subject-href';
import { SelectionSearch } from '../../threads/selection-search';
import { subjectSelectionSearch } from '../../threads/subject-selection-search';
import { DiscussionActivity, replyLabel } from '../../threads/discussion-activity';
import { subjectDiscussionSelectionFromParams, subjectReplyStatuses } from '../../threads/subject-discussion-selection';
import { DiscussionUnread } from '../../threads/discussion-unread';
import { useDiscussionRowActions } from '../../threads/discussion-row-actions';
import type { VerificationConfig } from '../../report/contract/contribution-actions';
import { threadCommentsHref, threadLocation } from '../../threads/thread-href';
import { FeedActionBar } from '../feed/action-bar';
import { FeedRows } from '../feed/feed-results';
import { CommunityByline, CommunityPostPreview } from './subject-community-card-view';
import {
  subjectOpeningAnchor,
  subjectPublicationHref,
  subjectQuestionAnchor,
  subjectRepliesAnchor,
} from './subject-community-navigation';
import { CommunityReviewTarget, SubjectCommunityPreview } from './subject-community-preview';
import { SubjectReviewRow } from './subject-review-row';
import { subjectReplyCount } from './subject-community';
import type {
  DiscussionItem,
  DiscussionRealm,
  SubjectCommunityCursor,
  SubjectDiscussionRead,
  SubjectDiscussionView,
} from './subject-discussion-read';
import { subjectCommunityVisitReturn, withSubjectVisitReturn } from './subject-visit-return';
import { ViewHeadingActions } from './view-heading';

const feedAnchor = 'subject-community-feed';
const realmsAnchor = 'subject-community-realms';
const sectionClass = 'min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+2rem)] space-y-3';
const linkClass =
  'w-fit max-w-full wrap-anywhere text-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const destinationClass =
  'inline-flex min-h-11 min-w-0 max-w-full items-center gap-1.5 text-sm font-medium wrap-anywhere text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary focus-visible:outline-2 focus-visible:outline-ring';

function communityWindowHref(address: string, key: SubjectCommunityCursor, cursor: string | null, anchor: string) {
  const url = new URL(address, 'https://rezics.invalid');
  if (cursor) url.searchParams.set(key, cursor);
  else url.searchParams.delete(key);
  return `${url.pathname}${url.search}#${anchor}`;
}

function communitySelectionHref(address: string, key: 'sort' | 'replyStatus', value?: string) {
  const url = new URL(address, 'https://rezics.invalid');
  url.searchParams.delete('communityCursor');
  if (value) url.searchParams.set(key, value);
  else url.searchParams.delete(key);
  return url.pathname + url.search;
}

function CommunityControls({
  address,
  locale,
  selection,
}: {
  address: string;
  locale: string;
  selection: ReturnType<typeof subjectDiscussionSelectionFromParams>;
}) {
  const options = { locale: locale as never };
  const { kind, sort, replyStatus } = selection;
  const labels = {
    newest: m.library_sort_newest({}, options),
    oldest: m.library_sort_oldest({}, options),
    active:
      kind === 'question' ? m.discussion_sort_active({}, options) : m.discussion_sort_active_discussions({}, options),
  };
  const anyStatus = m.board_discussion_any_status({}, options);
  function sortHref(order: keyof typeof labels) {
    if (order === sort) return address;
    return communitySelectionHref(address, 'sort', order === 'newest' ? undefined : order);
  }
  return (
    <>
      <SortSelector label={m.library_sort_by({}, options)} current={labels[sort]}>
        {(['newest', 'oldest', 'active'] as const).map((order) => (
          <SortOption key={order} selected={sort === order} link={<a href={sortHref(order)} />}>
            {labels[order]}
          </SortOption>
        ))}
      </SortSelector>
      <SortSelector
        icon={<ListFilter />}
        label={m.discussion_reply_filter({}, options)}
        current={
          replyStatus === 'answered' ? m.rcm_acceptance({}, options) : replyStatus ? replyLabel(replyStatus) : anyStatus
        }
      >
        {[undefined, ...subjectReplyStatuses].map((status) => (
          <SortOption
            key={status ?? 'any'}
            selected={status === replyStatus}
            link={
              <a href={status === replyStatus ? address : communitySelectionHref(address, 'replyStatus', status)} />
            }
          >
            {status ? replyLabel(status) : anyStatus}
          </SortOption>
        ))}
      </SortSelector>
    </>
  );
}

function globalQuestionsHref(visitHref: string) {
  // Publication place is independent of the Subject-wide feed cursor.
  const url = new URL(visitHref, 'https://rezics.invalid');
  url.searchParams.delete('realm');
  url.searchParams.delete('placeReturn');
  return `${url.pathname}${url.search}`;
}

function realmHref(locale: string, realmId: string) {
  return `/${locale}/realms/${encodeURIComponent(realmId)}`;
}

/** A related Realm is a new destination. Its identity and adoption are read again on arrival. */
function ComparisonShelfLink({
  origin,
  locale,
  subject,
  realm,
}: {
  origin: unknown;
  locale: string;
  subject: string;
  realm: string;
}) {
  const href = compareWorksHref(origin, locale, subject, realm);
  if (!href) return null;
  const options = { locale: locale as never };
  return (
    <a className={destinationClass} href={href}>
      {origin === href ? m.rwreading_works({}, options) : m.rwreading_open({}, options)}
    </a>
  );
}

type DiscussionSelection = ReturnType<typeof subjectDiscussionSelectionFromParams>;
type LinkedRealm = Pick<DiscussionRealm, 'id' | 'title' | 'visibility'>;

function useLinkedRealmAccess(hasPublicRealm: boolean) {
  const privateRead = useOperationAdmission('realm.discussion_classifications', undefined, true);
  const publicRead = usePublicDiscussionAdmission(privateRead === 'denied' && hasPublicRealm);
  return (realm: LinkedRealm) =>
    privateRead === 'available' || (realm.visibility === 'public' && publicRead === 'available');
}

// A new Realm selection always starts from the original Subject. No feed cursor or authoring advice travels.
function linkedRealmHref(locale: string, realm: LinkedRealm, subjectId: string, selection: DiscussionSelection) {
  return managedHref(realmHref(locale, realm.id), {
    subjectId,
    sort: selection.sort,
    ...(selection.replyStatus ? { replyStatus: selection.replyStatus } : {}),
    ...(selection.kind === 'question' ? { questionsOnly: 'yes' as const } : {}),
  });
}

function QuestionsInRealm({
  realm,
  locale,
  subjectId,
  selection,
}: {
  realm: LinkedRealm;
  locale: string;
  subjectId: string;
  selection: DiscussionSelection;
}) {
  const canRead = useLinkedRealmAccess(realm.visibility === 'public');
  const options = { locale: locale as never };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {canRead(realm) ? (
        <a className={destinationClass} href={linkedRealmHref(locale, realm, subjectId, selection)}>
          {m.subject_question_linked_in({ realm: realm.title }, options)}
        </a>
      ) : (
        <bdi className="min-w-0 wrap-anywhere">{realm.title}</bdi>
      )}
      <span className="text-muted-foreground">
        {realm.visibility === 'protected' ? m.realm_policy_private({}, options) : m.realm_setup_public({}, options)}
      </span>
    </div>
  );
}

function RelatedRealms({
  realms,
  locale,
  subjectId,
  selection,
  comparison,
  questionsHref,
}: {
  realms: DiscussionRealm[];
  locale: string;
  subjectId: string;
  selection: DiscussionSelection;
  comparison: string | null | undefined;
  questionsHref: (realm: string) => string;
}) {
  const options = { locale: locale as never };
  const references = realmChoiceReferences(
    realms.map(({ id, title, address }) => ({ realmId: id, name: title, address })),
    options.locale,
  );
  const canRead = useLinkedRealmAccess(realms.some((r) => r.visibility === 'public'));
  return (
    <ul className="grid gap-2 @sm:grid-cols-2 @3xl:grid-cols-1">
      {realms.map((realm) => (
        <li
          key={realm.id}
          className="flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-border px-3 py-2"
        >
          <div
            className={
              comparison ? 'flex min-w-0 flex-wrap items-baseline gap-x-2 max-sm:basis-full' : 'min-w-0 space-x-2'
            }
          >
            <a
              className="font-medium wrap-anywhere hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              href={realmHref(locale, realm.id)}
              aria-description={references.get(realm.id)}
            >
              {realm.title}
            </a>
            {realm.official && (
              <span className="text-xs text-muted-foreground">{m.subject_discussion_realm_official({}, options)}</span>
            )}
            <span className="text-xs text-muted-foreground">
              {realm.visibility === 'protected'
                ? m.realm_policy_private({}, options)
                : m.realm_setup_public({}, options)}
            </span>
            {references.has(realm.id) && (
              <bdi className="text-sm text-muted-foreground wrap-anywhere">{references.get(realm.id)}</bdi>
            )}
          </div>
          {comparison && (
            <ComparisonShelfLink origin={comparison} locale={locale} subject={subjectId} realm={realm.id} />
          )}
          <div className="flex min-w-0 flex-wrap items-center gap-x-4">
            {canRead(realm) && (
              <a
                className={destinationClass}
                href={linkedRealmHref(locale, realm, subjectId, selection)}
                aria-label={m.subject_discussion_linked_in({ realm: realm.title }, options)}
                aria-description={references.get(realm.id)}
              >
                {m.subject_discussion_linked({}, options)}
              </a>
            )}
            <a
              className={cn(linkClass, 'inline-flex min-h-11 items-center')}
              href={questionsHref(realm.id)}
              aria-label={m.subject_question_ask_realm({ realm: realm.title }, options)}
              aria-description={references.get(realm.id)}
            >
              {m.subject_question_ask({}, options)}
            </a>
          </div>
        </li>
      ))}
    </ul>
  );
}

function RealmPublicationNotice({
  failure,
  locale,
  onRetry,
}: {
  failure: NonNullable<SubjectDiscussionRead['realmFailure']>;
  locale: string;
  onRetry?: (() => Promise<void>) | undefined;
}) {
  const options = { locale: locale as never };
  const [retrying, setRetrying] = useState(false);
  async function retry() {
    if (!onRetry || retrying) return;
    setRetrying(true);
    try {
      await onRetry();
    } catch {
      // Keep the failed check visible and retryable on the same Questions window.
    } finally {
      setRetrying(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <p role="status" className="min-w-0 wrap-anywhere text-muted-foreground">
        {failure.state === 'denied'
          ? m.subject_question_realm_denied({ realm: failure.title }, options)
          : failure.state === 'unreadable'
            ? m.subject_question_realm_unreadable({}, options)
            : m.subject_question_realm_unavailable({}, options)}
      </p>
      {failure.state === 'unavailable' && onRetry && (
        <Button className="ui-control-sm" type="button" variant="outline" size="sm" disabled={retrying} onClick={retry}>
          {retrying ? m.status_retrying({}, options) : m.subject_section_retry({}, options)}
        </Button>
      )}
    </div>
  );
}

type DiscussionPage =
  | { state: 'ready'; items: readonly unknown[]; next: string | null }
  | { state: 'expired' | 'unavailable' };

function useDiscussionWindow(
  window: DiscussionPage | undefined,
  key: SubjectCommunityCursor,
  address: string,
  locale: string,
  reader: string | null | undefined,
  isCurrent: (() => boolean) | undefined,
) {
  const router = useRouter({ warn: false });
  const scope = new URL(address, 'https://rezics.invalid');
  const current = scope.searchParams.get(key) ?? undefined;
  scope.searchParams.delete('communityCursor');
  scope.searchParams.delete('realmsCursor');
  return useAdmittedWindow(
    JSON.stringify([locale, reader, key, scope.pathname, scope.search]),
    current,
    window?.state === 'ready' ? window.next : null,
    window?.state === 'unavailable' ? 'pending' : window?.state === 'ready' ? 'ready' : 'reset',
    key === 'communityCursor' ? 'subject-discussions' : 'subject-realms',
    isCurrent && router && window?.state === 'ready' && !window.items.length
      ? (target) => {
          if (!isCurrent()) return;
          const location = new URL(router.state.location.publicHref, 'https://rezics.invalid');
          if (location.pathname !== scope.pathname || (location.searchParams.get(key) ?? undefined) !== current) return;
          location.searchParams.set(key, target);
          void router.navigate({
            href: location.pathname + location.search + location.hash,
            replace: true,
            resetScroll: false,
          });
        }
      : undefined,
  );
}

function DiscussionWindow({
  window,
  locale,
  address,
  cursorKey,
  anchor,
  empty,
  section,
  navigation,
  children,
  unavailable,
  onRetry,
}: {
  window: DiscussionPage;
  locale: string;
  address: string;
  cursorKey: SubjectCommunityCursor;
  anchor: string;
  empty: string;
  section: string;
  navigation: ReturnType<typeof useDiscussionWindow>;
  children: ReactNode;
  unavailable: string;
  onRetry?: (() => Promise<void>) | undefined;
}) {
  const options = { locale: locale as never };
  const router = useRouter({ warn: false });
  const scope = new URL(address, 'https://rezics.invalid');
  const current = scope.searchParams.get(cursorKey) ?? undefined;
  const { trail, pending, cycle } = navigation;
  if (pending)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {m.candidate_loading({}, options)}
      </p>
    );
  if (window.state !== 'ready' || cycle) {
    const expired = window.state === 'expired' || cycle;
    return (
      <p role="status" className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
        {expired ? m.subject_discussion_cursor_expired({}, options) : unavailable}
        {expired ? (
          <a className={destinationClass} href={communityWindowHref(address, cursorKey, null, anchor)}>
            {m.subject_discussion_first_page({}, options)}
          </a>
        ) : (
          <button type="button" className={destinationClass} onClick={() => void onRetry?.()}>
            {m.subject_section_retry({}, options)}
          </button>
        )}
      </p>
    );
  }
  const longPage = window.items.length > 6;
  const pager = (footer: boolean) => (
    <VisitedPageNavigation
      current={current}
      offered={window.next}
      section={section}
      locale={locale}
      trail={trail}
      footer={footer}
      href={(target) => communityWindowHref(address, cursorKey, target ?? null, anchor)}
      onMove={({ href, trigger, keyboard }) => {
        if (!router) return false;
        if (keyboard) trigger.closest('section')?.focus({ preventScroll: true });
        void router.navigate({ href });
      }}
    />
  );
  return (
    <>
      {longPage && pager(false)}
      {children}
      {window.items.length === 0 && (
        <p role="status" className="basis-full text-sm text-muted-foreground">
          {window.next
            ? m.subject_discussion_sparse({}, options)
            : current
              ? m.search_recovery_exhausted({}, options)
              : empty}
        </p>
      )}
      {pager(longPage)}
    </>
  );
}

function repliesReturn(address: string, threadId: string) {
  return address.split('#', 1)[0] + '#' + subjectRepliesAnchor(threadId);
}

type RowActions = {
  reader: string | null;
  origin: { key: string; isCurrent(): boolean };
  verification?: VerificationConfig | undefined;
};

function DiscussionRow({
  item,
  activityOrder,
  rowActions,
  authors,
  now,
  locale,
  returnHref,
  rowAnchor,
}: {
  item: DiscussionItem;
  activityOrder: boolean;
  rowActions?: RowActions | undefined;
  authors: SubjectDiscussionRead['authors'];
  now: string;
  locale: string;
  returnHref: string;
  rowAnchor?: string | undefined;
}) {
  const options = { locale: locale as never };
  const controls = useDiscussionRowActions(rowActions);
  if (item.kind === 'quotation') {
    const href = subjectCompanionHref({ id: item.id, label: item.label ?? '' }, locale, 'quotations');
    const returnTo = subjectCommunityVisitReturn(returnHref, locale);
    const destination = returnTo && returnTo.length <= 2048 ? `${href}?${new URLSearchParams({ returnTo })}` : href;
    return (
      <FeedCard
        data-feed-kind="quotation"
        headingLevel={2}
        title={item.label || m.subject_quotation({}, options)}
        href={destination}
        metadata={<span>{m.subject_quotation({}, options)}</span>}
      />
    );
  }
  const { kind, thread, place } = item;
  const href = threadLocation(locale, thread, undefined, undefined, undefined, undefined, undefined, returnHref);
  const repliesId = subjectRepliesAnchor(thread.id);
  const replyReturn = repliesReturn(returnHref, thread.id);
  const repliesHref = threadLocation(
    locale,
    thread,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    replyReturn,
  );
  const author = thread.nativeCard?.author === null ? undefined : authors?.[thread.authorId];
  const watch = thread.actions?.watch;
  // Keep the focused link while renewing the reader’s controls and spoiler consent.
  const actionScope = JSON.stringify([rowActions?.reader, rowActions?.origin.key]);
  const commands = controls?.({
    thread: { id: thread.id, title: thread.title, revisionId: thread.postRevisionId ?? null },
    href,
    verification: thread.postRevisionId && thread.actions?.overflow ? rowActions?.verification : undefined,
    watch: !thread.actions || watch?.state === 'current' || watch?.state === 'sign_in_required',
    questionReply: kind === 'question' && thread.postRevisionId ? thread.actions?.reply : undefined,
  });
  const actions = (
    <FeedActionBar
      locale={locale}
      layout="engagement"
      title={thread.title || m.threads_untitled({}, options)}
      href={href}
      origin={rowActions?.origin}
      signedIn={!!rowActions?.reader}
      replyCount={kind === 'review' ? subjectReplyCount(thread) : undefined}
      reply={{ href: threadCommentsHref(repliesHref), public: true, id: repliesId }}
    >
      {commands?.save}
    </FeedActionBar>
  );
  const kindLabel =
    kind === 'review'
      ? m.conversation_review({}, options)
      : kind === 'question'
        ? m.subject_question({}, options)
        : m.conversation_discussion({}, options);
  const source = (
    <p className="flex min-w-0 flex-wrap items-baseline gap-x-3 text-sm wrap-anywhere text-muted-foreground">
      <span>
        {kindLabel} <span aria-hidden="true">·</span>{' '}
        {place.kind === 'global' ? (
          m.subject_discussion_global({}, options)
        ) : (
          <a className={linkClass} href={realmHref(locale, place.id)}>
            {place.title}
          </a>
        )}
      </span>
      <span>
        {item.source !== 'realm' && m.subject_discussion_source_direct({}, options)}
        {item.source === 'both' && <span aria-hidden="true"> · </span>}
        {item.source !== 'direct' && m.subject_discussion_source_realm({}, options)}
      </span>
    </p>
  );
  if (kind === 'review')
    return (
      <li
        id={rowAnchor}
        className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+2rem)]"
        data-feed-kind={kind}
      >
        <SubjectReviewRow
          menu={commands?.menu}
          source={
            <>
              {source}
              {item.source === 'realm' && <CommunityReviewTarget thread={thread} locale={locale} />}
            </>
          }
          followReader={
            rowActions ? { viewerId: rowActions.reader, isCurrent: rowActions.origin.isCurrent } : undefined
          }
          key={actionScope}
          thread={thread}
          author={author}
          peers={authors}
          href={href}
          locale={locale}
          now={now}
          actions={actions}
          headingLevel={2}
        />
      </li>
    );
  return (
    <FeedCard
      data-feed-kind={kind}
      id={rowAnchor}
      actions={actions}
      menu={commands?.menu}
      primaryLinkDataSlot={kind === 'question' ? 'subject-question' : 'subject-opening'}
      className="scroll-mt-[calc(var(--shell-header-height,4rem)+2rem)] [&>a]:scroll-mt-[calc(var(--shell-header-height,4rem)+2rem)] [&>a:focus]:outline-2 [&>a:focus]:outline-offset-2 [&>a:focus]:outline-ring"
      headingLevel={2}
      title={thread.title || m.threads_untitled({}, options)}
      href={href}
      metadata={
        <>
          {source}
          <DiscussionActivity
            activity={item.activity}
            question={kind === 'question'}
            activityNow={activityOrder ? now : undefined}
            answerInPreview={!!thread.nativeCard?.acceptedAnswer}
            thread={thread}
            subjectReturn={replyReturn}
          />
          {rowActions && (
            <DiscussionUnread
              thread={thread}
              reader={rowActions.reader}
              origin={rowActions.origin}
              subjectReturn={replyReturn}
            />
          )}
          <CommunityByline
            author={author}
            peers={authors}
            licence={thread.licence}
            createdAt={thread.publishedAt ?? thread.createdAt}
            showTime={!activityOrder || !item.activity?.latestReply}
            now={now}
            locale={locale}
          />
        </>
      }
      preview={
        <>
          <CommunityPostPreview
            thread={thread}
            locale={locale}
            now={now}
            key={actionScope}
            href={href}
            hasDiscussionActivity={!!item.activity}
          />
          <SubjectCommunityPreview
            kind="discussion"
            thread={thread}
            locale={locale}
            subjectReturn={item.source === 'realm' ? undefined : returnHref}
            isCurrent={rowActions?.origin.isCurrent}
          />
        </>
      }
    />
  );
}

export function SubjectDiscussionView({
  read,
  rowActions,
  view,
  base,
  visitHref,
  routeHash,
  subjectId,
  selectedRealm,
  locale,
  frame,
  settings,
  onRetry,
}: {
  read: SubjectDiscussionRead;
  rowActions?: RowActions | undefined;
  view: SubjectDiscussionView;
  base: string;
  visitHref: string;
  routeHash?: string | undefined;
  subjectId: string;
  selectedRealm?: string | undefined;
  locale: string;
  frame?: ReactNode;
  settings?: ReactNode;
  onRetry?: (() => Promise<void>) | undefined;
}) {
  const options = { locale: locale as never };
  const questions = view === 'questions';
  const title = questions ? m.subject_questions({}, options) : m.subject_discussion({}, options);
  const feedTitle = questions ? title : m.subject_discussion_feed({}, options);
  const { feed, realms } = read;
  const authoring =
    !selectedRealm || (read.authoring?.kind === 'realm' && read.authoring.id === selectedRealm) ? read.authoring : null;
  const failure =
    read.realmFailure?.state === 'denied' && read.realmFailure.id !== selectedRealm ? undefined : read.realmFailure;
  const questionRealm = authoring?.kind === 'realm' ? authoring : failure?.state === 'denied' ? failure : null;
  const params = new URL(visitHref, 'https://rezics.invalid').searchParams;
  const listing = questions ? questionListReturn(params.get('placeReturn'), selectedRealm, locale) : undefined;
  const selection = subjectDiscussionSelectionFromParams(view, params);
  const { replyStatus } = selection;
  function questionsHref(realm?: string) {
    const search = new URLSearchParams();
    if (params.has('sort')) search.set('sort', selection.sort);
    if (replyStatus) search.set('replyStatus', replyStatus);
    if (realm) search.set('realm', realm);
    return `${base}/questions${search.size ? '?' + search : ''}`;
  }
  const returnHref = `${visitHref}#${feedAnchor}`;
  function openingAnchor(item: DiscussionItem) {
    if (item.kind === 'quotation') return;
    return item.kind === 'question' ? subjectQuestionAnchor(item.thread.id) : subjectOpeningAnchor(item.thread.id);
  }
  function discussionReturn(item: DiscussionItem) {
    const anchor = openingAnchor(item);
    return (anchor && subjectCommunityVisitReturn(visitHref + '#' + anchor, locale)) || returnHref;
  }
  const router = useRouter({ warn: false });
  const origin =
    !questions && !selectedRealm && routeHash === realmsAnchor && router
      ? subjectShelfReturn(
          new URL(router.state.location.publicHref, 'https://rezics.invalid').searchParams.get('via'),
          locale,
          subjectId,
        )
      : undefined;
  const first = realmReadingSelection(origin);
  const comparison = first.node === 'works' && !first.compare ? origin : undefined;
  // The two lists share one URL. Complete the feed first, then advance the directory.
  // A concrete opening, reply or question return must be recovered at the supplied address.
  const anchor = routeHash?.replace(/^#/, '');
  const follow = !anchor || anchor === feedAnchor || anchor === realmsAnchor ? rowActions?.origin.isCurrent : undefined;
  const discussionWindow = useDiscussionWindow(feed, 'communityCursor', visitHref, locale, rowActions?.reader, follow);
  const directoryWindow = useDiscussionWindow(
    realms,
    'realmsCursor',
    visitHref,
    locale,
    rowActions?.reader,
    discussionWindow.pending ? undefined : follow,
  );
  const comparedClubs = useRef<HTMLElement>(null);
  const section = useRef<HTMLElement>(null);
  const [missingFrom, setMissingFrom] = useState<{ visit: string; question: boolean }>();
  useEffect(() => {
    const region = section.current;
    if (!region) return;
    const document = region.ownerDocument;
    const view = document.defaultView;
    let frame: number | undefined;
    // Tabbing back to a long opening can put its title behind the sticky header.
    const reveal = () => {
      if (!view) return;
      const link = document.activeElement;
      if (
        !link?.matches('a[data-content-item-link="subject-question"], a[data-content-item-link="subject-opening"]') ||
        !region.contains(link)
      )
        return;
      const row = link.closest('li');
      const title = row?.querySelector('[data-content-item-slot="title"]');
      if (!row || !title) return;
      if (frame !== undefined) view.cancelAnimationFrame(frame);
      frame = view.requestAnimationFrame(() => {
        if (document.activeElement !== link || !region.contains(link)) return;
        const header = document.querySelector('[data-shell-header]')?.getBoundingClientRect();
        const navigation = document.querySelector('[data-phone-navigation]')?.getBoundingClientRect();
        const top = Math.max(0, header?.bottom ?? 0) + 4;
        const bottom = navigation?.height ? Math.min(view.innerHeight, navigation.top) : view.innerHeight;
        if (link.getBoundingClientRect().top < top || title.getBoundingClientRect().bottom > bottom)
          row.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
      });
    };
    const restore = (event?: HashChangeEvent) => {
      const hash = event || routeHash === undefined ? document.location.hash : '#' + routeHash.replace(/^#/, '');
      if (hash === '#' + feedAnchor || hash === '#' + realmsAnchor) {
        setMissingFrom(undefined);
        const list = hash === '#' + feedAnchor ? region : comparedClubs.current;
        if (!list || (document.activeElement !== document.body && document.activeElement !== list)) return;
        list.focus({ preventScroll: true });
        list.scrollIntoView?.({ block: 'start' });
        return;
      }
      const reply = hash.startsWith('#subject-replies-');
      const question = hash.startsWith('#subject-question-');
      if (
        (!reply && !question && !hash.startsWith('#subject-opening-')) ||
        !subjectCommunityVisitReturn(visitHref + hash, locale)
      ) {
        setMissingFrom(undefined);
        return;
      }
      // Resolve only the matching opener from the current, admitted feed.
      const row = document.getElementById(hash.slice(1));
      const link =
        row && region.contains(row)
          ? reply
            ? row.closest<HTMLAnchorElement>('a[data-slot="community-activity"]')
            : row.querySelector<HTMLAnchorElement>(
                ':scope > a[data-content-item-link="subject-question"], :scope > a[data-content-item-link="subject-opening"], a[data-book-review-return=""]',
              )
          : null;
      setMissingFrom(
        !link && feed.state === 'ready' ? { visit: visitHref, question: question || (reply && questions) } : undefined,
      );
      const active = document.activeElement;
      if (
        active &&
        active !== region &&
        active !== document.body &&
        active !== document.documentElement &&
        active.id !== 'main-content'
      )
        return;
      const target = link ?? region;
      target.focus({ preventScroll: true });
      (link && row ? row : region).scrollIntoView({ block: reply && link ? 'center' : 'start', inline: 'nearest' });
    };
    region.addEventListener('focusin', reveal);
    const returned =
      router &&
      restoreHistoryReturnFocus(
        router,
        'subject-conversation',
        region,
        rowActions?.reader ?? undefined,
        (key) =>
          Array.from(region.querySelectorAll<HTMLElement>('a[href], button[data-history-return-key^="unread-"]')).find(
            (link) => (link.getAttribute('href') ?? link.dataset.historyReturnKey) === key,
          ) ?? region,
      );
    if (!returned) restore();
    reveal();
    view?.addEventListener('hashchange', restore);
    return () => {
      if (frame !== undefined) view?.cancelAnimationFrame(frame);
      region.removeEventListener('focusin', reveal);
      view?.removeEventListener('hashchange', restore);
    };
  }, [feed, visitHref, routeHash, locale, read.now, router, rowActions?.reader, questions]);
  const publishHref = authoring
    ? subjectPublicationHref({
        locale,
        placeId: authoring.id,
        subjectId,
        kind: questions ? 'question' : 'discussion',
        returnTo: listing && authoring.id === (selectedRealm ?? PAGE_GLOBAL_CONTEXT) ? listing : returnHref,
      })
    : undefined;
  return (
    <div className="@container flex min-w-0 flex-col gap-4">
      {frame}
      <div className="space-y-2">
        <ViewHeadingActions
          label={title}
          headingClassName="text-2xl sm:text-4xl"
          order={<CommunityControls address={visitHref} locale={locale} selection={selection} />}
          actions={
            (publishHref || selectedRealm) && (
              <>
                {publishHref && authoring && (
                  <a className={cn(buttonVariants(), 'ui-control')} href={publishHref}>
                    {authoring.kind === 'realm'
                      ? m.subject_question_ask_realm({ realm: authoring.title }, options)
                      : questions
                        ? m.subject_question_ask({}, options)
                        : m.subject_discussion_start({}, options)}
                  </a>
                )}
                {selectedRealm && (
                  <a
                    className={cn(linkClass, 'inline-flex min-h-11 items-center')}
                    href={globalQuestionsHref(visitHref)}
                  >
                    {m.subject_question_ask_global({}, options)}
                  </a>
                )}
              </>
            )
          }
        />
        {listing && (
          <a href={listing} className={destinationClass}>
            {m.thread_question_back_list({}, options)}
          </a>
        )}
        {questions && selectedRealm && !authoring && failure && (
          <RealmPublicationNotice key={visitHref} failure={failure} locale={locale} onRetry={onRetry} />
        )}
        {questions && selectedRealm && questionRealm && (
          <QuestionsInRealm realm={questionRealm} locale={locale} subjectId={subjectId} selection={selection} />
        )}
        {!questions && (
          <nav
            aria-label={m.subject_community_views({}, options)}
            className="flex min-w-0 items-center gap-x-3 @sm:gap-x-5"
          >
            <a className={destinationClass} href={questionsHref()}>
              <CircleHelp aria-hidden="true" className="hidden size-4 shrink-0 @sm:block" />
              {m.subject_questions({}, options)}
            </a>
            <a className={destinationClass} href={`${base}/quotations`}>
              <Quote aria-hidden="true" className="hidden size-4 shrink-0 @sm:block" />
              {m.quotation_title({}, options)}
            </a>
            {realms && (
              <a className={cn(destinationClass, '@3xl:hidden')} href={`#${realmsAnchor}`}>
                <UsersRound aria-hidden="true" className="hidden size-4 shrink-0 @sm:block" />
                {m.subject_discussion_realms({}, options)}
              </a>
            )}
          </nav>
        )}
      </div>
      <div className={cn('grid min-w-0 items-start gap-8', realms && '@3xl:grid-cols-[minmax(0,1fr)_18rem]')}>
        <section
          ref={section}
          id={feedAnchor}
          tabIndex={-1}
          aria-label={feedTitle}
          className={sectionClass}
          onClickCapture={(event) => {
            const link =
              event.target instanceof Element
                ? event.target.closest<HTMLAnchorElement>(
                    'a[data-slot="community-activity"][href], a[data-slot="subject-accepted-answer"][href], a[data-history-return-key][href]',
                  )
                : null;
            if (router && link)
              rememberHistoryReturnFocus(router, 'subject-conversation', event, rowActions?.reader ?? undefined, {
                link,
                key: link.getAttribute('href')!,
              });
          }}
        >
          {selection.kind === 'discussion' && (
            <p className="text-sm text-muted-foreground">{m.subject_discussion_only({}, options)}</p>
          )}
          {feed.state === 'ready' && missingFrom?.visit === visitHref && (
            <p role="status" className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
              {missingFrom.question
                ? m.subject_question_return_missing({}, options)
                : m.subject_discussion_return_missing({}, options)}
              {params.has('communityCursor') && (
                <a
                  className={destinationClass}
                  href={communityWindowHref(visitHref, 'communityCursor', null, feedAnchor)}
                >
                  {m.subject_discussion_first_page({}, options)}
                </a>
              )}
            </p>
          )}
          {feed.state === 'ready' && rowActions && (
            <SelectionSearch
              key={rowActions.origin.key}
              intent={replyStatus === 'no-replies' ? 'openings' : 'replies'}
              subjectReturn={({ threadId, kind }) => {
                const row = feed.items.find((item) => item.kind !== 'quotation' && item.thread.id === threadId);
                if (!row) return returnHref;
                return kind === 'reply' && row.kind !== 'question'
                  ? repliesReturn(visitHref, threadId)
                  : discussionReturn(row);
              }}
              read={subjectSelectionSearch(subjectId, selection)}
              viewerId={rowActions.reader}
              locale={locale}
              isCurrent={rowActions.origin.isCurrent}
            />
          )}
          <DiscussionWindow
            window={feed}
            locale={locale}
            address={visitHref}
            cursorKey="communityCursor"
            anchor={feedAnchor}
            empty={
              replyStatus
                ? m.subject_discussion_status_empty({}, options)
                : questions
                  ? m.subject_questions_empty({}, options)
                  : selection.kind === 'discussion'
                    ? m.board_discussion_search_empty({}, options)
                    : m.subject_discussion_empty({}, options)
            }
            section={feedTitle}
            navigation={discussionWindow}
            unavailable={m.subject_discussion_unavailable({}, options)}
            onRetry={onRetry}
          >
            {feed.state === 'ready' && feed.items.length > 0 && (
              <FeedRows as="ol" key={JSON.stringify([locale, read.now, visitHref])}>
                {feed.items.map((item) => {
                  const anchor = openingAnchor(item);
                  return (
                    <DiscussionRow
                      key={item.kind === 'quotation' ? 'quotation:' + item.id : item.thread.id}
                      item={item}
                      activityOrder={selection.sort === 'active'}
                      authors={read.authors}
                      rowActions={rowActions}
                      now={read.now}
                      locale={locale}
                      rowAnchor={anchor}
                      returnHref={discussionReturn(item)}
                    />
                  );
                })}
              </FeedRows>
            )}
          </DiscussionWindow>
          {replyStatus && (feed.state !== 'ready' || !feed.items.length) && (
            <a className={destinationClass} href={communitySelectionHref(visitHref, 'replyStatus')}>
              {m.subject_discussion_clear_reply({}, options)}
            </a>
          )}
        </section>
        {realms && (
          <section
            id={realmsAnchor}
            ref={comparedClubs}
            tabIndex={-1}
            aria-labelledby="subject-community-realms-heading"
            className={sectionClass}
          >
            <h2 id="subject-community-realms-heading" className="text-lg font-semibold">
              {comparison ? m.rwreading_compare({}, options) : m.subject_discussion_realms({}, options)}
            </h2>
            {comparison &&
              (realms.state !== 'ready' ||
                !realms.items.some((realm) => comparison.startsWith(`/${locale}/realms/${realm.id}?`))) && (
                <a href={comparison} className={destinationClass}>
                  {m.rwreading_works({}, options)}
                </a>
              )}
            <DiscussionWindow
              window={realms}
              locale={locale}
              address={comparison ? withSubjectVisitReturn(visitHref, comparison, locale) : visitHref}
              cursorKey="realmsCursor"
              anchor={realmsAnchor}
              empty={m.subject_discussion_realms_empty({}, options)}
              section={comparison ? m.rwreading_compare({}, options) : m.subject_discussion_realms({}, options)}
              navigation={directoryWindow}
              unavailable={m.subject_discussion_realms_unavailable({}, options)}
              onRetry={onRetry}
            >
              {realms.state === 'ready' && realms.items.length > 0 && (
                <RelatedRealms
                  realms={realms.items}
                  locale={locale}
                  subjectId={subjectId}
                  selection={selection}
                  comparison={comparison}
                  questionsHref={questionsHref}
                />
              )}
            </DiscussionWindow>
            {settings && <div className="min-w-0 wrap-anywhere [&_fieldset]:min-w-0">{settings}</div>}
          </section>
        )}
      </div>
    </div>
  );
}
