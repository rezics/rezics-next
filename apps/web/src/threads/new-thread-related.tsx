import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLinkIcon } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import { realmDiscussionsHref } from '../community/realm-community/discussion-address';
import { hasSubjectAccess } from '../community/realm-community/linked-subject-trail';
import { managedAddress, managedHref, managedQuery, type ManagedFilters } from '../community/realm-community/managed-address';
import { searchManagedDiscussions } from '../community/realm-community/managed-reply-search';
import { publicDiscussionOpen, useOperationAdmission, usePublicDiscussionAdmission } from '../kernel/exposure';
import { viewerExposureLifetime } from '../kernel/viewer-exposure';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { threadTitleCodeUnitLimit } from './authoring-limits';
import { searchBoard } from './board-selection-search';
import { ConversationKind } from './conversation-presentation';
import { canSearchBoardReplies, discussionFilters, discussionSort } from './discussion-filter-values';
import { readRelatedDiscussions, type RelatedDiscussion } from './new-thread-related-read';
import { publicationReturnForPlace } from './publication-return';
import { QuestionStatus } from './question-status';
import { SelectionSearch } from './selection-search';
import { useThreadCreationVisit } from './thread-creation-lifetime';
import { threadLocation } from './thread-href';

// The composer address can include a Subject, even when the title has yet to be written.
const sampleFetch = ((input, init) =>
  globalThis.fetch(input, {
    ...init,
    credentials: 'same-origin',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  })) as typeof fetch;

function normalize(title: string) {
  return title.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
}

function searchableTitle(title: string) {
  return title.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

function matches(rows: RelatedDiscussion[], title: string, subjectIds: readonly string[]) {
  const segmenter =
    typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(getLocale(), { granularity: 'word' }) : null;
  const words = (text: string) => {
    const terms = segmenter
      ? [...segmenter.segment(text)].filter((word) => word.isWordLike).map((word) => word.segment)
      : text.split(' ');
    return new Set(terms.filter((term) => [...term].length > 1));
  };
  const draft = searchableTitle(title);
  const draftWords = words(draft);
  const selected = new Set(subjectIds);
  const longEnough = [...draft].length >= 4;
  const withoutQuestionMark = (text: string) => text.replace(/[?؟]+$/u, '').trimEnd();
  const shortTitle = withoutQuestionMark(title);

  function similarity(candidate: string) {
    if (!longEnough && shortTitle && shortTitle === withoutQuestionMark(candidate)) return 4;
    const text = searchableTitle(candidate);
    if (longEnough && [...text].length >= 4 && (text.includes(draft) || draft.includes(text))) return 4;
    if (draftWords.size < 2) return 0;
    const terms = words(text);
    const overlap = [...draftWords].filter((term) => terms.has(term)).length;
    return overlap >= 2 && overlap * 2 > Math.max(terms.size, draftWords.size) ? 2 : 0;
  }

  const ranked = rows.map((row) => {
    // Exact matches include single characters and symbols. Only looser comparisons discard punctuation.
    const candidate = normalize(row.title);
    const sameTitle = title.length > 0 && title === candidate;
    const similarityScore = sameTitle ? 0 : similarity(candidate);
    const sharedSubject = row.subjectIds.some((id) => selected.has(id));
    const score = (sameTitle ? 6 : similarityScore) + Number(sharedSubject);
    return { row, sameTitle, similarTitle: similarityScore > 0, sharedSubject, score };
  });
  return ranked
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || Number(b.row.status === 'answered') - Number(a.row.status === 'answered'))
    .slice(0, 4);
}

type Comparison = {
  placeId: string;
  title: string;
  subjectIds: readonly string[];
  focusTitle: () => void;
};

type Origin = { suggestTitle: boolean; returnTo: string | undefined; visibility: 'public' | 'protected' | undefined };

/** Only the bound question and its public Realm define this lookup, never a draft or a return address. */
export function PublicRealmQuestions({
  realmId,
  realm,
  subjectId,
  subject,
  focusTitle,
}: {
  realmId: string;
  realm: string;
  subjectId: string;
  subject: string;
  focusTitle: () => void;
}) {
  const visit = useThreadCreationVisit();
  const client = useQueryClient();
  const directory = usePublicDiscussionAdmission(true);
  const readers = viewerExposureLifetime(client);
  const reader = readers.getSnapshot();
  const locale = getLocale();
  if (
    directory !== 'available' ||
    realmId === PAGE_GLOBAL_CONTEXT ||
    reader.state !== 'signed-in' ||
    reader.observation.subject !== visit.lifetime?.accountId
  )
    return null;
  const current = () =>
    visit.isEditable() && reader === readers.getSnapshot() && publicDiscussionOpen(client) && getLocale() === locale;
  const selection = { subjectId, questionsOnly: 'yes' } as const;
  return (
    <SelectionSearch
      key={JSON.stringify([locale, reader.observation.id, realmId, subjectId])}
      viewerId={reader.observation.subject}
      locale={locale}
      scope={{ realm, subject }}
      intent="all"
      placeReturn={managedHref(`/${locale}/realms/${realmId}`, selection)}
      onResume={focusTitle}
      isCurrent={current}
      read={(request) =>
        searchManagedDiscussions({ ...request, data: { ...request.data, realmId, publicRead: true, selection } })
      }
    />
  );
}

export function RelatedDiscussions(props: Comparison & Origin) {
  const visit = useThreadCreationVisit();
  if (!visit.lifetime || props.title.length > threadTitleCodeUnitLimit) return null;
  const title = normalize(props.title);
  const { placeId, visibility } = props;
  const locale = getLocale();
  const returnTo = publicationReturnForPlace(props.returnTo, placeId, locale);
  const placeReturn =
    returnTo ?? (placeId === PAGE_GLOBAL_CONTEXT ? `/${locale}/discussions` : realmDiscussionsHref(locale, placeId));
  const params = new URL(placeReturn, 'https://rezics.invalid').searchParams;
  const search = {
    locale,
    placeReturn,
    viewerId: visit.lifetime.accountId,
    isCurrent: visit.isEditable,
    initialText: props.suggestTitle ? managedQuery(props.title) ?? '' : '',
    onResume: props.focusTitle,
  };
  // Retire the comparison independently of the editable opening and its command key.
  const key = JSON.stringify([locale, placeReturn, visibility, props.title, props.subjectIds]);
  // Only a validated linked directory or managed results page can name an opening Subject.
  const subjectId = params.get('subject');
  const address: ManagedFilters | undefined = managedAddress(params) ?? (subjectId ? { subjectId } : undefined);
  if (address) {
    const { cursor, ...selection } = address;
    return (
      <ManagedComparison
        comparisonKey={key}
        realmId={placeId}
        selection={selection}
        publicRealm={visibility === 'public'}
        search={search}
      />
    );
  }
  const filters = discussionFilters(Object.fromEntries(params));
  const selection = params.has('sort') ? { ...filters, sort: discussionSort(params.get('sort')) } : filters;
  const sample =
    (!!title || !!props.subjectIds.length) &&
    (placeId === PAGE_GLOBAL_CONTEXT || visibility === 'public') &&
    !Object.keys(filters).length &&
    (!props.returnTo || !!returnTo);
  return (
    <div key={key} className="min-w-0 space-y-3">
      <SelectionSearch
        {...search}
        intent={canSearchBoardReplies(filters) ? 'all' : 'openings'}
        scope="place"
        read={(request) => searchBoard({ ...request, data: { ...request.data, placeId, selection } })}
      />
      {sample ? <ComparisonPanel {...props} title={title} /> : null}
    </div>
  );
}

function ManagedComparison({
  comparisonKey,
  realmId,
  selection,
  publicRealm,
  search,
}: {
  comparisonKey: string;
  realmId: string;
  selection: Omit<ManagedFilters, 'cursor'>;
  publicRealm: boolean;
  search: Pick<
    ComponentProps<typeof SelectionSearch>,
    'locale' | 'placeReturn' | 'viewerId' | 'isCurrent' | 'initialText' | 'onResume'
  >;
}) {
  const client = useQueryClient();
  const readers = viewerExposureLifetime(client);
  const operation = 'realm.discussion_search';
  const admission = useOperationAdmission(operation, undefined, true);
  // Choose the route up front. A refusal cannot switch to a broader search or an anonymous sample.
  const publicRead = publicRealm && admission === 'denied';
  const directory = usePublicDiscussionAdmission(publicRead);
  const access = publicRead ? directory : admission;
  const reader = readers.getSnapshot();
  const current = () =>
    search.isCurrent() &&
    reader.state === 'signed-in' &&
    reader.observation.subject === search.viewerId &&
    reader === readers.getSnapshot() &&
    (publicRead
      ? publicDiscussionOpen(client) && !hasSubjectAccess(client, reader.observation, operation)
      : hasSubjectAccess(client, reader.observation, operation));

  if (access === 'unknown') return null;
  if (access !== 'available' || !current())
    return <p className="text-sm text-muted-foreground">{m.rw_discussion_unavailable()}</p>;
  return (
    <SelectionSearch
      key={JSON.stringify([comparisonKey, publicRead, reader.state === 'signed-in' && reader.observation.id])}
      {...search}
      intent={selection.replyStatus === 'no-replies' ? 'openings' : 'all'}
      scope="selection"
      isCurrent={current}
      read={(request) =>
        searchManagedDiscussions({ ...request, data: { ...request.data, realmId, publicRead, selection } })
      }
    />
  );
}

function ComparisonPanel({ placeId, title, subjectIds, focusTitle }: Comparison) {
  const visit = useThreadCreationVisit();
  const hint = useId();
  const newTab = useId();
  const pending = useRef<AbortController | null>(null);
  const [result, setResult] = useState<'idle' | 'loading' | 'failed' | ReturnType<typeof matches>>('idle');
  useLayoutEffect(() => () => pending.current?.abort(), []);

  async function check() {
    if (pending.current || !visit.lifetime || !visit.isEditable()) return;
    const request = new AbortController();
    pending.current = request;
    setResult('loading');
    try {
      const rows = await readRelatedDiscussions({
        data: placeId,
        signal: request.signal,
        headers: { 'x-rezics-reader': visit.lifetime.accountId },
        fetch: sampleFetch,
      });
      if (!request.signal.aborted && visit.isEditable()) setResult(rows ? matches(rows, title, subjectIds) : 'failed');
    } catch {
      if (!request.signal.aborted && visit.isEditable()) setResult('failed');
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }

  function resume() {
    if (!visit.isEditable()) return;
    pending.current?.abort();
    pending.current = null;
    setResult('idle');
    focusTitle();
  }

  return (
    <div className="min-w-0 space-y-2 text-sm">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          aria-describedby={hint}
          aria-disabled={result === 'loading'}
          onClick={check}
        >
          {result === 'failed' ? m.board_directory_retry() : m.thread_related_check()}
        </Button>
        <p id={hint} className="min-w-0 flex-1 basis-64 text-muted-foreground">
          {m.thread_related_hint()}
        </p>
      </div>
      <div role="status" className="empty:hidden">
        {result === 'loading' ? m.candidate_loading() : null}
        {result === 'failed' ? m.rw_discussion_unavailable() : null}
        {Array.isArray(result) ? (result.length ? m.thread_related_results() : m.thread_related_empty()) : null}
      </div>
      {Array.isArray(result) || result === 'failed' ? (
        <p id={newTab} className="text-muted-foreground">
          {m.guide_new_tab()}
        </p>
      ) : null}
      {Array.isArray(result) && result.length > 0 ? (
        <ul className="min-w-0 divide-y">
          {result.map(({ row, sameTitle, similarTitle, sharedSubject }) => (
            <li key={row.id} className="min-w-0">
              <a
                href={threadLocation(getLocale(), row)}
                target="_blank"
                rel="noopener noreferrer"
                aria-describedby={newTab}
                className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-2 gap-y-1 py-2 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <bdi className="min-w-0 font-medium wrap-anywhere text-primary underline underline-offset-4">
                  {row.title}
                </bdi>
                {row.status ? (
                  <QuestionStatus status={row.status} />
                ) : row.question ? (
                  <ConversationKind kind="discussion" question />
                ) : null}
                <span className="flex basis-full flex-wrap gap-x-3 text-xs text-muted-foreground">
                  {sameTitle && <span>{m.thread_related_same_title()}</span>}
                  {similarTitle && <span>{m.thread_related_similar_title()}</span>}
                  {sharedSubject && <span>{m.thread_related_shared_subject()}</span>}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {Array.isArray(result) || result === 'failed' ? (
        <div>
          <a
            href={
              placeId === PAGE_GLOBAL_CONTEXT
                ? `/${getLocale()}/discussions`
                : realmDiscussionsHref(getLocale(), placeId)
            }
            target="_blank"
            rel="noopener noreferrer"
            aria-describedby={newTab}
            className="inline-flex ui-control items-center gap-1 text-primary underline underline-offset-4"
          >
            {m.thread_related_browse()}
            <ExternalLinkIcon aria-hidden="true" className="size-4" />
          </a>
        </div>
      ) : null}
      {result !== 'idle' ? (
        <Button type="button" variant="secondary" className="ui-control" onClick={resume}>
          {m.thread_related_continue()}
        </Button>
      ) : null}
    </div>
  );
}
