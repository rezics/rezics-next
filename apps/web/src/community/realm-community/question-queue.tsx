import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ChevronDown, CircleHelp } from 'lucide-react';
import { useState, useMemo, type MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { bylineIdentity, timeText } from '../../threads/byline';
import { replyLabel } from '../../threads/discussion-activity';
import { threadLocation } from '../../threads/thread-href';
import { useSparseNavigation, type SparseTurn } from '../../search/use-sparse-navigation';
import { startTrail } from '../../search/visited-pages';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { useClassificationVisit } from './classification-visit';
import { useSubjectTrail } from './linked-subject-trail';
import { managedAddress, managedHref, sharedManagedHref, type ManagedFilters } from './managed-address';
import { readManagedClassifications } from './managed-transport';
import { readPublicDiscussionClassifications } from './public-discussion-transport';

const labels = {
  en: ['Other questions in this list', 'Back to question list', 'No other questions on this page.'],
  de: ['Weitere Fragen in dieser Liste', 'Zurück zur Fragenliste', 'Keine weiteren Fragen auf dieser Seite.'],
  es: ['Otras preguntas de esta lista', 'Volver a la lista de preguntas', 'No hay más preguntas en esta página.'],
  fr: ['Autres questions de cette liste', 'Retour à la liste des questions', 'Aucune autre question sur cette page.'],
  ja: ['この一覧の他の質問', '質問一覧に戻る', 'このページに他の質問はありません。'],
  ko: ['이 목록의 다른 질문', '질문 목록으로 돌아가기', '이 페이지에는 다른 질문이 없습니다.'],
  'zh-Hans': ['此列表中的其他问题', '返回问题列表', '本页没有其他问题。'],
  'zh-Hant': ['此清單中的其他問題', '返回問題清單', '本頁沒有其他問題。'],
} as const;

const link =
  'ui-control inline-flex min-w-0 items-center gap-1.5 rounded-sm text-sm wrap-anywhere underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';

export function QuestionStages({ path, query, answers }: { path: string; query: ManagedFilters; answers: boolean }) {
  const { cursor, ...first } = query;
  const { replyStatus, answerStatus, ...scope } = first;
  if (!query.questionsOnly) {
    const specific = !!(replyStatus || answerStatus);
    const start: ManagedFilters = specific
      ? first
      : answers
        ? { ...scope, answerStatus: 'no-accepted-answer' }
        : { ...scope, replyStatus: 'no-replies' };
    return (
      <a
        href={managedHref(path, { ...start, questionsOnly: 'yes' })}
        data-history-return-key="questions"
        data-discovery-focus="results"
        className={link}
      >
        <CircleHelp aria-hidden className="size-4 shrink-0" />
        {specific
          ? m.board_discussion_questions_only()
          : [m.board_question_heading(), answers ? m.rcm_unaccepted() : m.discussion_no_replies()].join(' · ')}
      </a>
    );
  }

  function stage(key: string, title: string, filter: ManagedFilters) {
    const selected =
      replyStatus === 'answered'
        ? filter.answerStatus === 'accepted'
        : replyStatus === filter.replyStatus && answerStatus === filter.answerStatus;
    return (
      <a
        href={managedHref(path, selected ? query : { ...scope, ...filter })}
        data-history-return-key={'questions-' + key}
        data-discovery-focus="results"
        aria-current={selected ? 'page' : undefined}
        className={
          link +
          ' text-muted-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground aria-[current=page]:underline'
        }
      >
        {title}
      </a>
    );
  }
  return (
    <nav className="flex flex-wrap gap-x-4 gap-y-0.5" aria-label={m.board_question_heading()}>
      {stage('all', m.home_question_all(), {})}
      {answers && stage('open', m.rcm_unaccepted(), { answerStatus: 'no-accepted-answer' })}
      {stage('waiting', m.discussion_no_replies(), { replyStatus: 'no-replies' })}
      {stage('replies', replyLabel('unaccepted', answers), { replyStatus: 'unaccepted' })}
      {answers && stage('answered', m.board_question_answered(), { answerStatus: 'accepted' })}
    </nav>
  );
}

type Context = { origin: string; realmId: string; threadId: string; publicRealm: boolean; isCurrent(): boolean };

export function OtherQuestions(props: Context) {
  const [open, setOpen] = useState(false);
  // The reading header has already checked this return against the published Realm.
  const query = managedAddress(new URL(props.origin, 'https://rezics.invalid').searchParams);
  if (!query?.questionsOnly) return null;
  return (
    <details
      data-slot="other-questions"
      className="group/questions min-w-0 basis-full text-sm"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <NativeDisclosureSummary className={link + ' font-medium'}>
        <ChevronDown aria-hidden className="size-4 shrink-0 group-open/questions:rotate-180" />
        {labels[getLocale()][0]}
      </NativeDisclosureSummary>
      {open && <CurrentQuestions {...props} query={query} />}
    </details>
  );
}

// A reply or an acceptance can move this question out of its original window.
// Read that exact window on demand. Never use the prior row's position as a cursor.
function CurrentQuestions({
  origin,
  realmId,
  threadId,
  publicRealm,
  isCurrent,
  query,
}: Context & { query: ManagedFilters }) {
  const [position, setPosition] = useState<{ owner: string; cursor: string }>();
  const {
    positionOwner,
    result,
    resultCurrent,
    locale,
    loaded,
    router,
    settled,
    enabled,
    current,
    client,
    reader,
    publicRead,
    closed,
    ownerForPath,
  } = useClassificationVisit(realmId, {
    publicRealm,
    isCurrent,
    target: origin,
    position,
    operation: 'realm.discussion_classifications',
    read: ({ subject, locale, signal }, cursor) =>
      readManagedClassifications({
        data: { realmId, subject, locale, ...query, ...(cursor ? { cursor } : {}) },
        signal,
      }),
    readPublic: ({ subject, locale, signal }, cursor) =>
      readPublicDiscussionClassifications({
        data: { realmId, subject, locale, ...query, ...(cursor ? { cursor } : {}) },
        signal,
      }),
  });
  const [, back, empty] = labels[locale];
  const page = enabled && loaded.isSuccess && result?.kind === 'ready' && resultCurrent() ? result.page : undefined;
  const rows = page?.discussions.filter((row) => row.id !== threadId) ?? [];
  const path = origin.split('?')[0]!;
  const selected = position?.owner === positionOwner ? { ...query, cursor: position.cursor } : query;
  // Keep the open thread and its original Back link. Only the expanded queue reads ahead.
  const turn = useMemo<SparseTurn>(() => ({}), [positionOwner]);
  const { pending, cycle } = useSparseNavigation({
    turn,
    cursor: selected.cursor ?? null,
    next: !rows.length ? page?.nextCursor : null,
    replace: (cursor) => {
      if (resultCurrent()) setPosition({ owner: positionOwner, cursor });
    },
  });
  // The page link returns to the original list. Only the matching reader and directory can claim its position.
  const owner = ownerForPath(path);
  const { navigation, resultsPaging } = useSubjectTrail({
    client,
    router,
    reader,
    publicRead,
    owner,
    path,
    address: {},
    page: null,
    managed: page
      ? {
          query: selected,
          start: startTrail(query.cursor),
          nextCursor:
            cycle || (page.nextCursor && turn.target === selected.cursor && turn.skipped?.includes(page.nextCursor))
              ? null
              : page.nextCursor,
        }
      : undefined,
    retired: closed || result?.kind === 'stale' || result?.kind === 'denied',
    current: resultCurrent,
    settled: settled && !pending,
  });
  function guard(event: MouseEvent) {
    if (!isCurrent() || !resultCurrent()) event.preventDefault();
  }
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    guard(event);
    if (event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    event.preventDefault();
    void router.navigate({ href: event.currentTarget.getAttribute('href')! });
  }
  const retry = (
    <Button
      type="button"
      variant="link"
      className="ui-control"
      onClick={() => {
        if (current()) void loaded.refetch();
      }}
    >
      {m.realm_shelf_retry()}
    </Button>
  );
  if (!settled || pending) return <p role="status">{m.realm_shelf_loading()}</p>;
  if (!page || result?.kind !== 'ready')
    return (
      <p role="status">
        {result?.kind === 'stale' ? m.realm_shelf_stale() : m.rcm_denied()}{' '}
        {enabled && result?.kind === 'stale' && selected.cursor && (
          <a className={link} href={sharedManagedHref(path, query)} onClick={follow}>
            {m.realm_shelf_restart()}
          </a>
        )}
        {enabled && (loaded.isError || result?.kind === 'unavailable') && retry}
      </p>
    );
  const status = query.replyStatus
    ? replyLabel(query.replyStatus, page.supportsAnswerStatus)
    : query.answerStatus === 'accepted'
      ? m.board_question_answered()
      : query.answerStatus
        ? m.rcm_unaccepted()
        : m.home_question_all();
  return (
    <div
      ref={navigation.root}
      className="min-w-0 space-y-1 border-s-2 ps-3"
      onClickCapture={guard}
      onAuxClick={guard}
      onContextMenu={guard}
    >
      <div className="flex flex-wrap items-center gap-x-3">
        <a className={link} href={origin + '#discussion-' + threadId} onClick={follow}>
          <ArrowLeft aria-hidden className="size-4" />
          {back}
        </a>
        <span className="text-muted-foreground">
          {m.board_question_heading()} · {status}
        </span>
      </div>
      {page.coverage === 'incomplete' && (
        <p role="status">
          {m.rcm_incomplete()} {retry}
        </p>
      )}
      {rows.length ? (
        <ul className="divide-y">
          {rows.map((row) => (
            <li key={row.id}>
              <a
                className="block min-h-11 rounded-sm py-2 wrap-anywhere hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                onClick={follow}
                href={threadLocation(locale, row, undefined, undefined, undefined, managedHref(path, selected))}
              >
                <bdi className="font-medium">{row.title || m.threads_untitled()}</bdi>
                <span className="block text-muted-foreground">
                  {[
                    bylineIdentity(result.authors?.[row.authorId])?.name,
                    timeText(row.publishedAt, result.now, locale),
                    replyLabel(row.activity.replyStatus, page.supportsAnswerStatus),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        page.coverage === 'current' && <p role="status">{empty}</p>
      )}
      <VisitedPageNavigation
        current={selected.cursor}
        section={labels[locale][0]}
        href={(cursor) =>
          cursor === undefined ? sharedManagedHref(path, query) : managedHref(path, { ...query, cursor })
        }
        {...resultsPaging}
      />
    </div>
  );
}
