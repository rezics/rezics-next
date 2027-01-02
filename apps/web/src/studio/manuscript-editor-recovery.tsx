import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { usePageResultFocus } from '@rezics/ui/hooks/use-page-result-focus';
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { ChapterChanges } from './chapter-edits-view';
import { chapterEditsCopy } from './chapter-edits-copy';
import type { Side } from './chapter-edits';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ManuscriptComparison } from './manuscript-editor-comparison';
import { ManuscriptReadOnly } from './manuscript-editor-history';
import { writingDeskCopy } from './writing-desk-copy';
import { manuscriptCopy } from './manuscript-editor-copy';
import { documentText } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import {
  exportRawWriting,
  exportWriting,
  PortableWritingError,
  type WritingRepairs,
} from '../threads/portable-writing';
import { portableErrorText, WritingRepairNotice, writingActionClass } from '../threads/portable-writing-feedback';
import { currentClipboard, writeCodeToClipboard } from '../threads/wide-document-copy';
import type { ManuscriptBinding, ManuscriptEditorVisit } from './manuscript-editor-visit';

type Source = NonNullable<Awaited<ReturnType<ManuscriptEditorVisit['readComparison']>>>;
type Comparison = NonNullable<ReturnType<Source>>;
export type ChapterDecision = NonNullable<Awaited<ReturnType<Comparison['keepWorking']>>>;

type Result =
  | { kind: 'pending' }
  | { kind: 'error'; message: string }
  | { kind: 'copied'; repairs: WritingRepairs | null }
  | { kind: 'manual'; repairs: WritingRepairs | null; content: string };

/** Only an explicit copy can move this working snapshot out of the editor. No import or save runs here. */
export function ManuscriptRecovery({
  visit,
  state,
  chapterNumber,
  binding,
  onKeep,
}: {
  visit: ManuscriptEditorVisit;
  chapterNumber?: number | undefined;
  state: ReturnType<ManuscriptEditorVisit['snapshot']>;
  binding: ManuscriptBinding;
  onKeep: (decision?: ChapterDecision) => void;
}) {
  const { locale } = binding;
  const options = { locale };
  const edits = chapterEditsCopy(locale);
  const chapter = visit.selection.kind === 'chapter';
  const [stage, setStage] = useState<'ready' | 'reading'>('ready');
  const priorOutline = useRef(state.outlineConflict);
  const trigger = useRef<HTMLButtonElement>(null);
  const copyDesk = writingDeskCopy[locale];
  const conflict = state.error?.kind === 'stale';
  const [source, setSource] = useState<Source | 'loading' | 'closed' | null>();
  const [expired, setExpired] = useState(false);
  const request = useRef<AbortController | null>(null);
  const latest = useRef<HTMLDivElement>(null);
  const focus = usePageResultFocus(visit);
  const [preview, setPreview] = useState(false);
  const comparison = useMemo(() => (typeof source === 'function' ? source(state) : null), [source, state]);
  useLayoutEffect(() => {
    setStage('ready');
    setPreview(false);
  }, [state]);
  useLayoutEffect(() => {
    if (state.outlineConflict === 'changed' && state.outlineConflict !== priorOutline.current) trigger.current?.focus();
    priorOutline.current = state.outlineConflict;
    setSource(undefined);
    setExpired(false);
    return () => request.current?.abort();
  }, [state.saved, state.outlineConflict, conflict, visit]);
  useLayoutEffect(() => {
    if (comparison) focus.settle(latest.current);
    else if (source === null) focus.settle(trigger.current);
  }, [comparison, source]);
  const [result, setResult] = useState<Result>();
  const field = useRef<HTMLTextAreaElement>(null);
  const { working, snapshot, recovery } = state;
  const current = () => visit.isCurrent() && visit.snapshot() === state;

  useLayoutEffect(
    () =>
      visit.subscribe(() => {
        if (field.current) field.current.value = '';
        setResult(undefined);
      }),
    [visit],
  );
  useLayoutEffect(() => {
    if (result?.kind === 'manual') {
      field.current?.focus();
      field.current?.select();
    }
  }, [result]);

  const ready = conflict && !!state.saved && !state.uploading && snapshot === 'ready';
  useVisibleRead(state.saved, ready && state.outlineConflict !== 'changed' && source === undefined ? 0 : null, () => {
    if (!current()) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSource('loading');
    void visit.readComparison(state, controller.signal).then((build) => {
      if (!controller.signal.aborted && visit.isCurrent()) setSource(() => build);
    });
  });
  function cancel() {
    request.current?.abort();
    setSource('closed');
    setExpired(false);
    setPreview(false);
    setStage('ready');
    requestAnimationFrame(() => trigger.current?.focus());
  }
  async function apply(choices?: ReadonlyMap<number, Side>) {
    if (!comparison || stage !== 'ready' || !current()) return;
    if (document.activeElement instanceof HTMLElement) focus.capture(document.activeElement);
    setStage('reading');
    const receipt = await (choices ? comparison.apply(choices) : comparison.keepWorking());
    if (receipt && visit.isCurrent() && visit.snapshot() === receipt.staged) onKeep(choices ? receipt : undefined);
    else if (current() && !request.current?.signal.aborted) {
      // Another save can arrive while the author is choosing. Retire all choices and refresh once.
      request.current?.abort();
      setSource(undefined);
      setPreview(false);
      setStage('ready');
      setExpired(true);
    }
  }

  async function copy(format: 'text' | 'json') {
    if (!current() || snapshot === 'pending' || result?.kind === 'pending') return;
    setResult({ kind: 'pending' });
    try {
      // A failed snapshot leaves the last valid body behind. Only the editor's actual failed nodes are current.
      let content: string;
      let repairs: WritingRepairs | null = null;
      if (snapshot === 'invalid') {
        if (!recovery || format !== 'json') throw new PortableWritingError('recovery');
        content = exportRawWriting(recovery).content;
      } else if (format === 'text') {
        content = [working.title, documentText(working.body)].filter(Boolean).join('\n\n');
      } else {
        const file = exportWriting(working.body, 'json');
        content = file.content;
        repairs = file.repairs;
      }
      const outcome = await writeCodeToClipboard(content, currentClipboard());
      if (!current()) return;
      setResult(outcome === 'copied' ? { kind: 'copied', repairs } : { kind: 'manual', repairs, content });
    } catch (error) {
      if (!current()) return;
      const code = error instanceof PortableWritingError ? error.code : 'recovery';
      setResult({ kind: 'error', message: portableErrorText(code) });
    }
  }

  const disabled = result?.kind === 'pending' || snapshot === 'pending';
  return (
    <div className="studio-stack" aria-busy={result?.kind === 'pending'}>
      {conflict && !state.outlineConflict && !comparison?.changes && (
        <p role="alert">{manuscriptCopy[locale].conflict}</p>
      )}
      {expired && <p role="alert">{edits.expired}</p>}
      {ready &&
        state.saved &&
        (state.outlineConflict === 'changed' ? (
          <Button
            type="button"
            className="ui-control w-fit"
            ref={trigger}
            onClick={(event) => {
              focus.capture(event.currentTarget);
              visit.continuePrivately(state);
            }}
          >
            {edits.detach}
          </Button>
        ) : comparison ? (
          <div
            tabIndex={-1}
            ref={latest}
            className="studio-stack scroll-mt-24 rounded-lg border p-4"
            data-private-writing
          >
            {comparison.changes ? (
              <ChapterChanges
                changes={comparison.changes}
                chapterNumber={chapterNumber}
                placement={
                  !state.outlineConflict && visit.selection.kind === 'chapter' ? visit.selection.placement : undefined
                }
                base={state.saved}
                latest={comparison.latest}
                locale={locale}
                disabled={stage !== 'ready'}
                cancel={cancel}
                apply={(choices) => void apply(choices)}
              />
            ) : (
              <>
                <h3>{m.studio_revision_current({}, options)}</h3>
                {chapter && <p>{edits.unsafe}</p>}
                <ManuscriptComparison source={working} head={comparison.latest} locale={locale} current={current} />
              </>
            )}
            {stage === 'reading' && <p role="status">{m.studio_workspace_reading_version({}, options)}</p>}
            <NativeDisclosure
              label={
                comparison.changes
                  ? edits.latest + ' · ' + m.studio_workspace_preview({}, options)
                  : m.studio_workspace_preview({}, options)
              }
              onToggle={(event) => setPreview(event.currentTarget.open)}
            >
              {preview && (
                <div className="max-h-[50dvh] overflow-auto">
                  <ManuscriptReadOnly binding={binding} view={comparison.latest} current={current} />
                </div>
              )}
            </NativeDisclosure>
            {chapter ? (
              <NativeDisclosure label={edits.manual}>
                <p>{copyDesk.replace}</p>
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control h-auto whitespace-normal"
                  disabled={stage !== 'ready'}
                  onClick={() => void apply()}
                >
                  {copyDesk.keep}
                </Button>
              </NativeDisclosure>
            ) : (
              <p>{copyDesk.replace}</p>
            )}
            {!comparison.changes && (
              <div className="studio-action-row">
                {!chapter && (
                  <Button
                    type="button"
                    className="ui-control whitespace-normal"
                    disabled={stage !== 'ready'}
                    onClick={() => void apply()}
                  >
                    {copyDesk.keep}
                  </Button>
                )}
                <Button type="button" variant="ghost" className="ui-control" onClick={cancel}>
                  {m.action_cancel({}, options)}
                </Button>
              </div>
            )}
          </div>
        ) : source === 'closed' || source === null ? (
          <div className="studio-action-row">
            {source === null && <p role="alert">{m.studio_document_unavailable({}, options)}</p>}
            <Button
              type="button"
              className="ui-control"
              ref={trigger}
              onClick={(event) => {
                focus.capture(event.currentTarget);
                setSource(undefined);
              }}
            >
              {copyDesk.compare}
            </Button>
          </div>
        ) : (
          <p role="status">{m.studio_workspace_reading_version({}, options)}</p>
        ))}
      <NativeDisclosure label={edits.copy} open={!conflict || snapshot === 'invalid'}>
        <p className="studio-help">{copyDesk.backup}</p>
        {snapshot === 'invalid' ? (
          <>
            <p className="studio-help">{m.thread_portable_raw_warning({}, options)}</p>
            <Button type="button" className={writingActionClass} disabled={disabled} onClick={() => void copy('json')}>
              {m.arc_author_recover_json({}, options)}
            </Button>
          </>
        ) : (
          <div className="studio-action-row">
            <Button
              type="button"
              className={writingActionClass}
              variant="outline"
              disabled={disabled}
              onClick={() => void copy('text')}
            >
              {m.arc_author_recover_text({}, options)}
            </Button>
            <Dialog>
              <DialogTrigger
                render={
                  <Button type="button" variant="outline" className="ui-control h-auto max-w-full whitespace-normal" />
                }
              >
                {m.arc_author_recover_json({}, options)}
              </DialogTrigger>
              <DialogContent className="@container gap-3 sm:max-w-xl">
                <DialogTitle>{m.arc_author_recover_json({}, options)}</DialogTitle>

                <div className="studio-stack">
                  <p className="studio-help">{m.arc_author_recover_help({}, options)}</p>
                  <p className="studio-help">
                    {m.arc_author_paste_hint({ action: m.arc_author_paste_open({}, options) }, options)}
                  </p>
                  <DialogClose
                    render={
                      <Button type="button" variant="outline" className={writingActionClass} disabled={disabled} />
                    }
                    onClick={() => void copy('json')}
                  >
                    {m.thread_portable_copy({}, options)}
                  </DialogClose>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        )}
        {result?.kind === 'error' ? <p role="alert">{result.message}</p> : null}
        {result?.kind === 'copied' ? <p role="status">{m.thread_portable_copied({}, options)}</p> : null}
        {result?.kind === 'manual' ? (
          <>
            <p role="alert">{m.thread_portable_error_copy({}, options)}</p>
            <Textarea
              readOnly
              ref={field}
              value={result.content}
              aria-label={m.thread_portable_copy_hint({}, options)}
              className="min-h-32 max-h-72"
            />
          </>
        ) : null}
        {result && 'repairs' in result && result.repairs ? <WritingRepairNotice repairs={result.repairs} /> : null}
      </NativeDisclosure>
    </div>
  );
}
