import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Download, FileDiff, Undo2, Upload } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { downloadLocalBlob } from '../shell/local-download';
import { changeRange } from './manuscript-editor-comparison';
import type { ManuscriptEditorVisit } from './manuscript-editor-visit';
import { exportCopy } from './manuscript-export-copy';
import { applyParagraphs, chapterCopy, compareChapter, type ParagraphEdit } from './manuscript-review-file';
import { returnCopy } from './manuscript-return-copy';
import { RevisionReference } from './version-reference';

type Props = {
  state: ReturnType<ManuscriptEditorVisit['snapshot']>;
  visit: ManuscriptEditorVisit;
  locale: Locale;
};
type Receipt = ReturnType<ManuscriptEditorVisit['stageChapter']>;

export function ChapterReturn({ state, visit, locale }: Props) {
  const [origin, setOrigin] = useState<Props['state']>();
  const [receipt, setReceipt] = useState<Receipt>();
  const trigger = useRef<HTMLButtonElement>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const copy = returnCopy[locale];
  const applied = receipt?.staged === state;
  const open = origin === state;
  useLayoutEffect(() => {
    if (!open) setOrigin(undefined);
    if (!applied) setReceipt(undefined);
  }, [open, applied]);
  if (!state.saved) return null;
  return (
    <div className="grid justify-items-start gap-2">
      {applied && (
        <div className="studio-action-row">
          <p role="status" className="max-w-prose">
            {copy.applied}
          </p>
          <Button
            ref={undo}
            aria-label={m.editor_undo({}, { locale }) + ' · ' + copy.entry}
            className="ui-control"
            variant="outline"
            type="button"
            onClick={() => {
              receipt.undo();
              trigger.current?.focus();
            }}
          >
            <Undo2 />
            {m.editor_undo({}, { locale })}
          </Button>
        </div>
      )}
      <Button
        ref={trigger}
        className="ui-control"
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        onClick={() => setOrigin(state)}
      >
        <FileDiff />
        {copy.entry}
      </Button>
      <ResponsiveDialog
        open={open}
        title={copy.entry}
        description={state.saved.title}
        className="sm:max-w-2xl"
        closeLabel={m.editor_workbench_close({}, { locale })}
        finalFocus={() => undo.current ?? trigger.current ?? false}
        onOpenChange={(next) => !next && setOrigin(undefined)}
      >
        {open && <Review visit={visit} state={state} locale={locale} done={setReceipt} />}
      </ResponsiveDialog>
    </div>
  );
}

function Review({ state, visit, locale, done }: Props & { done: (receipt: Receipt) => void }) {
  const saved = state.saved!;
  const copy = returnCopy[locale];
  const options = { locale };
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<string>();
  const [requested, setRequested] = useState(false);
  const [review, setReview] = useState<{ name: string; edits: ParagraphEdit[] }>();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(new Set<number>());
  const request = useRef<AbortController>(null);
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (review) heading.current?.focus();
  }, [review]);
  const edit = review?.edits[page - 1];

  async function run(action: 'download' | 'apply' | File) {
    if (request.current || !visit.isCurrent() || visit.snapshot() !== state) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    const current = () => !signal.aborted && visit.isCurrent() && visit.snapshot() === state;
    const unavailable = m.studio_document_operation_unavailable({}, options);
    setBusy(true);
    setIssue(undefined);
    setRequested(false);
    try {
      if (action === 'apply' && review) {
        const body = applyParagraphs(state.working.body, review.edits, selected);
        if (!body) return setIssue(copy.limit);
        if (!(await visit.confirmChapter(state, signal))) return setIssue(unavailable);
        if (current()) done(visit.stageChapter(state, body));
        return;
      }
      const source = await chapterCopy(saved);
      if (!current()) return;
      if (typeof source === 'string') return setIssue(copy[source]);
      if (action === 'download') {
        if (!(await visit.confirmChapter(state, signal))) return setIssue(unavailable);
        if (!current()) return;
        downloadLocalBlob(source.file, source.name);
        setRequested(true);
      } else if (action !== 'apply') {
        const edits = await compareChapter(action, source.header, saved, state.working.body);
        if (!current()) return;
        if (typeof edits === 'string') return setIssue(copy[edits]);
        setReview({ name: action.name, edits });
      }
    } catch {
      if (current()) setIssue(action === 'download' ? exportCopy[locale].failed : unavailable);
    } finally {
      request.current = null;
      if (current()) setBusy(false);
    }
  }

  return (
    <div data-private-writing className="grid min-w-0 gap-3 text-sm wrap-anywhere" aria-busy={busy}>
      <p className="text-muted-foreground">
        <RevisionReference value={saved.revisionId} message={m.studio_book_history_version_value} locale={locale} />
      </p>
      {review ? (
        <>
          <p tabIndex={-1} ref={heading} className="font-medium outline-none">
            <bdi>{review.name}</bdi> · {m.changes_title({}, options)} ({review.edits.length})
          </p>
          {edit ? (
            <>
              <CataloguePageNavigation
                page={page}
                pages={review.edits.length}
                onPageChange={setPage}
                disabled={busy}
                labels={{
                  navigation: m.changes_title({}, options),
                  previous: m.search_window_previous({}, options),
                  next: m.search_window_next({}, options),
                  page: (page) => m.library_window_number({ page }, options),
                }}
              />
              <Difference key={page} edit={edit} locale={locale} />
              {edit.target ? (
                <label className="ui-touch-target flex min-h-11 w-fit items-center gap-2 font-medium">
                  <Checkbox
                    disabled={busy}
                    checked={selected.has(edit.index)}
                    onCheckedChange={(checked) => {
                      const next = new Set(selected);
                      if (checked) next.add(edit.index);
                      else next.delete(edit.index);
                      setSelected(next);
                      setIssue(undefined);
                    }}
                  />
                  {copy.take} [{edit.index + 1}]
                </label>
              ) : (
                <p role="status">{copy.local}</p>
              )}
            </>
          ) : (
            <p role="status">{m.studio_comparison_same({}, options)}</p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              className="ui-control"
              type="button"
              disabled={busy}
              onClick={() => {
                setPage(1);
                setReview(undefined);
                setIssue(undefined);
                setSelected(new Set());
              }}
            >
              {m.action_cancel({}, options)}
            </Button>
            {edit && (
              <Button
                className="ui-control"
                type="button"
                disabled={!selected.size || busy}
                onClick={() => void run('apply')}
              >
                {copy.apply} ({selected.size})
              </Button>
            )}
          </div>
        </>
      ) : (
        <>
          <p>{copy.scope}</p>
          <p className="text-muted-foreground">{copy.guide}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              disabled={busy}
              onClick={() => void run('download')}
            >
              <Download />
              {exportCopy[locale].download}
            </Button>
            <input
              hidden
              ref={input}
              type="file"
              accept=".txt"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void run(file);
              }}
            />
            <Button type="button" className="ui-control" disabled={busy} onClick={() => input.current?.click()}>
              <Upload />
              {copy.choose}
            </Button>
          </div>
          {requested && <p role="status">{exportCopy[locale].requested}</p>}
        </>
      )}
      {busy && <p role="status">{m.studio_draft_point_loading({}, options)}</p>}
      {issue && <p role="alert">{issue}</p>}
    </div>
  );
}

function Difference({ edit, locale }: { edit: ParagraphEdit; locale: Locale }) {
  const range = changeRange(edit.before, edit.after);
  const words = new Intl.Segmenter(locale, { granularity: 'word' });
  function passage(text: string) {
    if (range.offset + range.suffix === text.length)
      return (
        <p dir="auto" className="text-base leading-6 whitespace-pre-wrap">
          {text}
        </p>
      );
    const parts = words.segment(text);
    const start = parts.containing(range.offset);
    const end = parts.containing(text.length - range.suffix - 1);
    const left = start?.isWordLike ? start.index : range.offset;
    const right = end?.isWordLike ? end.index + end.segment.length : text.length - range.suffix;
    return (
      <p dir="auto" className="text-base leading-6 whitespace-pre-wrap">
        {text.slice(0, left)}
        <mark className="bg-muted font-bold text-foreground underline decoration-2 underline-offset-4">
          {text.slice(left, right)}
        </mark>
        {text.slice(right)}
      </p>
    );
  }
  return (
    <div
      aria-live="polite"
      className="grid max-h-[42dvh] gap-3 overflow-auto border-y py-3 sm:grid-cols-2 sm:gap-6"
      tabIndex={0}
    >
      {[edit.before, edit.after].map((text, index) => (
        <div key={index} className="min-w-0 space-y-1">
          <h3 className="font-medium text-muted-foreground">
            {index ? returnCopy[locale].returned : m.studio_revision_current({}, { locale })} [{edit.index + 1}]
          </h3>
          {passage(text)}
        </div>
      ))}
    </div>
  );
}
