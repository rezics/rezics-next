import { ContentItem } from '@rezics/ui/content-item';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useEffect, useRef, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { subjectCompanionHref } from '../../subject/subject-href';
import { threadLocation } from '../../threads/thread-href';
import { FeedRows } from '../feed/feed-results';
import { CommunityNativeByline, CommunityNativePresentation } from './subject-community-card-view';
import { subjectPublicationHref, subjectQuestionAnchor } from './subject-community-navigation';
import { SubjectCommunityPreview } from './subject-community-preview';
import { SubjectReviewRow } from './subject-review-row';
import type {
  DiscussionItem,
  SubjectCommunityCursor,
  SubjectDiscussionRead,
  SubjectDiscussionView,
} from './subject-discussion-read';
import { subjectCommunityVisitReturn } from './subject-visit-return';
import { ViewHeadingActions } from './view-heading';

const feedAnchor = 'subject-community-feed';
const realmsAnchor = 'subject-community-realms';
const sectionClass = 'scroll-mt-[calc(var(--shell-header-height,4rem)+2rem)] space-y-3';
const linkClass =
  'w-fit max-w-full wrap-anywhere text-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const actionClass = cn(
  buttonVariants({ variant: 'outline' }),
  'h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere',
);

function communityWindowHref(address: string, key: SubjectCommunityCursor, cursor: string | null, anchor: string) {
  const url = new URL(address, 'https://rezics.invalid');
  if (cursor) url.searchParams.set(key, cursor);
  else url.searchParams.delete(key);
  return `${url.pathname}${url.search}#${anchor}`;
}

function realmHref(locale: string, realmId: string) {
  return `/${locale}/realms/${encodeURIComponent(realmId)}`;
}

function WindowStatus({
  window,
  locale,
  address,
  cursorKey,
  anchor,
  empty,
  more,
  unavailable,
  onRetry,
}: {
  window: { state: 'ready'; items: readonly unknown[]; next: string | null } | { state: 'expired' | 'unavailable' };
  locale: string;
  address: string;
  cursorKey: SubjectCommunityCursor;
  anchor: string;
  empty: string;
  more: string;
  unavailable: string;
  onRetry?: (() => Promise<void>) | undefined;
}) {
  const options = { locale: locale as never };
  if (window.state !== 'ready') {
    const expired = window.state === 'expired';
    return (
      <p role="status" className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
        {expired ? m.subject_discussion_cursor_expired({}, options) : unavailable}
        {expired ? (
          <a className={linkClass} href={communityWindowHref(address, cursorKey, null, anchor)}>
            {m.subject_discussion_first_page({}, options)}
          </a>
        ) : (
          <button type="button" className={linkClass} onClick={() => void onRetry?.()}>
            {m.subject_section_retry({}, options)}
          </button>
        )}
      </p>
    );
  }
  return (
    <>
      {window.items.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {window.next ? m.subject_discussion_sparse({}, options) : empty}
        </p>
      )}
      {window.next && (
        <a href={communityWindowHref(address, cursorKey, window.next, anchor)} rel="next" className={actionClass}>
          {more}
        </a>
      )}
    </>
  );
}

function DiscussionRow({
  item,
  authors,
  now,
  locale,
  returnHref,
  questionAnchor,
}: {
  item: DiscussionItem;
  authors: SubjectDiscussionRead['authors'];
  now: string;
  locale: string;
  returnHref: string;
  questionAnchor?: string | undefined;
}) {
  const options = { locale: locale as never };
  if (item.kind === 'quotation') {
    const href = subjectCompanionHref({ id: item.id, label: item.label ?? '' }, locale, 'quotations');
    const returnTo = subjectCommunityVisitReturn(returnHref, locale);
    const destination = returnTo && returnTo.length <= 2048 ? `${href}?${new URLSearchParams({ returnTo })}` : href;
    return (
      <ContentItem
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
  const author = authors?.[thread.authorId];
  const kindLabel =
    kind === 'review'
      ? m.conversation_review({}, options)
      : kind === 'question'
        ? m.subject_question({}, options)
        : m.conversation_discussion({}, options);
  const source = (
    <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
      <span>{kindLabel}</span>
      <span aria-hidden="true">·</span>
      {place.kind === 'global' ? (
        m.subject_discussion_global({}, options)
      ) : (
        <a className={linkClass} href={realmHref(locale, place.id)}>
          {place.title}
        </a>
      )}
    </p>
  );
  if (kind === 'review')
    return (
      <li className="min-w-0" data-feed-kind={kind}>
        <SubjectReviewRow
          thread={thread}
          author={author}
          href={href}
          locale={locale}
          now={now}
          details={source}
          actions={null}
          headingLevel={2}
        />
      </li>
    );
  return (
    <ContentItem
      data-feed-kind={kind}
      id={questionAnchor}
      {...(questionAnchor ? { primaryLinkDataSlot: 'subject-question' } : {})}
      className={
        questionAnchor
          ? 'scroll-mt-[calc(var(--shell-header-height,4rem)+2rem)] [&>a:focus]:outline-2 [&>a:focus]:outline-offset-2 [&>a:focus]:outline-ring'
          : undefined
      }
      headingLevel={2}
      title={thread.title || m.threads_untitled({}, options)}
      href={href}
      metadata={
        <>
          {source}
          <CommunityNativeByline author={author} createdAt={thread.createdAt} now={now} locale={locale} />
        </>
      }
      preview={
        <>
          {thread.nativeCard ? (
            <CommunityNativePresentation
              card={thread.nativeCard}
              summary={thread.summary}
              locale={locale}
              now={now}
              href={href}
            />
          ) : (
            thread.summary && <p className="text-sm text-muted-foreground">{thread.summary}</p>
          )}
          <SubjectCommunityPreview kind="discussion" thread={thread} locale={locale} />
        </>
      }
    />
  );
}

export function SubjectDiscussionView({
  read,
  view,
  base,
  visitHref,
  subjectId,
  selectedRealm,
  locale,
  frame,
  settings,
  onRetry,
}: {
  read: SubjectDiscussionRead;
  view: SubjectDiscussionView;
  base: string;
  visitHref: string;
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
  const { authoring, feed, realms } = read;
  const returnHref = `${visitHref}#${feedAnchor}`;
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!questions || !section.current) return;
    const { ownerDocument: document } = section.current;
    const hash = document.location.hash;
    if (!hash.startsWith('#subject-question-') || !subjectCommunityVisitReturn(visitHref + hash, locale)) return;
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement && active.id !== 'main-content')
      return;
    // Resolve only inside the freshly admitted window. A missing question must never focus its neighbour.
    const row = document.getElementById(hash.slice(1));
    const link =
      row && section.current.contains(row)
        ? row.querySelector<HTMLAnchorElement>(':scope > a[data-content-item-link="subject-question"]')
        : null;
    const target = link ?? section.current;
    target.focus({ preventScroll: true });
    (link && row ? row : section.current).scrollIntoView({ block: 'start', inline: 'nearest' });
  }, [questions, visitHref, locale]);
  const publishHref = authoring
    ? subjectPublicationHref({
        locale,
        placeId: authoring.id,
        subjectId,
        kind: questions ? 'question' : 'discussion',
        returnTo: returnHref,
      })
    : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-7">
      {frame}
      <ViewHeadingActions
        label={title}
        actions={
          publishHref && authoring ? (
            <a className={actionClass} href={publishHref}>
              {authoring.kind === 'realm'
                ? m.subject_question_ask_realm({ realm: authoring.title }, options)
                : questions
                  ? m.subject_question_ask({}, options)
                  : m.subject_discussion_start({}, options)}
            </a>
          ) : undefined
        }
      />
      <nav aria-label={m.subject_community_views({}, options)} className="flex flex-wrap gap-x-4 gap-y-2">
        <a className={linkClass} href={`${base}/discussion`} aria-current={!questions ? 'page' : undefined}>
          {m.subject_discussion({}, options)}
        </a>
        <a className={linkClass} href={`${base}/questions`} aria-current={questions ? 'page' : undefined}>
          {m.subject_questions({}, options)}
        </a>
        <a className={linkClass} href={`${base}/quotations`}>
          {m.quotation_title({}, options)}
        </a>
      </nav>
      {selectedRealm && (
        <a className={linkClass} href={`${base}/questions`}>
          {m.subject_question_ask_global({}, options)}
        </a>
      )}
      {realms && (
        <section id={realmsAnchor} aria-labelledby="subject-community-realms-heading" className={sectionClass}>
          <h2 id="subject-community-realms-heading" className="text-lg font-semibold">
            {m.subject_discussion_realms({}, options)}
          </h2>
          {realms.state === 'ready' && realms.items.length > 0 && (
            <ul className="grid gap-2 sm:grid-cols-2">
              {realms.items.map((realm) => (
                <li
                  key={realm.id}
                  className="flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-border px-3 py-2"
                >
                  <div className="min-w-0 space-x-2">
                    <a
                      className="font-medium wrap-anywhere hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      href={realmHref(locale, realm.id)}
                    >
                      {realm.title}
                    </a>
                    {realm.official && (
                      <span className="text-xs text-muted-foreground">
                        {m.subject_discussion_realm_official({}, options)}
                      </span>
                    )}
                  </div>
                  <a
                    className={linkClass}
                    href={`${base}/questions?${new URLSearchParams({ realm: realm.id })}`}
                    aria-label={m.subject_question_ask_realm({ realm: realm.title }, options)}
                  >
                    {m.subject_question_ask({}, options)}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <WindowStatus
            window={realms}
            locale={locale}
            address={visitHref}
            cursorKey="realmsCursor"
            anchor={realmsAnchor}
            empty={m.subject_discussion_realms_empty({}, options)}
            more={m.subject_discussion_realms_more({}, options)}
            unavailable={m.subject_discussion_realms_unavailable({}, options)}
            onRetry={onRetry}
          />
          {settings}
        </section>
      )}
      <section
        ref={section}
        id={feedAnchor}
        tabIndex={questions ? -1 : undefined}
        aria-label={feedTitle}
        className={sectionClass}
      >
        {feed.state === 'ready' && feed.items.length > 0 && (
          <FeedRows as="ol">
            {feed.items.map((item) => {
              const anchor = questions && item.kind === 'question' ? subjectQuestionAnchor(item.thread.id) : undefined;
              return (
                <DiscussionRow
                  key={item.kind === 'quotation' ? item.id : item.thread.id}
                  item={item}
                  authors={read.authors}
                  now={read.now}
                  locale={locale}
                  questionAnchor={anchor}
                  returnHref={anchor ? `${visitHref}#${anchor}` : returnHref}
                />
              );
            })}
          </FeedRows>
        )}
        <WindowStatus
          window={feed}
          locale={locale}
          address={visitHref}
          cursorKey="communityCursor"
          anchor={feedAnchor}
          empty={questions ? m.subject_questions_empty({}, options) : m.subject_discussion_empty({}, options)}
          more={questions ? m.subject_questions_more({}, options) : m.subject_community_more({}, options)}
          unavailable={m.subject_discussion_unavailable({}, options)}
          onRetry={onRetry}
        />
      </section>
    </div>
  );
}
