import { canonicalLanguageKey } from '@rezics/definitions/language';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Progress } from '@rezics/ui/shadcn/progress';
import { Input } from '@rezics/ui/shadcn/input';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { Download, FileText } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { CatalogueLanguageInput } from '../features/catalogue/catalogue-name-fields';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { languageName } from '../subject/language';
import { downloadLocalBlob } from '../shell/local-download';
import { sameHostedViewer, type HostedOwnedBook } from './hosted-contract';
import { releaseCopy } from './hosted-release-preparation-copy';
import { manuscriptCopy } from './manuscript-editor-copy';
import type { ManuscriptBinding } from './manuscript-editor-visit';
import { exportCopy } from './manuscript-export-copy';
import { ManuscriptExportJob, type CopyProgress, type ManuscriptReview } from './manuscript-export-job';
import { copyScope, ExportStopped, sectionName, type ExportIssue, type ExportRow } from './manuscript-export-text';

type Props = { owner: HostedOwnedBook; title: string | undefined; binding: ManuscriptBinding; current: () => boolean };

export function ManuscriptExport(props: Props) {
  const { owner, binding, current } = props;
  const { locale } = binding;
  const copy = exportCopy[locale];
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (owner.item.threadId !== null || !sameHostedViewer(owner.viewer, binding.viewer)) return null;
  return (
    <>
      <ToolbarButton
        ref={trigger}
        label={copy.action}
        title={copy.entry}
        icon={<Download />}
        aria-haspopup="dialog"
        onClick={() => current() && setOpen(true)}
      />
      <ResponsiveDialog
        open={open}
        className="sm:max-w-xl"
        title={copy.entry}
        description={copy.private}
        onOpenChange={setOpen}
        closeLabel={m.editor_workbench_close({}, { locale })}
        finalFocus={() => trigger.current ?? false}
      >
        {open && <ExportVisit key={owner.item.catalogueId + owner.item.headRevisionId} {...props} />}
      </ResponsiveDialog>
    </>
  );
}

const initialProgress: CopyProgress = { phase: 'outline', count: 0 };

function ExportVisit({ owner, title, binding, current }: Props) {
  const { locale } = binding;
  const copy = exportCopy[locale];
  const options = { locale };
  const [byline, setByline] = useState('');
  const [code, setCode] = useState('');
  const [range, setRange] = useState(false);
  const [first, setFirst] = useState('1');
  const [last, setLast] = useState('');
  const [job, setJob] = useState<ManuscriptExportJob>();
  const [progress, setProgress] = useState<CopyProgress>(initialProgress);
  const [review, setReview] = useState<ManuscriptReview>();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<ExportIssue>();
  const [delivery, setDelivery] = useState<'requested' | 'failed'>();
  const request = useRef<AbortController | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const languageHelp = useId();
  const languageInput = useId();
  const language = canonicalLanguageKey(code.trim());
  const invalidLanguage = !!code.trim() && !language;
  const validRange =
    !range ||
    ([first, last].every((value) => /^[1-9]\d*$/u.test(value) && Number.isSafeInteger(Number(value))) &&
      Number(last) >= Number(first));
  const setup = !job && !issue;

  useLayoutEffect(() => () => request.current?.abort(), []);
  const step = setup ? 'setup' : review ? 'review' : busy ? 'preparing' : 'stopped';
  const previous = useRef(step);
  useLayoutEffect(() => {
    if (
      previous.current !== step &&
      (document.activeElement === document.body || anchor.current?.contains(document.activeElement))
    )
      anchor.current?.focus();
    previous.current = step;
  }, [step]);

  function reset() {
    setJob(undefined);
    setProgress(initialProgress);
    setIssue(undefined);
    setReview(undefined);
    setDelivery(undefined);
  }

  async function run(attempt: ManuscriptExportJob, ready?: ManuscriptReview) {
    if (!current() || request.current) return;
    const operation = new AbortController();
    const { signal } = operation;
    request.current = operation;
    setJob(attempt);
    setBusy(true);
    setIssue(undefined);
    setDelivery(undefined);
    try {
      if (ready) {
        await attempt.verify(signal);
        if (signal.aborted || !current()) return;
        try {
          if (!('download' in HTMLAnchorElement.prototype)) throw new Error();
          downloadLocalBlob(ready.file.blob, ready.file.filename);
          setDelivery('requested');
        } catch {
          setDelivery('failed');
        }
      } else {
        const result = await attempt.prepare(signal, setProgress);
        if (!signal.aborted && current() && result) setReview(result);
      }
    } catch (error) {
      if (signal.aborted || !current()) return;
      const problem = error instanceof ExportStopped ? error.issue : 'unavailable';
      setIssue(problem);
      if (problem !== 'unavailable') {
        setJob(undefined);
        setReview(undefined);
        if (problem === 'denied') setProgress(initialProgress);
      }
    } finally {
      if (request.current === operation) {
        request.current = null;
        if (!signal.aborted && current()) setBusy(false);
      }
    }
  }

  function prepare() {
    if (invalidLanguage || !validRange) return;
    setProgress(initialProgress);
    void run(
      new ManuscriptExportJob(
        owner.item.catalogueId,
        binding,
        {
          byline: byline.trim(),
          language,
          range: range ? { first: Number(first), last: Number(last) } : null,
        },
        current,
      ),
    );
  }

  function pause() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
  }

  const change = (
    <Button type="button" variant="outline" className="ui-control" disabled={busy} onClick={reset}>
      {copy.edit}
    </Button>
  );
  const message =
    issue === 'stale'
      ? m.studio_review_stale({}, options)
      : issue === 'denied'
        ? releaseCopy[locale].denied
        : issue && copy[issue];
  const notice = message && <p role="alert">{message}</p>;

  return (
    <div ref={anchor} tabIndex={-1} className="grid min-w-0 gap-4 text-sm wrap-anywhere outline-none">
      {setup ? (
        <form
          className="grid min-w-0 gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            prepare();
          }}
        >
          <div className="grid gap-1">
            <bdi className="work-title text-xl">{title || manuscriptCopy[locale].opening}</bdi>
            <p className="leading-relaxed">{copy.scope}</p>
          </div>
          <label className="grid gap-1.5 font-medium">
            {copy.byline}
            <Input
              autoComplete="off"
              value={byline}
              maxLength={180}
              onChange={(event) => setByline(event.target.value)}
            />
          </label>
          <div className="grid gap-1.5">
            <label htmlFor={languageInput} className="font-medium">
              {copy.language}
            </label>
            <CatalogueLanguageInput
              id={languageInput}
              locale={locale}
              optional
              value={code}
              onChange={setCode}
              aria-describedby={languageHelp}
              aria-invalid={invalidLanguage}
            />
            <p id={languageHelp} className={invalidLanguage ? 'text-destructive' : 'text-muted-foreground'}>
              {!code.trim() && copy.defaults + ' · '}
              {copy.exact}
            </p>
          </div>
          <div className="grid gap-2">
            <label className="ui-touch-target flex w-fit items-center gap-2 font-medium">
              <Checkbox checked={range} onCheckedChange={setRange} />
              {copy.choose}
            </label>
            {range && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <label className="grid items-end gap-1.5">
                    {copy.first}
                    <Input
                      autoComplete="off"
                      inputMode="numeric"
                      value={first}
                      maxLength={16}
                      onChange={(event) => setFirst(event.target.value)}
                    />
                  </label>
                  <label className="grid items-end gap-1.5">
                    {copy.last}
                    <Input
                      autoComplete="off"
                      inputMode="numeric"
                      value={last}
                      maxLength={16}
                      onChange={(event) => setLast(event.target.value)}
                    />
                  </label>
                </div>
                {!validRange && !!last && <p role="alert">{copy.range}</p>}
              </>
            )}
          </div>
          <Button type="submit" className="ui-control w-full sm:w-fit" disabled={invalidLanguage || !validRange}>
            <FileText aria-hidden />
            {copy.prepare}
          </Button>
        </form>
      ) : review && job ? (
        <>
          <header className="grid gap-1">
            <bdi className="work-title text-xl">{review.title}</bdi>
            {job.options.byline && <bdi>{job.options.byline}</bdi>}
            <div className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
              {copyScope(job.options, locale)}
              {!job.options.range &&
                ' · ' +
                  (new Intl.PluralRules(locale).select(review.chapters) === 'one'
                    ? m.studio_release_chapters_one
                    : m.studio_release_chapters_other)(
                    { count: new Intl.NumberFormat(locale).format(review.chapters) },
                    options,
                  )}
              {job.options.language && ' · ' + (languageName(job.options.language, locale) ?? job.options.language)}
              <ResourceIdentifier
                label={m.studio_book_structure_version({}, options)}
                value={review.outline}
                locale={locale}
              />
            </div>
          </header>
          <div className="grid gap-2">
            {!review.chapters && <p className="font-medium">{copy.empty}</p>}
            {review.older.length > 0 && (
              <p className="font-medium">
                {m.studio_point_manuscript_newer({}, options)}{' '}
                <span className="text-muted-foreground">
                  {(review.older.length === 1 ? m.book_reader_chapter : m.book_contents_chapters)({}, options)}{' '}
                  {review.older.slice(0, 5).join(', ')}
                  {review.older.length > 5 && '…'}
                </span>
              </p>
            )}
            <p className="text-muted-foreground">{copy.format}</p>
            {review.media && <p>{copy.media}</p>}
          </div>
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button className="ui-control" type="button" disabled={busy} onClick={() => void run(job, review)}>
                <Download aria-hidden />
                {busy ? manuscriptCopy[locale].confirming : copy.download}
              </Button>
              {change}
            </div>
            <p className="text-xs text-muted-foreground">
              {m.thread_portable_format({ format: review.file.filename, bytes: review.file.blob.size }, options)}
            </p>
            {delivery && <p role="status">{copy[delivery]}</p>}
            {notice}
          </div>
          <ReviewContents rows={review.rows} locale={locale} />
        </>
      ) : issue === 'denied' ? (
        notice
      ) : issue === 'stale' ? (
        <>
          {notice}
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="ui-control" onClick={prepare}>
              {copy.prepare}
            </Button>
            {change}
          </div>
        </>
      ) : (
        <>
          <div role="status" className="grid min-w-0 gap-2">
            <p className="font-medium">
              {progress.phase === 'verify'
                ? manuscriptCopy[locale].confirming
                : progress.phase === 'outline'
                  ? m.studio_book_outline_heading({}, options) + ' · ' + progress.count
                  : progress.chapter
                    ? m.book_contents_chapters({}, options) + ' · ' + progress.count + ' / ' + progress.total
                    : manuscriptCopy[locale].opening}
            </p>
            {progress.chapter && (
              <bdi>
                {progress.chapter}. {progress.title ?? m.studio_book_history_chapter_unavailable({}, options)}
              </bdi>
            )}
            {progress.total ? <Progress value={progress.count} max={progress.total} aria-label={copy.prepare} /> : null}
            {!busy && !issue && <p>{releaseCopy[locale].paused}</p>}
          </div>
          {notice}
          <div className="flex flex-wrap gap-2">
            {busy ? (
              <Button type="button" variant="outline" className="ui-control" onClick={pause}>
                {releaseCopy[locale].pause}
              </Button>
            ) : (
              <>
                {job && (
                  <Button type="button" className="ui-control" onClick={() => void run(job)}>
                    {releaseCopy[locale].resume}
                  </Button>
                )}
                {change}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function ReviewContents({ rows, locale }: { rows: ExportRow[]; locale: Locale }) {
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const needle = query.trim().normalize().toLocaleLowerCase(locale);
  const selected = needle
    ? rows.filter((row) => sectionName(row, locale).normalize().toLocaleLowerCase(locale).includes(needle))
    : rows;
  const size = 6;
  const start = (page - 1) * size;
  const options = { locale };
  const label = exportCopy[locale].credits;
  return (
    <section aria-label={label} className="min-w-0 space-y-2">
      <h3 className="font-medium">{label}</h3>
      {rows.length > size && (
        <Input
          type="search"
          value={query}
          maxLength={256}
          aria-label={m.book_chapter_search_open({}, options)}
          placeholder={m.book_chapter_search_open({}, options)}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
      )}
      <CataloguePageNavigation
        page={page}
        pages={Math.ceil(selected.length / size)}
        onPageChange={setPage}
        labels={{
          navigation: label,
          previous: m.search_window_previous({}, options),
          next: m.search_window_next({}, options),
          page: (page) => m.library_window_number({ page }, options),
        }}
      />
      {!selected.length && <p role="status">{m.search_no_results({}, options)}</p>}
      <ol className="divide-y border-y">
        {selected.slice(start, start + size).map((row, index) => (
          <li key={'number' in row ? 'chapter-' + row.number : 'part-' + (start + index)} className="min-w-0">
            {'part' in row ? (
              <p className="py-2 font-medium text-muted-foreground" style={{ paddingInlineStart: row.depth * 6 }}>
                {sectionName(row, locale)}
              </p>
            ) : (
              <NativeDisclosure
                label={
                  <span className="min-w-0 flex-1">
                    <bdi>{sectionName(row, locale)}</bdi>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {row.language
                        ? (languageName(row.language, locale) ?? row.language)
                        : m.book_reader_language_unknown({}, options)}{' '}
                      · {row.licence === 'LicenseRef-rezics-terms' ? manuscriptCopy[locale].terms : row.licence}
                      {row.older && ' · ' + manuscriptCopy[locale].pinned}
                    </span>
                  </span>
                }
              >
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  {m.studio_revision_id({}, options)}
                  <ResourceIdentifier
                    full
                    label={m.studio_revision_id({}, options)}
                    value={row.revision}
                    locale={locale}
                  />
                </div>
                <p
                  dir="auto"
                  className="max-h-[40dvh] overflow-auto font-serif text-base leading-relaxed whitespace-pre-wrap"
                  tabIndex={0}
                >
                  {row.text}
                </p>
              </NativeDisclosure>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
