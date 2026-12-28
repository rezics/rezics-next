import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { ChevronRight, FileText, Undo2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import type { ManuscriptEditorVisit } from './manuscript-editor-visit';
import {
  intakeTitle,
  manuscriptBoundaries,
  type IntakeDraft,
  type IntakeIssue,
  type IntakeSelection,
  type ManuscriptSource,
  type Passage,
} from './manuscript-intake';
import { intakeCopy } from './manuscript-intake-copy';
import { returnCopy } from './manuscript-return-copy';

type Props = {
  state: ReturnType<ManuscriptEditorVisit['snapshot']>;
  visit: ManuscriptEditorVisit;
  locale: Locale;
};

export function ManuscriptIntake({ state, visit, locale }: Props) {
  const [origin, setOrigin] = useState<Props['state']>();
  const [receipt, setReceipt] = useState<ReturnType<ManuscriptEditorVisit['startFromFile']>>();
  const trigger = useRef<HTMLButtonElement>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const open = origin === state;
  const applied = receipt?.staged === state;
  const copy = intakeCopy[locale];
  useLayoutEffect(() => {
    if (!open) setOrigin(undefined);
    if (!applied) setReceipt(undefined);
  }, [open, applied]);
  if (!applied && !visit.canStartFromFile()) return null;
  return (
    <>
      {applied ? (
        <div className="flex items-center gap-2">
          <span role="status">{copy.added}</span>
          <Button
            ref={undo}
            className="ui-control"
            variant="outline"
            type="button"
            onClick={() => {
              receipt.undo();
              requestAnimationFrame(() => trigger.current?.focus());
            }}
          >
            <Undo2 />
            {m.editor_undo({}, { locale })}
          </Button>
        </div>
      ) : (
        <Button
          ref={trigger}
          className="ui-control text-foreground"
          variant="outline"
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOrigin(state)}
        >
          <FileText />
          {copy.entry}
        </Button>
      )}
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => !next && setOrigin(undefined)}
        title={copy.entry}
        description={copy.private}
        className="sm:max-w-2xl"
        closeLabel={m.editor_workbench_close({}, { locale })}
        finalFocus={() => undo.current ?? trigger.current ?? false}
      >
        {open && (
          <PickFile
            locale={locale}
            title={state.working.title}
            apply={(draft) => {
              setReceipt(visit.startFromFile(state, draft));
              setOrigin(undefined);
            }}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

type Destination = { locale: Locale; title: string; apply: (draft: IntakeDraft) => void };
function PickFile(props: Destination) {
  const copy = intakeCopy[props.locale];
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [sequence, setSequence] = useState(0);
  return (
    <div className="grid min-w-0 gap-3 text-sm wrap-anywhere" data-private-writing>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          {file ? (
            <strong className="block truncate">
              <bdi>{file.name}</bdi>
            </strong>
          ) : (
            <p className="text-muted-foreground">
              UTF-8 · .txt · .md · .markdown · <span className="whitespace-nowrap">≤ 4 MiB</span>
            </p>
          )}
        </div>
        <input
          ref={input}
          type="file"
          hidden
          accept=".txt,.md,.markdown"
          onChange={({ currentTarget }) => {
            const next = currentTarget.files?.[0];
            currentTarget.value = '';
            if (next) {
              setFile(next);
              setSequence((n) => n + 1);
            }
          }}
        />
        <Button
          className="ui-control"
          type="button"
          variant={file ? 'outline' : 'default'}
          onClick={() => input.current?.click()}
        >
          {file ? copy.change : copy.choose}
        </Button>
      </div>
      {file && <PickPassage key={sequence} {...props} file={file} />}
    </div>
  );
}

function Pager({
  locale,
  page,
  pages,
  change,
}: {
  locale: Locale;
  page: number;
  pages: number;
  change: (n: number) => void;
}) {
  return pages > 1 ? (
    <CataloguePageNavigation
      page={page}
      pages={pages}
      onPageChange={change}
      labels={{
        navigation: intakeCopy[locale].entry,
        previous: m.search_window_previous({}, { locale }),
        next: m.search_window_next({}, { locale }),
        page: (n) => m.library_window_number({ page: n }, { locale }),
      }}
    />
  ) : null;
}

function adjacentLine(lines: string[], index: number, direction: -1 | 1) {
  for (; index >= 0 && index < lines.length; index += direction) {
    const line = lines[index]!;
    if (line.trim()) {
      return (
        <p className="truncate">
          {index + 1} · <bdi>{line}</bdi>
        </p>
      );
    }
  }
  return null;
}

type Reply = { source: ManuscriptSource | IntakeIssue } | { id: number; draft: IntakeDraft | IntakeIssue };
function PickPassage({ file, locale, title, apply }: Destination & { file: File }) {
  const copy = intakeCopy[locale];
  const [source, setSource] = useState<ManuscriptSource | IntakeIssue>();
  const [selection, setSelection] = useState<IntakeSelection>();
  const [review, setReview] = useState<{ selection: IntakeSelection; draft: IntakeDraft | IntakeIssue }>();
  const worker = useRef<Worker>(null);
  const result = review?.selection === selection ? review?.draft : undefined;
  const [prefix, setPrefix] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [proofPage, setProofPage] = useState(1);
  const focus = useRef<HTMLHeadingElement>(null);
  const counter = useRef(0);
  useEffect(() => {
    let reader: Worker;
    try {
      reader = new Worker(new URL('./manuscript-intake.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      setSource('read');
      return;
    }
    worker.current = reader;
    const failed = () => {
      reader.terminate();
      setSource('read');
    };
    const timeout = setTimeout(failed, 30000);
    reader.onerror = reader.onmessageerror = failed;
    reader.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (!('source' in data)) return;
      clearTimeout(timeout);
      setSource(data.source);
      if (typeof data.source !== 'string') setPrefix(!data.source.headings.length);
    };
    reader.postMessage({ file });
    return () => {
      clearTimeout(timeout);
      reader.terminate();
    };
  }, [file]);
  useEffect(() => {
    setProofPage(1);
    const reader = worker.current;
    if (!selection || !reader) return;
    const id = ++counter.current;
    const start = setTimeout(() => reader.postMessage({ id, selection }), 150);
    const stop = setTimeout(() => {
      reader.terminate();
      setSource('read');
    }, 30000);
    reader.onmessage = ({ data }: MessageEvent<Reply>) => {
      if ('id' in data && data.id === id) {
        clearTimeout(stop);
        setReview({ selection, draft: data.draft });
      }
    };
    return () => {
      clearTimeout(start);
      clearTimeout(stop);
      reader.onmessage = null;
    };
  }, [selection]);

  const picking = !selection;
  useLayoutEffect(() => {
    focus.current?.focus();
  }, [picking, source]);
  const choices = useMemo(() => {
    if (!source || typeof source === 'string') return [];
    const rows = manuscriptBoundaries(source, prefix ? query : null);
    if (prefix || !query.trim()) return rows;
    const needle = query.trim().normalize().toLocaleLowerCase(locale);
    return rows.filter((row) => row.title.normalize().toLocaleLowerCase(locale).includes(needle));
  }, [source, prefix, query, locale]);

  function issue(key: IntakeIssue) {
    const message =
      key === 'read'
        ? m.thread_portable_error_read({}, { locale })
        : key === 'empty'
          ? m.thread_portable_empty({}, { locale })
          : copy[key];
    return (
      <p role="alert" className="text-destructive">
        {message}
      </p>
    );
  }
  const reading = <p role="status">{m.thread_portable_reading({}, { locale })}</p>;
  if (!source) return reading;
  if (typeof source === 'string') return issue(source);

  const { lines, headings } = source;
  const total = lines.length;
  const size = 5;
  function select(passage: Passage) {
    setSelection({ first: passage.first, last: passage.last, moveTitle: false, markdown: false });
  }
  if (!selection) {
    const first = (page - 1) * size;
    const before = choices[0]?.first ?? 1;
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold outline-none" ref={focus} tabIndex={-1}>
            {copy.lines} 1–{total}
          </h3>
          <Button
            variant="outline"
            type="button"
            className="ui-control"
            onClick={() => select({ first: 1, last: total })}
          >
            {copy.whole}
          </Button>
        </div>
        <div className="grid gap-1">
          <label className="grid gap-1 font-medium">
            {prefix ? copy.prefix : copy.search}
            <Input
              value={query}
              autoComplete="off"
              spellCheck={false}
              maxLength={256}
              placeholder={prefix ? copy.example : undefined}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>
          {source.headings.length > 0 && (
            <Button
              variant="link"
              type="button"
              className="ui-control justify-self-start px-0"
              onClick={() => {
                setPrefix(!prefix);
                setQuery('');
                setPage(1);
              }}
            >
              {prefix ? copy.headings : copy.byPrefix}
            </Button>
          )}
        </div>
        {choices.length ? (
          <>
            <ul className="divide-y border-y">
              {page === 1 &&
                before > 1 &&
                (prefix || !query.trim()) &&
                lines.slice(0, before - 1).some((line) => line.trim()) && (
                  <li>
                    <Button
                      variant="ghost"
                      type="button"
                      className="ui-control w-full justify-between"
                      onClick={() => select({ first: 1, last: before - 1 })}
                    >
                      {copy.before} · 1–{before - 1}
                      <ChevronRight />
                    </Button>
                  </li>
                )}
              {choices.slice(first, first + size).map((row) => (
                <li key={row.first}>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto min-h-14 w-full justify-between gap-2 rounded-md px-2 py-2 text-start font-normal"
                    onClick={() => select(row)}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">
                        <bdi>{row.title || lines[row.first - 1]}</bdi>
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {row.level && 'H' + row.level + ' · '}
                        {copy.lines} {row.first}–{row.last}
                        {row.parentIndex !== undefined && ' · ' + headings[row.parentIndex]!.title}
                      </span>
                    </span>
                    <ChevronRight />
                  </Button>
                </li>
              ))}
            </ul>
            <Pager locale={locale} page={page} pages={Math.ceil(choices.length / size)} change={setPage} />
          </>
        ) : (
          <p role="status" className="text-muted-foreground">
            {prefix && !query ? copy.hint : copy.none}
          </p>
        )}
      </>
    );
  }
  const { first, last, moveTitle, markdown } = selection;
  const offer = !title && intakeTitle(source, selection);
  const rangeValid = first > 0 && last <= total && first <= last;
  const omitted = [first > 1 && '1–' + (first - 1), last < total && last + 1 + '–' + total].filter(Boolean);
  const preview = result && typeof result !== 'string' ? result : null;
  const blocks = preview?.body.doc.content ?? [];
  const start = (proofPage - 1) * 40;
  const lineOffset = first - 1 + (moveTitle && offer ? offer.skip : 0) + start;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold outline-none" ref={focus} tabIndex={-1}>
          {copy.lines} 1–{total}
        </h3>
        <Button type="button" variant="outline" className="ui-control" onClick={() => setSelection(undefined)}>
          {copy.back}
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {(['first', 'last'] as const).map((key) => (
          <label key={key} className="grid gap-1 font-medium">
            {copy[key]}
            <Input
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={selection[key] || ''}
              aria-invalid={!rangeValid}
              onChange={(e) => {
                if (!/^\d*$/u.test(e.target.value)) return;
                const next = { ...selection, [key]: Number(e.target.value) };
                setSelection({ ...next, moveTitle: moveTitle && key === 'last' && Boolean(intakeTitle(source, next)) });
              }}
            />
          </label>
        ))}
      </div>
      {rangeValid && omitted.length > 0 && (
        <div className="text-xs text-muted-foreground">
          <p>
            {copy.omitted} · {omitted.join(', ')}
          </p>
          {adjacentLine(lines, first - 2, -1)}
          {adjacentLine(lines, last, 1)}
        </div>
      )}
      <div className="grid gap-1">
        {offer && (
          <label className="ui-touch-target flex items-center gap-2">
            <Checkbox
              checked={moveTitle}
              onCheckedChange={(value) => setSelection({ ...selection, moveTitle: value })}
            />
            <span>
              {copy.move} · <bdi className="font-semibold">{offer.title}</bdi>
            </span>
          </label>
        )}
        <label className="ui-touch-target flex items-center gap-2">
          <Checkbox checked={markdown} onCheckedChange={(value) => setSelection({ ...selection, markdown: value })} />
          {copy.markdown}
        </label>
      </div>
      {!result ? (
        reading
      ) : typeof result === 'string' ? (
        issue(result)
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <p className="font-medium">
              {markdown
                ? m.thread_portable_format_markdown({}, { locale })
                : m.thread_portable_format_text({}, { locale })}
            </p>
            <Pager locale={locale} page={proofPage} pages={Math.ceil(blocks.length / 40)} change={setProofPage} />
          </div>
          <div
            role="region"
            tabIndex={0}
            aria-label={m.thread_portable_preview({}, { locale })}
            key={proofPage}
            className="max-h-[32dvh] min-h-16 overflow-auto rounded-lg border p-3 text-base"
            dir="auto"
          >
            {(title || result.title) && <h4 className="work-title mb-2">{title || result.title}</h4>}
            {markdown ? (
              <DocumentBody
                locale={locale}
                document={{ ...result.body, doc: { ...result.body.doc, content: blocks.slice(start, start + 40) } }}
              />
            ) : (
              <ol start={lineOffset + 1} className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3">
                {lines.slice(lineOffset, Math.min(last, lineOffset + 40)).map((line, index) => (
                  <li key={lineOffset + index} className="col-span-full grid grid-cols-subgrid items-baseline">
                    <span className="text-end text-xs text-muted-foreground tabular-nums select-none">
                      {lineOffset + index + 1}
                    </span>
                    <span dir="auto" className="min-h-[1lh] font-serif whitespace-pre-wrap">
                      {line}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </>
      )}
      <Button
        className="ui-control justify-self-end"
        type="button"
        disabled={!preview}
        onClick={() => preview && apply(preview)}
      >
        {returnCopy[locale].apply}
      </Button>
    </>
  );
}
