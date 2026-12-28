import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { ScrollArea } from '@rezics/ui/shadcn/scroll-area';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { realmPickerQuery } from '../../community/realm-picker';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import { ReviewPageControls, useReviewPage } from '../../threads/review-page';
import { DirectorySearchField } from './work-question-search';
import {
  readWorkCommunities,
  readWorkQuestionDirectory,
  readWorkQuestions,
  type CommunityChoice,
  type WorkQuestionChoice,
} from './work-rating-directory';
import type { WorkRatingVisit } from './work-rating-sources';

export type RatingVisit = WorkRatingVisit & { expectedReader: string | null };
type Page<Row> = { rows: Row[]; next: string | null; incomplete?: boolean };
type Picker<Row> = {
  visit: RatingVisit;
  visible: boolean;
  choose: (row: Row) => void;
};

/** The search, navigation and last chosen row survive a trip into a result. Only the admitted window scrolls. */
function Results<Row>({
  visible,
  read,
  choose,
  title,
  empty,
  id,
  render,
}: {
  visible: boolean;
  read: (cursor: string | null, signal: AbortSignal) => Promise<Page<Row>>;
  choose: (row: Row) => void;
  title: string;
  empty: string;
  id: (row: Row) => string;
  render: (rows: Row[]) => (row: Row) => ReactNode;
}) {
  const { page, ...controls } = useReviewPage(visible, read);
  const list = useRef<HTMLUListElement>(null);
  const last = useRef<HTMLButtonElement>(null);
  const pager = useRef<HTMLDivElement>(null);
  const turning = useRef(false);
  useLayoutEffect(() => {
    if (!visible || controls.pending || !(page || controls.failed)) return;
    const target =
      last.current ??
      (turning.current
        ? controls.failed
          ? pager.current?.querySelector('button')
          : (list.current?.querySelector('button') ?? list.current)
        : null);
    last.current = null;
    turning.current = false;
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    }
  }, [page, visible, controls.pending, controls.failed]);
  const rows = page?.rows ?? [];
  const rowContent = render(rows);
  return (
    <div className="min-w-0 space-y-2">
      {!controls.failed && page && (
        <ScrollArea className="max-h-[clamp(10rem,85dvh-19rem,25rem)] min-w-0 md:max-h-[min(56dvh,30rem)] data-overflow-y-end:mask-b-from-[calc(100%-2rem)] data-overflow-y-start:mask-t-from-[calc(100%-1.5rem)] focus-within:mask-none *:data-[slot=scroll-area-viewport]:max-h-[inherit] *:data-[slot=scroll-area-viewport]:overscroll-contain">
          <ul
            ref={list}
            aria-label={title}
            tabIndex={-1}
            aria-busy={controls.pending}
            data-slot="rating-choices"
            className="min-w-0 divide-y pe-2 outline-none"
          >
            {rows.length === 0 && (
              <li role="status" className="py-2 text-sm text-muted-foreground">
                {page.next
                  ? m.work_rating_directory_next()
                  : page.incomplete
                    ? m.work_rating_directory_partial()
                    : empty}
              </li>
            )}
            {rows.map((row) => (
              <li key={id(row)}>
                <button
                  type="button"
                  className="group flex min-h-12 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-lg px-1 py-3 text-start wrap-anywhere hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  aria-disabled={controls.pending || undefined}
                  onClick={(event) => {
                    if (controls.pending) return;
                    last.current = event.currentTarget;
                    choose(row);
                  }}
                >
                  {rowContent(row)}
                  <ChevronRight
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground rtl:rotate-180"
                  />
                </button>
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}
      {!controls.failed && page?.incomplete && rows.length > 0 && (
        <p className="text-sm text-muted-foreground">{m.work_rating_directory_partial()}</p>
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

function communityQuery(text: string) {
  const exact = realmPickerQuery(text, window.location.origin);
  if (exact && ('realmId' in exact || text.includes('/'))) {
    return { source: 'exact' as const, text: 'realmId' in exact ? exact.realmId : 'r/' + exact.address };
  }
  return { source: 'search' as const, text };
}

export function CommunityPicker({ visit, visible, choose }: Picker<CommunityChoice>) {
  const credential = useSession().csrfToken;
  const [source, changeSource] = useState<Source>('rated');
  const [text, submit] = useState('');
  const { subjectId, expectedReader, domain, locale } = visit;
  const query = text ? communityQuery(text) : { source, text };
  const read = useCallback(
    (cursor: string | null, signal: AbortSignal) =>
      readWorkCommunities({
        ...(credential ? { headers: { 'X-CSRF-Token': credential } } : {}),
        data: { subjectId, expectedReader, locale, domain, source: query.source, text: query.text, cursor },
        signal,
      }),
    [subjectId, locale, domain, query.source, query.text, expectedReader, credential],
  );
  const modes: [Source, string][] = [['rated', m.work_rating_rated()]];
  if (expectedReader !== null) modes.push(['following', m.work_rating_following()], ['mine', m.realms_heading()]);
  const title = text ? m.realm_picker_browse() : modes.find(([key]) => source === key)![1];
  return (
    <div hidden={!visible} className="min-w-0 space-y-2" data-slot="rating-communities">
      <DirectorySearchField label={m.work_rating_lookup()} value={text} submit={submit} />
      {text || modes.length === 1 ? (
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
      ) : (
        <div className="flex flex-wrap gap-1" role="group" aria-label={m.work_rating_source()}>
          {modes.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={source === id}
              className="min-h-9 cursor-pointer rounded-full px-3 text-sm text-muted-foreground hover:bg-muted aria-pressed:bg-muted aria-pressed:font-medium aria-pressed:text-foreground pointer-coarse:min-h-11"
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
        id={(row) => row.id}
        render={(rows) => {
          const peers = identityPeers(
            rows,
            (row) => row.id,
            (row) => [row.name],
          );
          return (group) => {
            const namesakes = peers.get(group.id);
            const address = namesakes || query.source === 'exact' ? group.address : undefined;
            return (
              <span className="min-w-0 space-y-1">
                <span className="block text-base font-semibold leading-snug">
                  <bdi>{group.name}</bdi>
                  {address ? (
                    <bdi dir="ltr" className="ms-2 text-sm font-normal text-muted-foreground">
                      r/{address}
                    </bdi>
                  ) : (
                    namesakes && (
                      <bdi dir="ltr" className="ms-2 text-sm font-normal">
                        {shortenIdentifier(group.id, namesakes)}
                      </bdi>
                    )
                  )}
                  {group.media && (
                    <span className="ms-2 text-sm font-normal text-muted-foreground">{m.work_rating_media()}</span>
                  )}
                </span>
                {group.introduction && group.introduction !== group.name && (
                  <span dir="auto" className="line-clamp-2 text-sm text-muted-foreground">
                    {group.introduction}
                  </span>
                )}
              </span>
            );
          };
        }}
      />
    </div>
  );
}

export function WorkQuestionPicker({
  visit,
  visible,
  choose,
  community,
}: Picker<WorkQuestionChoice> & { community?: CommunityChoice }) {
  const credential = useSession().csrfToken;
  const [prefix, submit] = useState('');
  const { subjectId, expectedReader, locale } = visit;
  const read = useCallback(
    async (cursor: string | null, signal: AbortSignal): Promise<Page<WorkQuestionChoice>> => {
      const request = { ...(credential ? { headers: { 'X-CSRF-Token': credential } } : {}), signal };
      const data = { subjectId, expectedReader, locale, cursor, prefix };
      if (!community) return readWorkQuestionDirectory({ ...request, data });
      const page = await readWorkQuestions({ ...request, data: { ...data, realmId: community.id } });
      return { ...page, rows: page.rows.map((question) => ({ question, community })) };
    },
    [subjectId, expectedReader, locale, community, prefix, credential],
  );
  const number = new Intl.NumberFormat(locale);
  return (
    <div hidden={!visible} data-slot="rating-questions" className="min-w-0 space-y-2">
      {community && <h4 className="font-medium">{m.work_rating_questions()}</h4>}
      <DirectorySearchField label={m.work_rating_prefix()} value={prefix} submit={submit} prefix />
      <Results
        key={prefix}
        title={m.work_rating_questions()}
        read={read}
        visible={visible}
        choose={choose}
        empty={
          prefix
            ? m.work_rating_no_match()
            : community
              ? m.work_rating_questions_empty()
              : m.work_rating_directory_empty()
        }
        id={(row) => row.question.id}
        render={(rows) => {
          const sameTitle = identityPeers(
            rows,
            (row) => row.question.id,
            (row) => [row.question.label, row.community.name],
          );
          const sameGroup = identityPeers(
            rows,
            (row) => row.community.id,
            (row) => [row.community.name],
          );
          const identical = identityPeers(
            rows,
            (row) => row.question.id,
            (row) => [
              row.question.label,
              row.question.meaning,
              row.community.id,
              row.question.scale.min,
              row.question.scale.max,
            ],
          );
          return ({ question, community: group }) => {
            const namesakes = sameGroup.get(group.id);
            const peers = identical.get(question.id);
            const explain = community || sameTitle.has(question.id);
            return (
              <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                <span className="min-w-0 space-y-1">
                  <span className="block text-base font-semibold leading-snug">
                    <bdi>{question.label}</bdi>
                    {peers && (
                      <bdi dir="ltr" className="ms-2 text-sm font-normal">
                        {shortenIdentifier(question.id, peers)}
                      </bdi>
                    )}
                  </span>
                  {!community && (
                    <span className="block text-sm text-muted-foreground">
                      <bdi>{group.name}</bdi>
                      {namesakes && (
                        <bdi dir="ltr" className="ms-2">
                          {group.address ? 'r/' + group.address : shortenIdentifier(group.id, namesakes)}
                        </bdi>
                      )}
                    </span>
                  )}
                  {explain && question.meaning && question.meaning !== question.label && (
                    <span dir="auto" className="block text-sm text-muted-foreground">
                      {question.meaning}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                  {number.format(question.scale.min)}–{number.format(question.scale.max)}
                </span>
              </span>
            );
          };
        }}
      />
    </div>
  );
}
