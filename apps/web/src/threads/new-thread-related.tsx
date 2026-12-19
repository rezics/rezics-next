import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLinkIcon } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { realmDiscussionsHref } from '../community/realm-community/discussion-address';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { threadTitleCodeUnitLimit } from './authoring-limits';
import { ConversationKind } from './conversation-presentation';
import { QuestionStatus } from './question-status';
import { readRelatedDiscussions, type RelatedDiscussion } from './new-thread-related-read';
import { useThreadCreationVisit } from './thread-creation-lifetime';
import { threadLocation } from './thread-href';

// The composer address can include a Subject, even when the title has yet to be written.
const publicFetch = ((input, init) =>
  globalThis.fetch(input, {
    ...init,
    credentials: 'omit',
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

export function RelatedDiscussions(props: Comparison) {
  if (props.title.length > threadTitleCodeUnitLimit) return null;
  const title = normalize(props.title);
  if (!title && !props.subjectIds.length) return null;
  // Editing the comparison inputs retires this read without replacing any part of the draft.
  const key = JSON.stringify([getLocale(), props.placeId, props.title, props.subjectIds]);
  return <ComparisonPanel key={key} {...props} title={title} />;
}

function ComparisonPanel({ placeId, title, subjectIds, focusTitle }: Comparison) {
  const visit = useThreadCreationVisit();
  const hint = useId();
  const newTab = useId();
  const pending = useRef<AbortController | null>(null);
  const [result, setResult] = useState<'idle' | 'loading' | 'failed' | ReturnType<typeof matches>>('idle');
  useLayoutEffect(() => () => pending.current?.abort(), []);

  async function check() {
    if (pending.current || !visit.isEditable()) return;
    const request = new AbortController();
    pending.current = request;
    setResult('loading');
    try {
      const rows = await readRelatedDiscussions({ data: placeId, signal: request.signal, fetch: publicFetch });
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
            href={placeId === PAGE_GLOBAL_CONTEXT ? `/${getLocale()}/discussions` : realmDiscussionsHref(getLocale(), placeId)}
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
        <Button
          type="button"
          variant="secondary"
          className="ui-control"
          onClick={resume}
        >
          {m.thread_related_continue()}
        </Button>
      ) : null}
    </div>
  );
}
