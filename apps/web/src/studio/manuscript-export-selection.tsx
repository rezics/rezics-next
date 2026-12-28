import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowDownNarrowWide, BookOpen, Download, FileText, Printer } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { SelectionOrder } from './manuscript-selection-order';
import { selectionCopy } from './manuscript-selection-copy';
import { SectionText, words } from './manuscript-section-text';
import { languageName } from '../subject/language';
import { manuscriptCopy } from './manuscript-editor-copy';
import type { EpubProof } from './manuscript-epub';
import { ManuscriptEpubProof } from './manuscript-epub-proof';
import { epubCopy } from './manuscript-epub-copy';
import { ManuscriptProof, fitsProof } from './manuscript-proof';
import { proofCopy } from './manuscript-proof-copy';
import { exportCopy } from './manuscript-export-copy';
import type { ManuscriptExportJob, ManuscriptPreview, ManuscriptReview } from './manuscript-export-job';
import { copyScope, ExportStopped, sectionName, selectManuscript, type ReviewRow } from './manuscript-export-text';

type Props = {
  review: ManuscriptReview;
  locale: Locale;
  job: ManuscriptExportJob;
  busy: boolean;
  onSettings: () => void;
  onReturn: () => void;
  onSelection: (action: Blob | (() => void)) => void;
  onDeliver: (file: ManuscriptPreview, output?: (() => void) | EpubProof) => void;
  children: ReactNode;
};

const size = 6;

function lengthRank(row: ReviewRow) {
  return 'words' in row ? row.words : -1;
}

export function ManuscriptSelection({
  review,
  job,
  locale,
  busy,
  onSettings,
  onReturn,
  onSelection,
  onDeliver,
  children,
}: Props) {
  const { rows, title, outline, chapters } = review;
  const { format, options } = job;
  const copy = exportCopy[locale];
  const [excluded, setExcluded] = useState(new Set<number>());
  const [order, setOrder] = useState<number[]>();
  const [ordering, setOrdering] = useState(false);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [shortest, setShortest] = useState(false);
  const [file, setFile] = useState<ManuscriptPreview>();
  const [output, setOutput] = useState<'text' | 'sample' | 'paper' | 'epub'>('text');
  const [epubTitle, setEpubTitle] = useState(title);
  const [previewPage, setPreviewPage] = useState(1);
  const [problem, setProblem] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const conflict = useRef<HTMLLIElement>(null);
  const selection = useMemo(() => selectManuscript(rows, excluded, order), [rows, excluded, order]);
  const { selected, blocked, older, ranges } = selection;
  const filtered = useMemo(() => {
    const needle = query.trim().normalize().toLocaleLowerCase(locale);
    const matches = rows.filter(
      (row) =>
        (!shortest || ('number' in row && row.number)) &&
        (!needle || sectionName(row, format).normalize().toLocaleLowerCase(locale).includes(needle)),
    );
    if (shortest) matches.sort((a, b) => lengthRank(a) - lengthRank(b));
    return matches;
  }, [format, locale, rows, query, shortest]);
  const start = (page - 1) * size;
  const empty = chapters > 0 && excluded.size === chapters;
  const count = chapters - excluded.size;
  const pager = {
    previous: m.search_window_previous({}, { locale }),
    next: m.search_window_next({}, { locale }),
    page: (page: number) => m.library_window_number({ page }, { locale }),
  };

  useLayoutEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }, [file, ordering]);

  function preview(kind: typeof output) {
    try {
      const ready = job.preview(excluded, order, kind === 'sample' ? 'sample' : 'manuscript');
      if (kind === 'paper' && !fitsProof(ready, selected)) {
        setProblem(proofCopy[locale].limit);
        return;
      }
      if (kind === 'epub' && ready.blob.size > 4 * 1024 * 1024) {
        setProblem(epubCopy[locale].failed);
        return;
      }
      setProblem(undefined);
      setOutput(kind);
      setFile(ready);
      setPreviewPage(1);
    } catch (error) {
      setProblem(error instanceof ExportStopped && error.issue === 'limit' ? copy.limit : copy.unsupported);
    }
  }

  function edit() {
    onReturn();
    setFile(undefined);
  }

  function toggle(number: number) {
    const next = new Set(excluded);
    if (!next.delete(number)) next.add(number);
    if (order) setOrder(next.has(number) ? order.filter((n) => n !== number) : [...order, number]);
    setExcluded(next);
    setProblem(undefined);
  }

  if (ordering)
    return (
      <SelectionOrder
        locale={locale}
        review={review}
        format={format}
        order={order}
        excluded={excluded}
        busy={busy}
        onSelection={onSelection}
        onClear={onReturn}
        onReturn={() => {
          onReturn();
          setOrdering(false);
        }}
        onOrder={(next) => {
          onReturn();
          setProblem(undefined);
          setOrder(next);
        }}
        onApply={(numbers, flat) => {
          const keep = new Set(numbers);
          setExcluded(
            new Set(
              rows.flatMap((row) => ('number' in row && row.number && !keep.has(row.number) ? [row.number] : [])),
            ),
          );
          setOrder(flat ? numbers : undefined);
          setProblem(undefined);
          const first = rows.findIndex((row) => 'number' in row && row.number === numbers[0]);
          setPage(Math.floor(first / size) + 1);
          setQuery('');
          setShortest(false);
          setOrdering(false);
        }}
      >
        {children}
      </SelectionOrder>
    );

  const sample = file?.kind === 'sample';
  const previewLabel = sample ? copy.sample : copy.preview;
  const notices = file && (
    <div className="grid gap-1 text-sm text-muted-foreground">
      <p>{sample ? copy.sampleHelp : copy.format}</p>
      {selected.some((row) => 'media' in row && row.media && (!sample || row.number > 0)) && <p>{copy.media}</p>}
      {older.length > 0 && (
        <p className="text-foreground">
          {m.studio_point_manuscript_newer({}, { locale })}{' '}
          {(older.length === 1 ? m.book_reader_chapter : m.book_contents_chapters)({}, { locale })}&nbsp;
          {older.slice(0, 5).join(', ')}
          {older.length > 5 && '…'}
        </p>
      )}
    </div>
  );

  return (
    <>
      <header className="grid gap-1">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2">
          <h3 ref={heading} tabIndex={-1} className="work-title min-w-0 scroll-mt-36 text-xl outline-none">
            <bdi>{title}</bdi>
          </h3>
          {!file && (
            <Button type="button" className="ui-control" variant="ghost" onClick={onSettings}>
              {copy.settings}
            </Button>
          )}
        </div>
        <p role="status" className="tabular-nums">
          {sample ? copy.sample : copy.selected} · {count} / {chapters}
          {!blocked && !empty && ' · ' + words(file?.words ?? selection.words, locale)}
          {!file && !blocked && !empty && chapters > 0 && ' (' + copy.withOpening + ')'}
        </p>
        {!file && (
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            {selection.subset && !blocked && count > 0
              ? ranges.slice(0, 5).join(', ') + (ranges.length > 5 ? '…' : '')
              : copyScope(options, format)}
            {options.language && ' · ' + (languageName(options.language, locale) ?? options.language)}
            <ResourceIdentifier
              label={m.studio_book_structure_version({}, { locale })}
              value={outline}
              locale={locale}
            />
            {chapters > 0 && (
              <Button type="button" className="ui-control ms-auto" variant="outline" onClick={() => setOrdering(true)}>
                {selectionCopy[locale].action}
              </Button>
            )}
          </div>
        )}
        {order && <p>{selectionCopy[locale].flat}</p>}
      </header>
      {file ? (
        <>
          {output !== 'epub' && notices}
          {output === 'epub' ? (
            <ManuscriptEpubProof
              locale={locale}
              format={format}
              byline={options.byline}
              rows={selected}
              notices={notices}
              title={epubTitle}
              onTitle={(value) => {
                setEpubTitle(value);
                onReturn();
              }}
              busy={busy}
              onEdit={edit}
              onDownload={(proof) => onDeliver(file, proof)}
            >
              {children}
            </ManuscriptEpubProof>
          ) : output === 'paper' ? (
            <ManuscriptProof
              locale={locale}
              format={format}
              byline={options.byline}
              scope={selection.subset ? format.selected + ' · ' + ranges.join(', ') : copyScope(options, format)}
              title={title}
              outline={outline}
              rows={selected}
              busy={busy}
              onEdit={edit}
              onPrint={(print) => onDeliver(file, print)}
            >
              {children}
            </ManuscriptProof>
          ) : (
            <>
              <div className="grid gap-2">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    className="ui-control"
                    aria-disabled={busy}
                    onClick={() => !busy && onDeliver(file)}
                  >
                    <Download aria-hidden />
                    {busy ? manuscriptCopy[locale].confirming : sample ? copy.downloadSample : copy.download}
                  </Button>
                  <Button type="button" className="ui-control" variant="outline" disabled={busy} onClick={edit}>
                    {copy.edit}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {m.thread_portable_format({ format: file.filename, bytes: file.blob.size }, { locale })}
                </p>
                {children}
              </div>
              <section aria-label={previewLabel} className="min-w-0 space-y-2">
                <CataloguePageNavigation
                  page={previewPage}
                  pages={file.pages.length}
                  onPageChange={setPreviewPage}
                  labels={{ ...pager, navigation: previewLabel }}
                />
                <pre
                  key={previewPage}
                  tabIndex={0}
                  dir="auto"
                  className="max-h-[42dvh] overflow-auto border-t py-3 font-serif text-base leading-relaxed whitespace-pre-wrap"
                >
                  {file.pages[previewPage - 1]}
                </pre>
              </section>
            </>
          )}
        </>
      ) : (
        <>
          <div className="grid gap-2">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className="ui-control"
                disabled={!!blocked || empty}
                onClick={() => preview('text')}
              >
                <FileText aria-hidden />
                {copy.preview}
              </Button>
              {chapters > 0 && (
                <Button
                  type="button"
                  className="ui-control"
                  variant="outline"
                  disabled={!!blocked || empty}
                  onClick={() => preview('sample')}
                >
                  {copy.sample}
                </Button>
              )}
              <Button
                type="button"
                className="ui-control"
                variant="outline"
                disabled={!!blocked || empty}
                onClick={() => preview('paper')}
              >
                <Printer aria-hidden />
                {proofCopy[locale].proof}
              </Button>
              {chapters > 0 && (
                <Button
                  type="button"
                  className="ui-control"
                  variant="outline"
                  disabled={!!blocked || empty}
                  onClick={() => preview('epub')}
                >
                  <BookOpen aria-hidden />
                  {epubCopy[locale].proof}
                </Button>
              )}
            </div>
            {!chapters && <p>{copy.empty}</p>}
            {empty && <p role="status">{copy.required}</p>}
            {problem && <p role="alert">{problem}</p>}
            {blocked && (
              <p role="alert">
                <Button
                  type="button"
                  className="ui-control"
                  variant="link"
                  onClick={() => {
                    setQuery('');
                    setShortest(false);
                    setPage(Math.floor(rows.findIndex((row) => row === blocked) / size) + 1);
                    requestAnimationFrame(() => {
                      conflict.current?.querySelector<HTMLElement>('[role="checkbox"]')?.focus();
                      conflict.current?.scrollIntoView({ block: 'nearest' });
                    });
                  }}
                >
                  {m.book_reader_chapter({}, { locale })} {blocked.number}
                </Button>{' '}
                {copy.blocked}
              </p>
            )}
          </div>
          <section aria-label={copy.prepare} className="min-w-0 space-y-2">
            {rows.length > size && (
              <Input
                type="search"
                value={query}
                maxLength={256}
                aria-label={m.book_chapter_search_open({}, { locale })}
                placeholder={m.book_chapter_search_open({}, { locale })}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
              />
            )}
            {chapters > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-x-1">
                <Button
                  type="button"
                  variant={shortest ? 'secondary' : 'ghost'}
                  className="ui-control"
                  aria-pressed={shortest}
                  onClick={() => {
                    setShortest(!shortest);
                    setPage(1);
                  }}
                >
                  <ArrowDownNarrowWide aria-hidden />
                  {copy.shortest}
                </Button>
                {!query && (
                  <Button
                    type="button"
                    className="ui-control"
                    variant="ghost"
                    onClick={() => {
                      setOrder(undefined);
                      setExcluded(
                        excluded.size
                          ? new Set<number>()
                          : new Set(rows.flatMap((row) => ('number' in row && row.number ? [row.number] : []))),
                      );
                      setProblem(undefined);
                    }}
                  >
                    {excluded.size ? copy.all : copy.clear}
                  </Button>
                )}
              </div>
            )}
            <CataloguePageNavigation
              page={page}
              pages={Math.ceil(filtered.length / size)}
              onPageChange={setPage}
              labels={{ ...pager, navigation: copy.prepare }}
            />
            {!filtered.length && <p role="status">{m.search_no_results({}, { locale })}</p>}
            <ol className="divide-y border-y">
              {filtered.slice(start, start + size).map((row, index) =>
                'part' in row ? (
                  <li
                    key={'part-' + (start + index)}
                    className="py-2 font-medium text-muted-foreground"
                    style={{ paddingInlineStart: row.depth * 6 }}
                  >
                    {sectionName(row, format)}
                  </li>
                ) : (
                  <li
                    key={row.number}
                    ref={row === blocked ? conflict : undefined}
                    className="flex min-w-0 items-start"
                  >
                    {row.number > 0 && (
                      <label className="ui-touch-target flex min-h-13 w-11 shrink-0 items-center justify-center">
                        <Checkbox
                          aria-label={copy.include + ' · ' + sectionName(row, format)}
                          checked={!excluded.has(row.number)}
                          onCheckedChange={() => toggle(row.number)}
                        />
                      </label>
                    )}
                    {'issue' in row ? (
                      <div className="min-w-0 py-2">
                        <bdi>{sectionName(row, format)}</bdi>
                        <p className="text-xs text-muted-foreground">{copy[row.issue]}</p>
                      </div>
                    ) : (
                      <SectionText row={row} locale={locale} format={format} />
                    )}
                  </li>
                ),
              )}
            </ol>
          </section>
        </>
      )}
    </>
  );
}
