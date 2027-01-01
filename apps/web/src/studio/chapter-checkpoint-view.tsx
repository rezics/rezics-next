import type { ChapterProblem } from './use-chapter-recovery';
import type { WritingDialog } from './manuscript-controls';
import { documentTextOutsideSpoilers } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Download, Undo2, Upload } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { downloadLocalBlob } from '../shell/local-download';
import { PortableWritingError } from '../threads/portable-writing';
import { ResourceIdentifier } from '../resource-identifier';
import { chapterBackup, chapterBasis, readChapterBackup, type ChapterReview } from './chapter-checkpoint';
import { checkpointCopy } from './chapter-checkpoint-copy';
import { manuscriptCopy } from './manuscript-editor-copy';
import type { ManuscriptEditorVisit } from './manuscript-editor-visit';
import { exportCopy } from './manuscript-export-copy';
import { returnCopy } from './manuscript-return-copy';
import { ComparedText, comparePassages } from './manuscript-text-diff';
import { RevisionReference } from './version-reference';

type Props = {
  visit: ManuscriptEditorVisit;
  chapterNumber?: number | undefined;
  state: ReturnType<ManuscriptEditorVisit['snapshot']>;
  locale: Locale;
  author: string;
  book: string;
};
type Receipt = Awaited<ReturnType<ManuscriptEditorVisit['restoreChapter']>>;
const control = 'ui-control max-w-full h-auto whitespace-normal';

export function ChapterCheckpoint({ dialog, ...props }: Props & { dialog: WritingDialog }) {
  const { state, locale } = props;
  const copy = checkpointCopy(locale);
  const [receipt, setReceipt] = useState<Receipt>();
  const undo = useRef<HTMLButtonElement>(null);
  const { open, close, target, restore } = dialog;
  const applied = receipt?.staged === state;
  useLayoutEffect(() => {
    if (!applied) setReceipt(undefined);
  }, [applied]);
  return (
    <>
      {applied && (
        <div className="studio-action-row basis-full">
          <p role="status" className="max-w-prose">
            {returnCopy[locale].applied}
          </p>
          <Button
            ref={undo}
            type="button"
            className={control}
            variant="outline"
            onClick={() => {
              receipt.undo();
              restore();
            }}
          >
            <Undo2 />
            {m.editor_undo({}, { locale })}
          </Button>
        </div>
      )}
      <ResponsiveDialog
        open={open}
        title={copy.entry}
        description={props.book}
        className="sm:max-w-2xl"
        closeLabel={m.editor_workbench_close({}, { locale })}
        finalFocus={() => undo.current ?? target()}
        onOpenChange={(next) => !next && close()}
      >
        {open && <BackupDialog {...props} done={setReceipt} />}
      </ResponsiveDialog>
    </>
  );
}

function BackupDialog({
  visit,
  state,
  locale,
  author,
  chapterNumber,
  done,
}: Props & { done: (receipt: Receipt) => void }) {
  const { saved, working } = state;
  const { selection } = visit;
  const copy = checkpointCopy(locale);
  const options = { locale };
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<string>();
  const [requested, setRequested] = useState(false);
  const [review, setReview] = useState<ChapterReview>();
  const request = useRef<AbortController>(null);
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const redact = () => {
      if (host.current) host.current.hidden = true;
      request.current?.abort();
    };
    visit.signal.addEventListener('abort', redact, { once: true });
    return () => {
      visit.signal.removeEventListener('abort', redact);
      request.current?.abort();
    };
  }, [visit]);
  useLayoutEffect(() => {
    if (review) heading.current?.focus();
  }, [review]);
  if (selection.kind !== 'chapter') return null;
  const placement = selection.placement;
  const canRestore =
    state.phase === 'editing' &&
    !state.error &&
    !state.copiedFrom &&
    (saved !== null || (!state.dirty && visit.canStartFromFile()));

  async function run(action: 'download' | 'restore' | File) {
    if (request.current || !visit.isCurrent() || visit.snapshot() !== state || selection.kind !== 'chapter') return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    const current = () => !signal.aborted && visit.isCurrent() && visit.snapshot() === state;
    const unavailable = m.studio_document_operation_unavailable({}, options);
    setBusy(true);
    setIssue(undefined);
    setRequested(false);
    try {
      if (action === 'restore') {
        if (!canRestore || !review?.matches) return;
        const receipt = await visit.restoreChapter(state, review.writing, signal);
        // Staging itself dismisses the dialog and aborts its reads. Only the staged state owns undo.
        if (receipt && visit.isCurrent() && visit.snapshot() === receipt.staged) done(receipt);
        else if (current()) setIssue(manuscriptCopy[locale].stale);
        return;
      }
      const basis = await chapterBasis(author, selection, saved);
      if (!current()) return;
      if (action === 'download') {
        const result = await chapterBackup(basis, working);
        if (!current()) return;
        if (typeof result === 'string') return setIssue(copy[result]);
        downloadLocalBlob(result.blob, result.name);
        setRequested(true);
      } else {
        const result = await readChapterBackup(action, basis);
        if (!current()) return;
        if (typeof result === 'string') return setIssue(copy[result]);
        setReview(result);
      }
    } catch (error) {
      if (current())
        setIssue(
          error instanceof PortableWritingError
            ? copy.limit
            : action === 'download'
              ? exportCopy[locale].failed
              : unavailable,
        );
    } finally {
      request.current = null;
      if (current()) setBusy(false);
    }
  }
  return (
    <div ref={host} data-private-writing className="grid min-w-0 gap-3 text-sm wrap-anywhere" aria-busy={busy}>
      <div>
        <p className="font-semibold">
          {chapterNumber ? (
            <>{m.atlas_reader_chapter({ chapter: chapterNumber.toLocaleString(locale) }, options)} · </>
          ) : null}
          <bdi>{placement?.title ?? saved?.title ?? manuscriptCopy[locale].newChapter}</bdi>
          {placement?.language && (
            <>
              {' '}
              · <bdi>{placement.language}</bdi>
            </>
          )}
        </p>
        {saved ? (
          <p className="text-muted-foreground">
            <RevisionReference value={saved.revisionId} message={m.studio_book_history_version_value} locale={locale} />
            {placement && (
              <>
                {' '}
                · {m.studio_draft_point_occurrence({}, options)}{' '}
                <ResourceIdentifier
                  value={placement.occurrenceId}
                  label={m.studio_draft_point_occurrence({}, options)}
                  locale={locale}
                />
              </>
            )}
          </p>
        ) : (
          <p>{copy.blank}</p>
        )}
      </div>
      {review ? (
        <>
          <p tabIndex={-1} ref={heading} className="font-medium scroll-mt-4">
            {new Date(review.created).toLocaleString(locale)}
            {review.base ? ' · ' + (review.matches ? copy.same : copy.older) : null}
          </p>
          <Preview state={state} review={review} locale={locale} />
          {review.matches && canRestore && <p>{copy.warning}</p>}
          <div className="studio-action-row">
            <Button
              type="button"
              variant="outline"
              className={control}
              disabled={busy}
              onClick={() => {
                setReview(undefined);
                setIssue(undefined);
              }}
            >
              {m.action_cancel({}, options)}
            </Button>
            {review.matches && canRestore && (
              <Button type="button" className={control} disabled={busy} onClick={() => void run('restore')}>
                {copy.apply}
              </Button>
            )}
          </div>
        </>
      ) : (
        <>
          <p>
            {copy.current} ·{' '}
            <strong>
              <bdi>{working.title || m.threads_untitled({}, options)}</bdi>
            </strong>
          </p>
          <p>{copy.private}</p>
          <p className="text-muted-foreground">{copy.scope}</p>
          <div className="studio-action-row">
            <Button
              type="button"
              className={control}
              variant={state.dirty ? 'default' : 'outline'}
              disabled={busy}
              onClick={() => void run('download')}
            >
              <Download />
              {copy.download}
            </Button>
            {canRestore && (
              <>
                <input
                  type="file"
                  ref={input}
                  hidden
                  accept=".json,application/json"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = '';
                    if (file) void run(file);
                  }}
                />
                <Button
                  type="button"
                  className={control}
                  variant={state.dirty ? 'outline' : 'default'}
                  disabled={busy}
                  onClick={() => input.current?.click()}
                >
                  <Upload />
                  {copy.choose}
                </Button>
              </>
            )}
          </div>
          {requested && <p role="status">{exportCopy[locale].requested}</p>}
        </>
      )}
      {busy && <p role="status">{m.studio_draft_point_loading({}, options)}</p>}
      {issue && <p role="alert">{issue}</p>}
    </div>
  );
}

export function ChapterRecoveryIssue({
  problem,
  state,
  locale,
  focus,
}: Pick<Props, 'state' | 'locale'> & { problem: ChapterProblem; focus: () => void }) {
  const options = { locale };
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (problem === 'unavailable')
    return (
      <p role="status" className="max-w-prose text-sm">
        {m.studio_tab_unavailable({}, options)}
      </p>
    );
  const { copy } = problem;
  const title = m.studio_tab_compare({}, options);
  const description = copy.uncertain ? m.studio_tab_unknown({}, options) : m.studio_tab_conflict({}, options);
  return (
    <div className="studio-action-row text-sm">
      <p role="status" className="max-w-prose">
        {description}
      </p>
      <Button ref={trigger} type="button" variant="outline" className={control} onClick={() => setOpen(true)}>
        {title}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={description}
        closeLabel={m.editor_workbench_close({}, options)}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-2xl"
      >
        {open &&
          (problem.current() ? (
            <div data-private-writing className="grid min-w-0 gap-3 text-sm wrap-anywhere">
              <p>{m.thread_draft_dated({ date: new Date(copy.created).toLocaleString(locale) }, options)}</p>
              <Preview state={state} review={copy} locale={locale} />
              <div className="studio-action-row">
                <Button type="button" variant="outline" className={control} onClick={() => setOpen(false)}>
                  {m.action_cancel({}, options)}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  className={control}
                  onClick={() => {
                    if (!problem.current()) return setOpen(false);
                    problem.resolve();
                    requestAnimationFrame(focus);
                  }}
                >
                  {m.thread_draft_discard({}, options)}
                </Button>
              </div>
            </div>
          ) : (
            <p role="alert">{m.studio_document_operation_unavailable({}, options)}</p>
          ))}
      </ResponsiveDialog>
    </div>
  );
}

function Preview({
  state,
  review,
  locale,
}: Pick<Props, 'state' | 'locale'> & { review: Pick<ChapterReview, 'writing'> }) {
  const copy = checkpointCopy(locale);
  const comparison = useMemo(
    () =>
      comparePassages(
        documentTextOutsideSpoilers(state.working.body).join('\n'),
        documentTextOutsideSpoilers(review.writing.body).join('\n'),
        locale,
        true,
        88,
      ),
    [state, review, locale],
  );
  return (
    <>
      <div className="grid gap-3 border-y py-3 sm:grid-cols-2">
        {[state.working, review.writing].map(({ title }, i) => (
          <div key={i} className="min-w-0">
            <p className="text-muted-foreground">
              {i ? copy.entry : copy.current}
              {!i && state.dirty ? ' · ' + m.studio_workspace_unsaved({}, { locale }) : null}
            </p>
            <h3 className="font-semibold">
              <bdi>{title || m.threads_untitled({}, { locale })}</bdi>
            </h3>
            <ComparedText runs={i ? comparison.after : comparison.before} />
          </div>
        ))}
        {comparison.limited && <p className="text-muted-foreground sm:col-span-2">{returnCopy[locale].unmarked}</p>}
      </div>
      <div
        role="region"
        aria-label={m.thread_portable_preview({}, { locale })}
        tabIndex={0}
        className="min-w-0 max-h-[24dvh] overflow-auto rounded-md bg-muted/40 p-3"
      >
        <DocumentBody document={review.writing.body} locale={locale} />
      </div>
    </>
  );
}
