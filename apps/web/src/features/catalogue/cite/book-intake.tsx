import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowLeft, FolderOpen } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { CataloguePageNavigation } from '../../../search/catalogue-page-navigation';
import type { Author } from './authors';
import { Editor, type Draft } from './editor';
import type { Finder } from './find';
import { currentEditions, openBibliography, type Editions, type FileItem } from './intake';
import { maxCitations, type ReadSource, type Row } from './project';
import { authorNames, needsAuthors } from './render';
import type { Source } from './source';

const pageSize = 8;
type Review = { item: FileItem; result: Editions | 'loading' };

function Summary({ item, locale }: { item: FileItem; locale: Locale }) {
  const o = { locale };
  const number = item.ris && item.isbn ? item.isbn : item.number;
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-muted-foreground tabular-nums">#{item.position}</span>
        <bdi className="text-base font-semibold">{item.title || m.threads_untitled({}, o)}</bdi>
      </div>
      {(item.edition || item.volume || item.publication) && (
        <p className="flex flex-wrap gap-x-3">
          {item.edition && (
            <span>
              {m.bd_list_edition({}, o)} · <bdi>{item.edition}</bdi>
            </span>
          )}
          {item.volume && (
            <span>
              {m.manga_reader_volume({}, o)} · <bdi>{item.volume}</bdi>
            </span>
          )}
          <bdi>{item.publication}</bdi>
        </p>
      )}
      {item.authors && (
        <p>
          {m.feeds_authors({}, o)} · <bdi>{authorNames(item.authors)}</bdi>
        </p>
      )}
      {item.translators && (
        <p>
          {m.literary_edition_compare_translator({}, o)} · <bdi>{authorNames(item.translators)}</bdi>
        </p>
      )}
      {item.ris?.editors && (
        <p>
          {m.cite_intake_editors({}, o)} · <bdi>{item.ris.editors}</bdi>
        </p>
      )}
      {item.ris?.others && (
        <p>
          {m.subject_credit_contributors({}, o)} · <bdi>{item.ris.others}</bdi>
        </p>
      )}
      {item.unsupportedNames && <p className="text-muted-foreground">{m.cite_intake_names({}, o)}</p>}
      <p className="flex flex-wrap gap-x-3 text-muted-foreground">
        <bdi>{item.type}</bdi>
        {number && (
          <span>
            {item.ris && !item.isbn ? 'SN' : 'ISBN'} <bdi>{number}</bdi>
          </span>
        )}
      </p>
    </div>
  );
}

export function BookIntake({
  locale,
  origin,
  rows,
  find,
  read,
  choose,
  draft,
  change,
  save,
  close,
}: {
  locale: Locale;
  origin: string;
  rows: Row[];
  find: Finder;
  read: ReadSource;
  choose: (source: Source) => void;
  draft: Draft | undefined;
  change: (draft: Draft | undefined) => void;
  save: (source: Source, location: string, authors: Author[]) => void;
  close: () => void;
}) {
  const o = { locale };
  const file = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof openBibliography>>>();
  const [status, setStatus] = useState<'loading' | 'invalid'>();
  const [review, setReview] = useState<Review>();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const [added, setAdded] = useState(new Map<number, number>());
  const [returnTo, setReturnTo] = useState<number>();
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    const target =
      (!review && returnTo && list.current?.querySelector<HTMLButtonElement>(`button[data-position="${returnTo}"]`)) ||
      heading.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: target === heading.current ? 'start' : 'center' });
  }, [!!review, !!draft, returnTo]);

  async function open(input: File) {
    setData(undefined);
    setStatus('loading');
    try {
      const parsed = await openBibliography(input);
      setData(parsed);
      setPage(1);
      setFilter('');
      setReturnTo(undefined);
      setAdded(new Map());
      setStatus(undefined);
    } catch {
      setStatus('invalid');
    }
  }
  async function check(item: FileItem) {
    if (!item.isbn) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setReturnTo(item.position);
    setReview({ item, result: 'loading' });
    const result = await currentEditions(item.isbn, find, read, controller.signal).catch(() => 'unavailable' as const);
    if (!controller.signal.aborted) setReview({ item, result });
  }
  const query = filter.trim().toLowerCase();
  const matches =
    data?.items.filter(
      (item) =>
        !query ||
        [
          item.title,
          item.number,
          item.isbn,
          item.publication,
          item.edition,
          item.type,
          item.ris?.editors,
          item.ris?.others,
          item.authors && authorNames(item.authors),
          item.translators && authorNames(item.translators),
        ].some((value) => value?.toLowerCase().includes(query)),
    ) ?? [];
  const title = m.cite_intake_open({}, o);
  const result = review?.result;
  const authors = review?.item.authors;
  return (
    <section className="mx-auto grid max-w-4xl min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold tracking-tight outline-none">
          {title}
        </h2>
        {!draft && (
          <Button
            type="button"
            variant="ghost"
            className="ui-control"
            onClick={() => {
              request.current?.abort();
              if (review) setReview(undefined);
              else close();
            }}
          >
            <ArrowLeft aria-hidden />
            {review
              ? m.atlas_reader_back({}, o)
              : m.cite_bibliography({}, o) + ' (' + rows.length + '/' + maxCitations + ')'}
          </Button>
        )}
      </div>
      {review ? (
        <div className="grid min-w-0 items-start gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-8">
          <div className="min-w-0 space-y-3">
            <p className="text-sm text-muted-foreground">
              <bdi>{data?.name}</bdi>
            </p>
            <Summary item={review.item} locale={locale} />
            {draft?.source &&
              authors &&
              needsAuthors(draft.source) &&
              !draft.authors.length &&
              !rows.some((row) => row.id === draft.id && row.authors) && (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  onClick={() => change({ ...draft, authors })}
                >
                  {m.cite_intake_authors({}, o)}
                </Button>
              )}
          </div>
          <div className="min-w-0 space-y-3 border-t pt-4 md:border-s md:border-t-0 md:ps-6 md:pt-0">
            {draft ? (
              <Editor
                locale={locale}
                origin={origin}
                rows={rows}
                draft={draft}
                change={(location) => change({ ...draft, location })}
                changeAuthors={(authors) => change({ ...draft, authors })}
                save={(source, location, authors) => {
                  save(source, location, authors);
                  setAdded(new Map(added).set(review.item.position, rows.length + 1));
                  setReview(undefined);
                }}
                cancel={() => change(undefined)}
                retry={() => {
                  change(undefined);
                  void check(review.item);
                }}
              />
            ) : result === 'loading' ? (
              <p role="status">{m.cite_checking({}, o)}</p>
            ) : Array.isArray(result) && result.length ? (
              <>
                <h3 className="font-semibold" role="status">
                  {m.literary_edition_choose({}, o)} · {result.length}
                </h3>
                <p className="text-sm text-muted-foreground">{m.cite_intake_compare({}, o)}</p>
                {result.map((source) => (
                  <div key={source.id} className="space-y-2 border-t pt-3">
                    <h4 className="font-semibold">
                      <bdi>{source.title}</bdi>
                    </h4>
                    <p className="whitespace-pre-line text-sm">
                      <bdi>{source.details}</bdi>
                    </p>
                    <Button className="ui-control" type="button" variant="outline" onClick={() => choose(source)}>
                      {m.cite_intake_use({}, o)}
                      <bdi className="font-mono text-xs">
                        {shortenIdentifier(
                          source.id,
                          result.map((other) => other.id),
                        )}
                      </bdi>
                    </Button>
                  </div>
                ))}
              </>
            ) : (
              <>
                <p role="alert" className="text-sm">
                  {result === 'incomplete'
                    ? m.subject_compare_incomplete({}, o)
                    : result === 'unavailable'
                      ? m.cite_unavailable({}, o)
                      : m.cite_intake_none({}, o)}
                </p>
                <Button className="ui-control" type="button" variant="outline" onClick={() => void check(review.item)}>
                  {m.asset_model_retry({}, o)}
                </Button>
              </>
            )}
          </div>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{m.cite_intake_local({}, o)}</p>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <input
              ref={file}
              hidden
              type="file"
              accept=".json,.ris,application/json,application/x-research-info-systems"
              onChange={(event) => {
                const selected = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (selected) void open(selected);
              }}
            />
            <Button
              type="button"
              className="ui-control"
              variant={data ? 'outline' : 'default'}
              onClick={() => file.current?.click()}
              disabled={status === 'loading'}
            >
              <FolderOpen aria-hidden />
              {m.thread_portable_choose({}, o)}
            </Button>
            <span role="status" className="min-w-0 flex-1">
              {status === 'loading'
                ? m.candidate_loading({}, o)
                : data && (
                    <>
                      <bdi>{data.name}</bdi> · {matches.length}/{data.items.length}
                    </>
                  )}
            </span>
          </div>
          {status === 'invalid' && (
            <p role="alert" className="text-sm text-destructive">
              {m.cite_intake_invalid({}, o)}
            </p>
          )}
          {data && (
            <>
              {data.items.length > pageSize && (
                <Input
                  type="search"
                  maxLength={256}
                  autoComplete="off"
                  value={filter}
                  placeholder={m.cite_intake_filter({}, o)}
                  aria-label={m.cite_intake_filter({}, o)}
                  onChange={(event) => {
                    setFilter(event.currentTarget.value);
                    setPage(1);
                  }}
                />
              )}
              {!matches.length && <p role="status">{m.editor_workbench_no_matches({}, o)}</p>}
              <CataloguePageNavigation
                page={page}
                pages={Math.ceil(matches.length / pageSize)}
                onPageChange={setPage}
                labels={{
                  navigation: title,
                  previous: m.av_previous_page({}, o),
                  next: m.av_next_page({}, o),
                  page: (number) => m.search_window_current({ number }, o),
                }}
              />
              <ol ref={list} className="min-w-0 divide-y border-t">
                {matches.slice((page - 1) * pageSize, page * pageSize).map((item) => (
                  <li key={item.position} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0 flex-[1_1_18rem]">
                      <Summary item={item} locale={locale} />
                    </div>
                    {item.isbn ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {added.has(item.position) && (
                          <span role="status" className="text-sm font-medium">
                            {m.package_project_added({}, o)} · #{added.get(item.position)}
                          </span>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          className="ui-control"
                          data-position={item.position}
                          onClick={() => void check(item)}
                        >
                          {m.cite_intake_check({}, o)}
                          <span className="sr-only"> #{item.position}</span>
                        </Button>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {item.book ? m.cite_intake_isbn({}, o) : m.cite_intake_book({}, o)}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            </>
          )}
        </>
      )}
    </section>
  );
}
