import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { threadTitleCodeUnitLimit } from '../../threads/authoring-limits';
import { threadLocation } from '../../threads/thread-href';
import { questionCandidatesCopy } from './question-candidates-copy';
import { readPublicQuestionCandidates, type PublicQuestionCandidate } from './question-candidates-read';

type Props = {
  boardId: string;
  title: string;
  topicIds: readonly string[];
  locale: Locale;
  isCurrent: () => boolean;
  focusTitle: () => void;
};

type CandidateState =
  | { kind: 'idle' | 'checking' | 'unavailable' }
  | { kind: 'ready'; candidates: PublicQuestionCandidate[] };

function normalizeTitle(title: string, locale: Locale) {
  return title
    .normalize('NFKC')
    .toLocaleLowerCase(locale)
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

function matchingCandidates(
  candidates: readonly PublicQuestionCandidate[],
  query: string,
  topicIds: readonly string[],
  locale: Locale,
) {
  const topics = new Set(topicIds);
  const exactMatches: PublicQuestionCandidate[] = [];
  const titleMatches: PublicQuestionCandidate[] = [];
  const topicMatches: PublicQuestionCandidate[] = [];
  for (const candidate of candidates) {
    const title = normalizeTitle(candidate.title, locale);
    if (query && title === query) exactMatches.push(candidate);
    else if (query && title.length >= 3 && (title.includes(query) || query.includes(title)))
      titleMatches.push(candidate);
    else if (candidate.subjectIds.some((id) => topics.has(id))) topicMatches.push(candidate);
  }
  return [...exactMatches, ...titleMatches, ...topicMatches].slice(0, 4);
}

export function QuestionCandidates({ title, ...props }: Props) {
  const normalizedTitle = title.length <= threadTitleCodeUnitLimit ? normalizeTitle(title, props.locale) : '';
  const query = normalizedTitle.length >= 3 ? normalizedTitle : '';
  if (!query && !props.topicIds.length) return null;
  return (
    <CandidateCheck
      key={JSON.stringify([props.boardId, props.locale, query, props.topicIds])}
      {...props}
      query={query}
    />
  );
}

function CandidateCheck({
  boardId,
  query,
  topicIds,
  locale,
  isCurrent,
  focusTitle,
}: Omit<Props, 'title'> & { query: string }) {
  const [state, setState] = useState<CandidateState>({ kind: 'idle' });
  const active = useRef<AbortController | null>(null);
  const heading = useId();
  const copy = questionCandidatesCopy[locale];

  useLayoutEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );

  async function check() {
    if (active.current || !isCurrent()) return;
    const request = new AbortController();
    active.current = request;
    setState({ kind: 'checking' });
    let page: PublicQuestionCandidate[] | null = null;
    try {
      page = await readPublicQuestionCandidates({ data: boardId, signal: request.signal });
    } catch {
      // The same explicit check can be repeated after an unavailable read.
    } finally {
      if (active.current === request) active.current = null;
    }
    if (request.signal.aborted || !isCurrent()) return;
    setState(
      page === null
        ? { kind: 'unavailable' }
        : { kind: 'ready', candidates: matchingCandidates(page, query, topicIds, locale) },
    );
  }

  const candidates = state.kind === 'ready' ? state.candidates : [];
  const status =
    state.kind === 'checking'
      ? copy.checking
      : state.kind === 'unavailable'
        ? copy.unavailable
        : state.kind === 'ready'
          ? candidates.length
            ? copy.heading
            : copy.empty
          : null;
  return (
    <div className="min-w-0 space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-disabled={state.kind === 'checking'}
        onClick={() => void check()}
      >
        {copy.check}
      </Button>
      <div role="status" className="text-sm text-muted-foreground">
        {status ? <p id={heading}>{status}</p> : null}
      </div>
      {candidates.length > 0 ? (
        <ul aria-labelledby={heading} className="list-disc space-y-1 ps-5">
          {candidates.map((candidate) => (
            <li key={candidate.id}>
              <a
                className="text-sm text-primary underline underline-offset-4 wrap-anywhere"
                href={threadLocation(locale, candidate)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {candidate.title}
                <span className="sr-only"> — {m.books_catalogue_new_tab({}, { locale })}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {state.kind === 'ready' || state.kind === 'unavailable' ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            if (!isCurrent()) return;
            setState({ kind: 'idle' });
            focusTitle();
          }}
        >
          {copy.continue}
        </Button>
      ) : null}
    </div>
  );
}
