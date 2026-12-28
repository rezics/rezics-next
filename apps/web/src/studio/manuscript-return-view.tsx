import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Download, FileDiff, Undo2, Upload } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { downloadLocalBlob } from '../shell/local-download';
import { graphemePrefix } from '../threads/prose-prefix';
import { ComparedText, comparePassages } from './manuscript-text-diff';
import type { ManuscriptEditorVisit } from './manuscript-editor-visit';
import { exportCopy } from './manuscript-export-copy';
import { applyReview, chapterCopy, reviewLines, type ReviewEdit } from './manuscript-review-file';
import { returnCopy } from './manuscript-return-copy';

type Props = {
  state: ReturnType<ManuscriptEditorVisit['snapshot']>;
  visit: ManuscriptEditorVisit;
  locale: Locale;
};
type Receipt = ReturnType<ManuscriptEditorVisit['stageChapter']>;
const descriptionsPerPage = 4;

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
  const draftLabel = m.studio_revision_current({}, options);
  const sourceLines = useMemo(() => reviewLines(saved), [saved]);
  const compare = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<string>();
  const [requested, setRequested] = useState(false);
  const [shared, setShared] = useState(new Set<number>());
  const [review, setReview] = useState<{ name: string; edits: ReviewEdit[]; lines: string[] }>();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(new Set<number>());
  const request = useRef<AbortController>(null);
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  const error = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (issue && !busy) error.current?.focus();
  }, [issue, busy]);
  useLayoutEffect(() => {
    if (review) heading.current?.focus();
    else compare.current?.focus();
  }, [review]);
  const edit = review?.edits[page - 1];
  const descriptions = typeof sourceLines === 'string' ? [] : sourceLines.descriptions;
  const labels = {
    previous: m.search_window_previous({}, options),
    next: m.search_window_next({}, options),
    page: (page: number) => m.library_window_number({ page }, options),
  };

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
        const body = applyReview(state.working.body, review.edits, selected);
        if (!body) return setIssue(copy.limit);
        if (!(await visit.confirmChapter(state, signal))) return setIssue(unavailable);
        if (current()) done(visit.stageChapter(state, body));
        return;
      }
      const source = await chapterCopy(saved, locale, shared);
      if (!current()) return;
      if (typeof source === 'string') return setIssue(copy[source]);
      if (action === 'download') {
        if (!(await visit.confirmChapter(state, signal))) return setIssue(unavailable);
        if (!current()) return;
        downloadLocalBlob(source.file, source.name);
        setRequested(true);
      } else if (action !== 'apply') {
        const edits = await source.compare(action, state.working.body);
        if (!current()) return;
        if (typeof edits === 'string') {
          if (edits === 'mismatch')
            return setIssue(descriptions.length ? copy.mismatch + ' ' + copy.checkDescriptions : copy.mismatch);
          return setIssue(edits === 'limit' || edits === 'invalid' ? copy[edits] : edits + ' ' + copy.repair);
        }
        setPage(1);
        setReview({ name: action.name, edits, lines: source.lines });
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
      <p className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
        {draftLabel}
        <ResourceIdentifier value={saved.revisionId} label={draftLabel} locale={locale} />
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
                labels={{ ...labels, navigation: m.changes_title({}, options) }}
              />
              <Difference key={page} edit={edit} locale={locale} />
              {review.lines.length > 1 && (
                <ReviewContext lines={review.lines} index={edit.index} label={copy.context} />
              )}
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
                  {edit.description ? copy.takeDescription : copy.take} [{edit.index + 1}]
                </label>
              ) : (
                <p role="status">{edit.description ? copy.localDescription : copy.local}</p>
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
                setShared(new Set());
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
          {typeof sourceLines === 'string' ? (
            <p role="status">{copy[sourceLines]}</p>
          ) : (
            <>
              {sourceLines.mixed && (
                <div className="grid gap-2 border-y py-3">
                  <p className="font-medium">
                    {copy.editable} ({sourceLines.editable}) · {copy.withheld} ({sourceLines.withheld - shared.size})
                  </p>
                  <p>{copy.protected}</p>
                  {sourceLines.example && (
                    <p dir="auto" className="line-clamp-3 text-base leading-6 whitespace-pre-wrap">
                      {graphemePrefix(sourceLines.example, 256)}
                      {sourceLines.example.length > 256 && '…'}
                    </p>
                  )}
                </div>
              )}
              {descriptions.length > 0 && (
                <fieldset className="grid min-w-0 gap-1">
                  <legend className="mb-1 font-medium">
                    {copy.descriptions} ({shared.size}/{descriptions.length})
                  </legend>
                  <p className="text-muted-foreground">{copy.share}</p>
                  <CataloguePageNavigation
                    page={page}
                    pages={Math.ceil(descriptions.length / descriptionsPerPage)}
                    onPageChange={setPage}
                    disabled={busy}
                    labels={{ ...labels, navigation: copy.descriptions }}
                  />
                  <div key={page} className="max-h-[26dvh] space-y-1 overflow-auto px-1">
                    {descriptions
                      .slice((page - 1) * descriptionsPerPage, page * descriptionsPerPage)
                      .map(({ index, text }) => (
                        <label key={index} className="ui-touch-target flex min-h-11 items-start gap-2 py-2">
                          <Checkbox
                            disabled={busy}
                            checked={shared.has(index)}
                            onCheckedChange={(checked) => {
                              const next = new Set(shared);
                              if (checked) next.add(index);
                              else next.delete(index);
                              setShared(next);
                              setRequested(false);
                              setIssue(undefined);
                            }}
                          />
                          <bdi className="min-w-0 whitespace-pre-wrap">{text}</bdi>
                        </label>
                      ))}
                  </div>
                </fieldset>
              )}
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
                <Button
                  ref={compare}
                  type="button"
                  className="ui-control"
                  disabled={busy}
                  onClick={() => input.current?.click()}
                >
                  <Upload />
                  {copy.choose}
                </Button>
              </div>
            </>
          )}
          {requested && <p role="status">{exportCopy[locale].requested}</p>}
        </>
      )}
      {busy && <p role="status">{m.studio_draft_point_loading({}, options)}</p>}
      {issue && (
        <p ref={error} role="alert" tabIndex={-1}>
          {issue}
        </p>
      )}
    </div>
  );
}

function positionPassage(line: HTMLParagraphElement | null) {
  const viewport = line?.parentElement;
  if (viewport && line) viewport.scrollTop = line.offsetTop - viewport.clientHeight / 3;
}

function ReviewContext({ lines, index, label }: { lines: string[]; index: number; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <NativeDisclosure label={label} onToggle={(event) => setOpen(event.currentTarget.open)}>
      {open && (
        <div
          key={index}
          className="relative grid max-h-[24dvh] gap-2 overflow-auto text-base leading-6 whitespace-pre-wrap"
          tabIndex={0}
        >
          {[index - 1, index, index + 1].map((position) => {
            const line = lines[position];
            const target = position === index;
            return line ? (
              <p
                key={position}
                ref={target ? positionPassage : undefined}
                dir="auto"
                className={target ? 'font-medium' : 'text-muted-foreground'}
              >
                {line}
              </p>
            ) : null;
          })}
        </div>
      )}
    </NativeDisclosure>
  );
}

function Difference({ edit, locale }: { edit: ReviewEdit; locale: Locale }) {
  const comparison = useMemo(() => {
    const runs = edit.parts.map((part) => {
      if (part.before !== part.after) return comparePassages(part.before, part.after, locale);
      const same = [{ text: part.before, changed: false }];
      return { before: same, after: same, limited: false };
    });
    return {
      before: runs.flatMap((run) => run.before),
      after: runs.flatMap((run) => run.after),
      limited: runs.some((run) => run.limited),
    };
  }, [edit, locale]);
  return (
    <div
      aria-live="polite"
      className="grid max-h-[42dvh] gap-3 overflow-auto border-y py-3 sm:grid-cols-2 sm:gap-6"
      tabIndex={0}
    >
      {edit.description && <p className="font-medium sm:col-span-2">{m.editor_image_alt({}, { locale })}</p>}
      {edit.parts.some((part) => part.locked) && <p className="sm:col-span-2">{returnCopy[locale].protected}</p>}
      {comparison.limited && <p className="text-muted-foreground sm:col-span-2">{returnCopy[locale].unmarked}</p>}
      {[comparison.before, comparison.after].map((runs, index) => (
        <div key={index} className="min-w-0 space-y-1">
          <h3 className="font-medium text-muted-foreground">
            {index ? returnCopy[locale].returned : m.studio_revision_current({}, { locale })} [{edit.index + 1}]
          </h3>
          <ComparedText runs={runs} />
        </div>
      ))}
    </div>
  );
}
