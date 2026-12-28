import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { DirectorySearchField, WorkQuestionSearch } from './work-question-search';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { nativeRealms, realmPickerQuery } from '../../community/realm-picker';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import type { RatingQuestion } from '../../ratings/question-contract';
import { ReviewPageControls, useReviewPage } from '../../threads/review-page';
import { readWorkCommunities, readWorkQuestions, type CommunityChoice } from './work-rating-directory';
import type { WorkRatingVisit } from './work-rating-sources';

export type RatingVisit = WorkRatingVisit & { expectedReader: string | null };
type Page<Row> = { rows: Row[]; next: string | null; incomplete?: boolean };
type Picker<Row> = {
  visit: RatingVisit;
  visible: boolean;
  choose: (row: Row) => void;
};

/** A bounded choice list keeps its query and page mounted while inspecting a single result. */
function Results<Row extends { id: string }>({
  visible,
  read,
  choose,
  title,
  empty,
  identity,
  render,
}: {
  visible: boolean;
  read: (cursor: string | null, signal: AbortSignal) => Promise<Page<Row>>;
  choose: (row: Row) => void;
  title: string;
  empty: string;
  identity: (row: Row) => string[];
  render: (row: Row, suffix: string) => ReactNode;
}) {
  const { page, ...controls } = useReviewPage(visible, read);
  const list = useRef<HTMLUListElement>(null);
  const last = useRef<HTMLButtonElement>(null);
  const pager = useRef<HTMLDivElement>(null);
  const turning = useRef(false);
  const previous = useRef(visible);
  useLayoutEffect(() => {
    const returning = visible && !previous.current;
    previous.current = visible;
    if (!visible || controls.pending || !(page || controls.failed)) return;
    const target = returning
      ? last.current
      : turning.current
        ? controls.failed
          ? pager.current?.querySelector('button')
          : (list.current?.querySelector('button') ?? list.current)
        : null;
    turning.current = false;
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    }
  }, [page, visible, controls.pending, controls.failed]);
  const rows = page?.rows ?? [];
  const peers = identityPeers(rows, (row) => row.id, identity);
  return (
    <div className="min-w-0 space-y-2">
      {!controls.failed && page && (
        <ul
          ref={list}
          aria-label={title}
          tabIndex={-1}
          aria-busy={controls.pending}
          className="min-w-0 scroll-mt-28 divide-y outline-none"
        >
          {rows.length === 0 && (
            <li role="status" className="py-2 text-sm text-muted-foreground">
              {page.next ? m.rating_population_empty_page() : page.incomplete ? m.rating_population_concealed() : empty}
            </li>
          )}
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                className="group flex min-h-12 w-full min-w-0 cursor-pointer scroll-my-28 items-center justify-between gap-3 rounded-md px-1 py-3 text-start wrap-anywhere hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring"
                aria-disabled={controls.pending || undefined}
                onClick={(event) => {
                  if (controls.pending) return;
                  last.current = event.currentTarget;
                  choose(row);
                }}
              >
                {render(row, peers.has(row.id) ? ' · ' + shortenIdentifier(row.id, peers.get(row.id)) : '')}
                <ChevronRight
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground rtl:rotate-180"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!controls.failed && page?.incomplete && (rows.length > 0 || page.next) && (
        <p className="text-sm text-muted-foreground">{m.rating_population_concealed()}</p>
      )}
      <div
        ref={pager}
        onClickCapture={() => {
          turning.current = true;
        }}
      >
        <ReviewPageControls {...controls} label={title} />
      </div>
    </div>
  );
}

type Source = 'rated' | 'following' | 'mine';

export function CommunityPicker({ visit, visible, choose }: Picker<CommunityChoice>) {
  const credential = useSession().csrfToken;
  const [source, changeSource] = useState<Source>('rated');
  const [text, submit] = useState('');
  const { subjectId, expectedReader, domain, locale } = visit;
  const read = useCallback(
    async (cursor: string | null, signal: AbortSignal): Promise<Page<CommunityChoice>> => {
      if (text) {
        const exact = realmPickerQuery(text, window.location.origin);
        if (exact && ('realmId' in exact || text.startsWith('r/') || text.includes('/'))) {
          const result = await nativeRealms.find(expectedReader, exact, signal);
          return {
            rows: result ? [{ id: result.realmId, name: result.title, address: result.address }] : [],
            next: null,
          };
        }
      } else if (source === 'mine') {
        const page = await nativeRealms.page(expectedReader, cursor ?? undefined, signal);
        return {
          rows: page.realms.map(({ realmId, title, address }) => ({ id: realmId, name: title, address })),
          next: page.next,
        };
      }
      return readWorkCommunities({
        ...(credential ? { headers: { 'X-CSRF-Token': credential } } : {}),
        data: {
          subjectId,
          expectedReader,
          locale,
          domain,
          source: text ? 'search' : source === 'following' ? 'following' : 'rated',
          text,
          cursor,
        },
        signal,
      });
    },
    [subjectId, locale, domain, source, expectedReader, text, credential],
  );
  const modes: [Source, string][] = [['rated', m.work_rating_rated()]];
  if (expectedReader !== null) modes.push(['following', m.work_rating_following()], ['mine', m.realms_heading()]);
  const title = text ? m.realm_picker_browse() : modes.find(([key]) => source === key)![1];
  return (
    <div hidden={!visible} className="min-w-0 space-y-3" data-slot="rating-communities">
      <p className="text-pretty">{m.work_rating_choose()}</p>
      <DirectorySearchField label={m.work_rating_lookup()} value={text} submit={submit} />
      {text || modes.length === 1 ? (
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
      ) : (
        <div className="flex flex-wrap gap-x-4 border-b" role="group" aria-label={m.work_rating_source()}>
          {modes.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={source === id}
              className="-mb-px min-h-11 cursor-pointer border-b-2 border-transparent text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-foreground aria-pressed:text-foreground"
              onClick={() => changeSource(id)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <Results
        key={JSON.stringify([source, text])}
        title={title}
        read={read}
        visible={visible}
        choose={choose}
        empty={text ? m.work_rating_no_match() : m.work_rating_groups_empty()}
        identity={(group) => [group.name, group.address ?? '']}
        render={(group, suffix) => (
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-medium">
              {group.name}
              {suffix}
            </span>
            {group.address && <span className="text-sm text-muted-foreground">r/{group.address}</span>}
            {group.media && <span className="text-sm text-muted-foreground">{m.work_rating_media()}</span>}
          </span>
        )}
      />
    </div>
  );
}

export function WorkQuestionPicker({ visit, visible, choose, realmId }: Picker<RatingQuestion> & { realmId: string }) {
  const credential = useSession().csrfToken;
  const [prefix, submit] = useState('');
  const { subjectId, expectedReader, locale } = visit;
  const read = useCallback(
    (cursor: string | null, signal: AbortSignal) =>
      readWorkQuestions({
        ...(credential ? { headers: { 'X-CSRF-Token': credential } } : {}),
        data: { subjectId, expectedReader, locale, realmId, cursor, prefix },
        signal,
      }),
    [subjectId, expectedReader, locale, realmId, prefix, credential],
  );
  const number = new Intl.NumberFormat(locale);
  return (
    <div hidden={!visible} data-slot="rating-questions" className="min-w-0 space-y-2">
      <h4 className="font-semibold">{m.work_rating_questions()}</h4>
      <WorkQuestionSearch value={prefix} submit={submit} />
      <Results
        key={prefix}
        title={m.work_rating_questions()}
        read={read}
        visible={visible}
        choose={choose}
        empty={prefix ? m.work_rating_no_match() : m.work_rating_questions_empty()}
        identity={(row) => [row.label, row.meaning ?? row.label, String(row.scale.min), String(row.scale.max)]}
        render={(question, suffix) => (
          <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
            <span className="min-w-0 space-y-1">
              <span className="block font-medium">
                {question.label}
                {suffix}
              </span>
              {question.meaning && question.meaning !== question.label && (
                <span className="block text-sm text-muted-foreground">{question.meaning}</span>
              )}
            </span>
            <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
              {number.format(question.scale.min)}–{number.format(question.scale.max)}
            </span>
          </span>
        )}
      />
    </div>
  );
}
