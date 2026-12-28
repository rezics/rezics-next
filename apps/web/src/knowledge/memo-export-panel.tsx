import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { documentTextWithoutSpoilers } from '@rezics/document';
import { ArrowLeft, Copy, Download } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ChosenMemos } from './chosen-memos';
import { m } from '../paraglide/messages.js';
import { downloadLocalBlob } from '../shell/local-download';
import { currentClipboard, writeCodeToClipboard } from '../threads/wide-document-copy';
import type { MemoDetail, MemoSummary } from './memo';
import {
  readMemoExport,
  type MemoExportFailure,
  type MemoExportFormat,
  type MemoExportReview,
  type MemoSelection,
} from './memo-export';
import {
  addToParts,
  ExportParts,
  removeFromParts,
  selectionLimit,
  splitPart,
  type ExportPart,
} from './memo-export-parts';
import { MemoRows } from './memo-list';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl, KnowledgeDetails } from './workspace';

type Props = {
  operations: MemoOperations;
  head: MemoDetail | undefined;
  locale: string;
  back: () => void;
  reselect?: (() => void) | undefined;
};
type Action = 'review' | 'download' | 'copy' | 'reveal' | 'spoilers';
type Result = 'requested' | 'copied' | 'copy-failed' | 'blocked' | 'revealed';

function choose(row: MemoDetail | MemoSummary): MemoSelection {
  const { memoId, revisionId, versionId, savedAt, createdAt, originalCapturedAt } = row;
  const excerpt = 'excerpt' in row ? row.excerpt : documentTextWithoutSpoilers(row.body).slice(0, 160);
  return { memoId, revisionId, versionId, savedAt, createdAt, originalCapturedAt, excerpt };
}

function issue(failure: MemoExportFailure) {
  switch (failure.reason) {
    case 'changed':
      return m.notes_export_changed({ index: failure.index + 1 });
    case 'missing':
      return m.notes_export_missing({ index: failure.index + 1 });
    case 'limit':
      return m.notes_export_too_large();
    case 'retry':
      return m.notes_export_retry({ index: failure.index + 1 });
  }
}

function delivery(result: Result | undefined) {
  switch (result) {
    case 'requested':
      return m.notes_export_requested() + ' · ' + m.notes_visitor_check();
    case 'blocked':
      return m.thread_portable_error_download();
    case 'copied':
      return m.thread_portable_copied();
    case 'copy-failed':
      return m.thread_portable_error_copy();
    case 'revealed':
      return m.thread_portable_copy_hint();
  }
}

function FileReview({
  review,
  format,
  chooseFormat,
  deliver,
  result,
  busy,
  locale,
  batch,
  selection,
  revealed,
}: {
  selection: ReactNode;
  revealed: boolean;
  review: MemoExportReview;
  format: MemoExportFormat;
  chooseFormat: (format: MemoExportFormat) => void;
  deliver: (action: Action) => void;
  result: Result | undefined;
  busy: boolean;
  locale: string;
  batch: boolean;
}) {
  const file = review.files[format];
  const { subjects, links, mentions } = review.omitted;
  const hidden = review.spoilers && !revealed;
  const status = useRef<HTMLParagraphElement>(null);
  const full = result === 'blocked' || result === 'copy-failed' || result === 'revealed';
  const manual = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (result) status.current?.scrollIntoView({ block: 'nearest' });
    if (result === 'revealed' || result === 'copy-failed') {
      manual.current?.focus();
      manual.current?.select();
    }
  }, [result]);
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <RadioGroup
          className="flex w-auto flex-wrap gap-x-4 gap-y-1"
          aria-label={m.notes_export_format()}
          value={format}
          disabled={busy}
          onValueChange={(next) => {
            if (next === 'txt' || next === 'json') chooseFormat(next);
          }}
        >
          {(['txt', 'json'] as const).map((value) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 font-medium">
              <RadioGroupItem value={value} />
              {value === 'txt' ? m.thread_portable_format_text() : 'JSON'}
            </label>
          ))}
        </RadioGroup>
        {file && !hidden && !full && file.content.length > 2000 && (
          <Button
            type="button"
            variant="link"
            className={knowledgeControl}
            disabled={busy}
            onClick={() => deliver('reveal')}
          >
            {m.notes_export_full()}
          </Button>
        )}
      </div>
      {!hidden && selection}
      <div className="grid min-w-0 items-start gap-4 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:gap-6">
        <div className="min-w-0 space-y-2">
          {file ? (
            <>
              <p ref={status} role="status" className="empty:hidden">
                {delivery(result)}
              </p>
              <p className="font-medium tabular-nums" dir="auto">
                {m.thread_portable_format({ format: file.filename, bytes: file.bytes.toLocaleString(locale) })}
              </p>
              {hidden ? (
                <Button
                  type="button"
                  variant="outline"
                  className={knowledgeControl}
                  disabled={busy}
                  onClick={() => deliver('spoilers')}
                >
                  {m.notes_export_spoilers()}
                </Button>
              ) : (
                <div key={format}>
                  {full ? (
                    <Textarea
                      ref={manual}
                      className="h-44 max-h-64 [field-sizing:fixed] font-mono text-sm"
                      dir="auto"
                      aria-label={m.rw_knowledge_preview()}
                      spellCheck={false}
                      autoComplete="off"
                      readOnly
                      value={file.content}
                    />
                  ) : (
                    <pre
                      dir="auto"
                      aria-label={m.rw_knowledge_preview()}
                      tabIndex={0}
                      className="max-h-32 min-h-20 overflow-auto whitespace-pre-wrap rounded-lg bg-muted/60 p-3 text-sm leading-relaxed [overflow-wrap:anywhere] md:max-h-72"
                    >
                      {file.content.slice(0, 2000).replace(/[\uD800-\uDBFF]$/u, '')}
                    </pre>
                  )}
                </div>
              )}
            </>
          ) : (
            <p role="alert">{m.notes_export_too_large()}</p>
          )}
        </div>
        <div className="space-y-2 leading-snug">
          <p>{format === 'json' ? m.notes_export_json() : batch ? m.notes_export_batch() : m.notes_export_plain()}</p>
          {!!(subjects || links || mentions) && <p>{m.notes_export_omissions({ subjects, links, mentions })}</p>}
          <p className="text-muted-foreground">{m.notes_export_scope()}</p>
          <p>{m.notes_export_privacy()}</p>
        </div>
      </div>
      <div className="sticky -bottom-4 flex flex-wrap gap-2 bg-popover py-1 md:static">
        <Button
          type="button"
          className={knowledgeControl}
          disabled={busy || !file || hidden}
          onClick={() => deliver('download')}
        >
          <Download aria-hidden /> {m.notes_export_download()}
        </Button>
        <Button
          type="button"
          variant="outline"
          className={knowledgeControl}
          disabled={busy || !file || hidden}
          title={m.thread_portable_copy()}
          aria-label={m.thread_portable_copy()}
          onClick={() => deliver('copy')}
        >
          <Copy aria-hidden /> {m.notes_export_copy()}
        </Button>
      </div>
    </div>
  );
}

export function MemoExport({ head, operations, locale, back, reselect }: Props) {
  const [parts, setParts] = useState<ExportPart[]>(() => (head ? [{ number: '1', items: [choose(head)] }] : []));
  const [view, setView] = useState<'picker' | 'files' | { number: string }>(head ? { number: '1' } : 'picker');
  const [format, setFormat] = useState<MemoExportFormat>('txt');
  const [revision, setRevision] = useState(0);
  const [full, setFull] = useState(false);
  const [last, setLast] = useState<string>();
  const top = useRef<HTMLButtonElement>(null);
  const chosen = parts.flatMap((part) => part.items);
  const selected = new Set(chosen.map((item) => item.memoId));
  const part = typeof view === 'object' ? parts.find((item) => item.number === view.number) : undefined;
  const files = parts.length > 1 || parts.some((item) => item.requested || item.copied);
  const picking = view === 'picker';
  const label = m.notes_export_files({ count: parts.length });

  useLayoutEffect(() => {
    if (view === 'files' && parts.some((item) => item.number === last)) return;
    top.current?.focus();
    top.current?.scrollIntoView({ block: 'nearest' });
  }, [view]);

  function pick(rows: MemoSummary[]) {
    if (!picking || !operations.current() || !operations.can('list') || !operations.can('read')) return;
    const available = rows.filter((item) => !item.deletedAt);
    const extra = available.filter((item) => !selected.has(item.memoId));
    if (extra.length + chosen.length > selectionLimit) return setFull(true);
    setFull(false);
    setParts(
      extra.length
        ? addToParts(parts, extra.map(choose))
        : removeFromParts(parts, new Set(available.map((item) => item.memoId))),
    );
  }

  function remove(id: string) {
    setParts(removeFromParts(parts, new Set([id])));
    setFull(false);
    setView('picker');
  }

  function preview(next: ExportPart) {
    setLast(next.number);
    setFull(false);
    setView({ number: next.number });
  }

  return (
    <>
      {!part && (
        <div className="sticky -top-4 z-10 flex flex-wrap items-center gap-x-2 bg-popover py-1 md:-top-6">
          <Button
            ref={top}
            type="button"
            variant="ghost"
            className={knowledgeControl}
            onClick={picking ? back : () => setView('picker')}
          >
            <ArrowLeft aria-hidden />
            {picking ? m.notes_transfer_back() : m.notes_week_edit()}
          </Button>
          <span className="ms-auto tabular-nums" role="status">
            <span className="max-sm:sr-only">
              {m.notes_export_count({ count: chosen.length, limit: selectionLimit })}
            </span>
            <span aria-hidden className="sm:hidden">
              {chosen.length} / {selectionLimit}
            </span>
          </span>
          {picking && (
            <Button
              type="button"
              className={knowledgeControl}
              disabled={!chosen.length}
              onClick={() => (files ? setView('files') : preview(parts[0]!))}
            >
              {files ? label : m.rw_knowledge_preview()}
            </Button>
          )}
          {full && picking && (
            <p role="alert" className="w-full">
              {m.notes_week_full({ limit: selectionLimit })}
            </p>
          )}
        </div>
      )}
      {!head && (
        <div hidden={!picking} className="space-y-2">
          {!!chosen.length && (
            <KnowledgeDetails label={m.notes_export_selection()}>
              {parts.some((item) => item.state) && <p>{m.notes_export_visit()}</p>}
              <ChosenMemos chosen={chosen} locale={locale} remove={remove} />
              <Button
                type="button"
                variant="outline"
                className={knowledgeControl}
                onClick={() => {
                  setFull(false);
                  setParts([]);
                  setLast(undefined);
                }}
              >
                {m.library_selection_clear()}
              </Button>
            </KnowledgeDetails>
          )}
          <MemoRows
            list={{ kind: 'active' }}
            operations={operations}
            locale={locale}
            selected={selected}
            revision={revision}
            select={(item) => {
              if ('memoId' in item) pick([item]);
            }}
            picker={{
              disabled: () => false,
              controls: (items) => {
                const count = items.filter((item) => !selected.has(item.memoId)).length;
                return (
                  !!items.length && (
                    <Button type="button" variant="ghost" className={knowledgeControl} onClick={() => pick(items)}>
                      {count ? m.notes_batch_page({ count }) : m.notes_import_none()}
                    </Button>
                  )
                );
              },
            }}
          />
        </div>
      )}
      {view === 'files' && <ExportParts parts={parts} locale={locale} last={last} preview={preview} />}
      {part && (
        <PartReview
          key={part.number}
          part={part}
          operations={operations}
          locale={locale}
          head={head}
          format={format}
          setFormat={setFormat}
          reselect={reselect}
          back={head ? back : () => setView(files ? 'files' : 'picker')}
          backLabel={head ? m.notes_transfer_back() : files ? label : m.notes_transfer_choose()}
          refresh={() => setRevision((v) => v + 1)}
          remove={remove}
          split={() => {
            setParts(splitPart(parts, part));
            setLast(part.number + '.1');
            setView('files');
          }}
          update={(patch) => {
            if (!head)
              setParts((previous) =>
                previous.map((item) => (item.number === part.number ? { ...item, ...patch } : item)),
              );
          }}
        />
      )}
    </>
  );
}

function PartReview({
  part,
  operations,
  head,
  locale,
  format,
  setFormat,
  back,
  backLabel,
  refresh,
  remove,
  split,
  update,
  reselect,
}: Props & {
  part: ExportPart;
  format: MemoExportFormat;
  setFormat: (format: MemoExportFormat) => void;
  backLabel: string;
  refresh: () => void;
  remove: (id: string) => void;
  split: () => void;
  update: (patch: Partial<ExportPart>) => void;
}) {
  const chosen = part.items;
  const [revealed, setRevealed] = useState(false);
  const [review, setReview] = useState<MemoExportReview>();
  const [failure, setFailure] = useState<MemoExportFailure>();
  const [progress, setProgress] = useState<number>();
  const [result, setResult] = useState<Result>();
  const generation = useRef(0);
  const pending = useRef(false);
  const top = useRef<HTMLButtonElement>(null);
  const busy = progress !== undefined;
  async function run(action: Action) {
    if (pending.current || !chosen.length || !operations.current()) return;
    const epoch = ++generation.current;
    const active = () =>
      generation.current === epoch &&
      operations.current() &&
      operations.can('read') &&
      (!!head || operations.can('list'));
    pending.current = true;
    setResult(undefined);
    setFailure(undefined);
    try {
      const next = await readMemoExport(operations, chosen, active, setProgress);
      if (!active() || !next) {
        if (generation.current === epoch) {
          setReview(undefined);
          if (active()) setFailure({ reason: 'retry', index: 0 });
        }
        return;
      }
      if ('reason' in next) {
        setReview(undefined);
        update({ state: 'attention' });
        setFailure(next);
        return;
      }
      if (!head) {
        for (const file of Object.values(next.files)) {
          if (file) file.filename = 'part-' + part.number.padStart(2, '0') + '-' + file.filename;
        }
      }
      if (action === 'review') {
        if (!next.files[format]) update({ state: 'attention' });
        else if (!next.spoilers) update({ state: 'previewed' });
        setRevealed(false);
        setReview(next);
        return;
      }
      const file = next.files[format];
      if (
        !file ||
        file.content !== review?.files[format]?.content ||
        (next.spoilers && !revealed && action !== 'spoilers')
      ) {
        update({ state: 'attention' });
        setReview(undefined);
        setFailure({ reason: 'retry', index: 0 });
        return;
      }
      if (action === 'spoilers') {
        setRevealed(true);
        update({ state: 'previewed' });
      }
      if (action === 'reveal') setResult('revealed');
      if (action === 'copy') {
        const copied = await writeCodeToClipboard(file.content, currentClipboard());
        if (active()) {
          setResult(copied === 'copied' ? 'copied' : 'copy-failed');
          if (copied === 'copied') update({ state: 'previewed', copied: { ...part.copied, [format]: file.filename } });
          else update({ state: 'attention' });
        }
      }
      if (action === 'download') {
        try {
          if (!('download' in HTMLAnchorElement.prototype)) throw new Error('No browser download');
          downloadLocalBlob(new Blob([file.content], { type: file.mediaType }), file.filename);
          update({ state: 'previewed', requested: { ...part.requested, [format]: file.filename } });
          setResult('requested');
        } catch {
          update({ state: 'attention' });
          setResult('blocked');
        }
      }
    } finally {
      if (generation.current === epoch) {
        pending.current = false;
        setProgress(undefined);
      }
    }
  }

  useLayoutEffect(() => {
    top.current?.focus();
    top.current?.scrollIntoView({ block: 'nearest' });
  }, [failure, review]);

  useLayoutEffect(() => {
    const mounted = generation.current;
    queueMicrotask(() => {
      if (mounted === generation.current) void run('review');
    });
    return () => {
      generation.current++;
      pending.current = false;
    };
  }, []);

  const stale = failure?.reason === 'missing' || failure?.reason === 'changed';

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2">
        <Button
          ref={top}
          type="button"
          variant="ghost"
          className={knowledgeControl}
          onClick={() => {
            if (stale) refresh();
            back();
          }}
        >
          <ArrowLeft aria-hidden />
          {busy ? m.action_cancel() : backLabel}
        </Button>
        {busy && <p role="status">{m.notes_export_checking({ n: progress + 1, count: chosen.length })}</p>}
        {!busy && !head && (
          <p className="ms-auto tabular-nums">{m.notes_export_part({ n: part.number, count: chosen.length })}</p>
        )}
      </div>
      {!busy && chosen.length > 1 && (failure?.reason === 'limit' || (review && !review.files[format])) && (
        <Button type="button" variant="outline" className={knowledgeControl} onClick={split}>
          {m.notes_export_split()}
        </Button>
      )}
      {failure && (
        <div className="space-y-3">
          <p role="alert" className="text-destructive">
            {issue(failure)}
          </p>
          <ChosenMemos
            chosen={chosen}
            locale={locale}
            remove={
              head
                ? undefined
                : (id) => {
                    if (stale) refresh();
                    remove(id);
                  }
            }
          />
          {head && reselect && (failure.reason === 'missing' || failure.reason === 'changed') && (
            <Button type="button" className={knowledgeControl} onClick={reselect}>
              {m.notes_transfer_choose()}
            </Button>
          )}
          {failure.reason === 'retry' && (
            <Button type="button" className={knowledgeControl} onClick={() => void run('review')}>
              {m.knowledge_retry()}
            </Button>
          )}
        </div>
      )}
      {review && (
        <FileReview
          review={review}
          format={format}
          locale={locale}
          batch={chosen.length > 1}
          chooseFormat={(value) => {
            setResult(undefined);
            if (!review.files[value]) update({ state: 'attention' });
            else if (!review.spoilers || revealed) update({ state: 'previewed' });
            setFormat(value);
          }}
          deliver={(action) => void run(action)}
          result={result}
          busy={busy}
          revealed={revealed}
          selection={
            <KnowledgeDetails label={m.notes_export_selection()}>
              <ChosenMemos chosen={chosen} locale={locale} remove={busy || head ? undefined : remove} />
            </KnowledgeDetails>
          }
        />
      )}
    </>
  );
}
