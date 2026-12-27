import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { documentTextWithoutSpoilers } from '@rezics/document';
import { ArrowLeft, Copy, Download, X } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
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
import { MemoCaptureTimes, memoDate, MemoRows } from './memo-list';
import { memoPortableLimit } from './memo-portable-format';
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

function ChosenMemos({
  chosen,
  locale,
  remove,
}: {
  chosen: MemoSelection[];
  locale: string;
  remove?: ((id: string) => void) | undefined;
}) {
  const peers = identityPeers(
    chosen,
    (item) => item.memoId,
    (item) => [item.excerpt, memoDate(item.savedAt, locale)],
  );
  return (
    <ol className="min-w-0 divide-y divide-border">
      {chosen.map((item, index) => {
        const matches = peers.get(item.memoId);
        return (
          <li key={item.memoId} className="flex items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <span className="text-muted-foreground">{index + 1}. </span>
              <bdi>{item.excerpt || m.knowledge_memo_body()}</bdi>{' '}
              {matches && <span className="font-mono text-xs">{shortenIdentifier(item.memoId, matches)}</span>}
              <p className="mt-1 text-xs text-muted-foreground">
                {item.originalCapturedAt ? (
                  <MemoCaptureTimes memo={item} locale={locale} />
                ) : (
                  <>
                    <time dateTime={item.createdAt}>
                      {m.notes_export_created({ date: memoDate(item.createdAt, locale) })}
                    </time>
                    {' · '}
                  </>
                )}
                <time dateTime={item.savedAt}>{m.notes_export_saved({ date: memoDate(item.savedAt, locale) })}</time>
              </p>
            </div>
            {remove && (
              <Button
                type="button"
                size="icon"
                className="ui-touch-target"
                variant="ghost"
                aria-label={m.notes_export_remove({ index: index + 1 })}
                onClick={() => remove(item.memoId)}
              >
                <X aria-hidden />
              </Button>
            )}
          </li>
        );
      })}
    </ol>
  );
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
      return m.thread_portable_download_started();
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
  const full = result === 'blocked' || result === 'copy-failed' || result === 'revealed' || result === 'requested';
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
      {selection}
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
  const [revealed, setRevealed] = useState(false);
  const [chosen, setChosen] = useState<MemoSelection[]>(() => (head ? [choose(head)] : []));
  const [full, setFull] = useState(false);
  const [review, setReview] = useState<MemoExportReview>();
  const [failure, setFailure] = useState<MemoExportFailure>();
  const [progress, setProgress] = useState<number>();
  const [format, setFormat] = useState<MemoExportFormat>('txt');
  const [result, setResult] = useState<Result>();
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const pending = useRef(false);
  const top = useRef<HTMLButtonElement>(null);
  const selected = new Set(chosen.map(({ memoId }) => memoId));
  const busy = progress !== undefined;
  const picking = !head && !review && !failure && !busy;
  const count = m.notes_export_count({ count: chosen.length, limit: memoPortableLimit });

  function reset() {
    generation.current++;
    pending.current = false;
    setProgress(undefined);
    setReview(undefined);
    setResult(undefined);
    setFailure(undefined);
    setFull(false);
    setRevealed(false);
  }

  function remove(id: string) {
    if (failure?.reason === 'missing' || failure?.reason === 'changed') setRevision((v) => v + 1);
    reset();
    setChosen((items) => items.filter((item) => item.memoId !== id));
  }

  async function run(action: Action) {
    if (pending.current || !chosen.length || !operations.current()) return;
    const epoch = ++generation.current;
    const active = () => generation.current === epoch && operations.current() && operations.can('read');
    pending.current = true;
    setFull(false);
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
        setFailure(next);
        return;
      }
      if (action === 'review') {
        setRevealed(false);
        setReview(next);
        return;
      }
      const file = next.files[format];
      if (!file || file.content !== review?.files[format]?.content) {
        setReview(undefined);
        setFailure({ reason: 'retry', index: 0 });
        return;
      }
      if (action === 'spoilers') setRevealed(true);
      if (action === 'reveal') setResult('revealed');
      if (action === 'copy') {
        const copied = await writeCodeToClipboard(file.content, currentClipboard());
        if (active()) setResult(copied === 'copied' ? 'copied' : 'copy-failed');
      }
      if (action === 'download') {
        try {
          if (!('download' in HTMLAnchorElement.prototype)) throw new Error('No browser download');
          downloadLocalBlob(new Blob([file.content], { type: file.mediaType }), file.filename);
          setResult('requested');
        } catch {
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
  }, [picking, failure, review]);

  useLayoutEffect(() => {
    const mounted = generation.current;
    if (head)
      queueMicrotask(() => {
        if (mounted === generation.current) void run('review');
      });
    return () => {
      generation.current++;
      pending.current = false;
    };
  }, []);

  function previous() {
    if (head || picking) {
      generation.current++;
      return back();
    }
    if (failure?.reason === 'missing' || failure?.reason === 'changed') {
      remove(chosen[failure.index]!.memoId);
    } else reset();
  }

  return (
    <>
      <div
        className={`z-10 flex flex-wrap items-center gap-x-2 bg-popover ${picking ? 'sticky -top-4 md:-top-6' : ''}`}
      >
        <Button ref={top} type="button" variant="ghost" className={knowledgeControl} onClick={previous}>
          <ArrowLeft aria-hidden />
          {busy ? m.action_cancel() : head || picking ? m.notes_transfer_back() : m.notes_transfer_choose()}
        </Button>
        {picking && (
          <>
            <span className="ms-auto tabular-nums" role="status">
              {count}
            </span>
            <Button
              type="button"
              className={knowledgeControl}
              disabled={!chosen.length}
              onClick={() => void run('review')}
            >
              {m.rw_knowledge_preview()}
            </Button>
          </>
        )}
        {busy && <p role="status">{m.notes_export_checking({ n: progress + 1, count: chosen.length })}</p>}
        {!picking && !busy && !head && <p className="ms-auto tabular-nums">{count}</p>}
        {full && (
          <p role="alert" className="w-full">
            {m.notes_export_limit({ limit: memoPortableLimit })}
          </p>
        )}
      </div>
      {!head && (
        <div hidden={!picking} className="space-y-2">
          {!!chosen.length && (
            <KnowledgeDetails label={m.notes_export_selection()}>
              <ChosenMemos chosen={chosen} locale={locale} remove={remove} />
              <Button
                type="button"
                variant="outline"
                className={knowledgeControl}
                onClick={() => {
                  reset();
                  setChosen([]);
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
              if (!('memoId' in item) || item.deletedAt || !picking) return;
              if (selected.has(item.memoId)) return remove(item.memoId);
              if (selected.size >= memoPortableLimit) return setFull(true);
              setChosen([...chosen, choose(item)]);
            }}
          />
        </div>
      )}
      {failure && (
        <div className="space-y-3">
          <p role="alert" className="text-destructive">
            {issue(failure)}
          </p>
          <ChosenMemos chosen={chosen} locale={locale} remove={head ? undefined : remove} />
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
