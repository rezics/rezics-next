import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Download, FileDown, FileUp } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { downloadLocalBlob } from '../shell/local-download';
import { openPageFile, preparePageFile, type PageReview, type PageWriting } from './first-page-file';
import { pageFileCopy, pageFilename } from './first-page-file-copy';
import { MemoFileLinks } from './memo-file-links';
import { memoDate } from './memo-list';
import { knowledgeControl, knowledgeSummary } from './workspace';

type Props = {
  viewer: string;
  locale: string;
  draft: PageWriting;
  clean: boolean;
  disabled: boolean;
  current: () => boolean;
  apply: (writing: PageWriting) => void;
  editor: () => HTMLElement | false;
};

export function FirstPageRecovery(props: Props) {
  const [snapshot, setSnapshot] = useState<PageWriting>();
  const open = snapshot === props.draft && !props.disabled;
  const opener = useRef<HTMLButtonElement>(null);
  const applied = useRef(false);
  const copy = pageFileCopy[props.locale as Locale] ?? pageFileCopy.en;
  const title = props.clean ? copy.open : copy.keep;
  return (
    <>
      <Button
        type="button"
        ref={opener}
        variant="ghost"
        className={knowledgeControl}
        disabled={props.disabled}
        aria-haspopup="dialog"
        onClick={() => {
          if (!props.current()) return;
          applied.current = false;
          setSnapshot(props.draft);
        }}
      >
        {props.clean ? <FileUp aria-hidden /> : <FileDown aria-hidden />}
        {title}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) setSnapshot(undefined);
        }}
        title={title}
        description={props.clean ? copy.pick : copy.scope}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => (applied.current ? props.editor() : (opener.current ?? false))}
      >
        {open && (
          <FileReview
            {...props}
            finish={(writing) => {
              props.apply(writing);
              applied.current = true;
              setSnapshot(undefined);
            }}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

function FileReview({ viewer, locale, draft, clean, current, disabled, finish }: Props & { finish: Props['apply'] }) {
  const copy = pageFileCopy[locale as Locale] ?? pageFileCopy.en;
  const output = useMemo(() => (clean ? undefined : preparePageFile(draft, viewer)), [clean, draft, viewer]);
  const [input, setInput] = useState<{ name: string; review: PageReview }>();
  const [message, notify] = useState('');
  const [busy, reading] = useState(false);
  const [include, setInclude] = useState(false);
  const [links, setLinks] = useState(false);
  const ticket = useRef(0);
  const picker = useRef<HTMLInputElement>(null);
  const chooseButton = useRef<HTMLButtonElement>(null);
  const manual = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const review = clean ? input?.review : output?.review;
  const sensitive =
    review && (review.hidden || !!review.writing.references.length || !!review.writing.subjectIds.length);
  const showLinks = !sensitive || include;
  const approved = !disabled && !busy && showLinks && (!review?.links.length || links);

  useLayoutEffect(
    () => () => {
      ticket.current++;
    },
    [],
  );
  useLayoutEffect(() => {
    if (input) heading.current?.focus();
    else if (clean && message) chooseButton.current?.focus();
  }, [input, clean, message]);

  async function choose(file: File) {
    if (!current()) return;
    const request = ++ticket.current;
    setInput(undefined);
    setInclude(false);
    setLinks(false);
    notify('');
    reading(true);
    const next = await openPageFile(file, viewer);
    if (ticket.current !== request || !current()) return;
    reading(false);
    if (!next) return notify(copy.invalid);
    setInput({ name: file.name, review: next });
  }

  function download() {
    if (!output || !approved || !current()) return;
    try {
      downloadLocalBlob(new Blob([output.json], { type: 'application/json' }), pageFilename);
      notify(m.noterescue_requested());
    } catch {
      notify(m.noterescue_blocked());
    }
  }

  return (
    <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
      {clean && (
        <>
          <input
            type="file"
            hidden
            accept=".json,application/json"
            ref={picker}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void choose(file);
            }}
          />
          <Button
            type="button"
            className={knowledgeControl}
            ref={chooseButton}
            variant={input ? 'outline' : 'default'}
            disabled={disabled || busy}
            onClick={() => picker.current?.click()}
          >
            {m.noterescue_pick()}
          </Button>
        </>
      )}
      {!clean && !output && <p role="alert">{copy.unsupported}</p>}
      {review && (
        <>
          <div className="space-y-1 border-y border-border py-3">
            <h3 tabIndex={-1} ref={heading} className="text-base font-semibold">
              <bdi>{review.writing.title || m.knowledge_private_default_document()}</bdi>
            </h3>
            <p className="text-xs text-muted-foreground">
              <bdi>{input?.name ?? pageFilename}</bdi> ·{' '}
              <time dateTime={review.createdAt}>{memoDate(review.createdAt, locale)}</time>
            </p>
            {review.text && (
              <p tabIndex={0} className="max-h-24 overflow-auto whitespace-pre-wrap">
                <bdi>{review.text}</bdi>
              </p>
            )}
            {review.tasks.total > 0 && <p className="text-muted-foreground">{m.notes_tasks_left(review.tasks)}</p>}
          </div>
          {!clean && <p>{m.noterescue_private()}</p>}
          {(review.writing.subjectIds.length > 0 || review.writing.references.length > 0) && (
            <details>
              <NativeDisclosureSummary className={knowledgeSummary}>
                {m.knowledge_private_subject_ids()} · {m.knowledge_reference_title()}
              </NativeDisclosureSummary>
              <ul tabIndex={0} className="max-h-28 overflow-auto text-xs">
                {review.writing.subjectIds.map((id) => (
                  <li key={id}>
                    <bdi>{id}</bdi>
                  </li>
                ))}
                {review.writing.references.map((ref) => (
                  <li key={ref.id}>
                    <bdi>
                      {ref.role} · {JSON.stringify(ref.target)}
                    </bdi>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {sensitive && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2">
              <Checkbox checked={include} onCheckedChange={setInclude} disabled={disabled} />
              {copy.include}
            </label>
          )}
          {showLinks && review.links.length > 0 && (
            <MemoFileLinks destinations={review.links} checked={links} change={setLinks} disabled={disabled} />
          )}
          {clean ? (
            <Button
              type="button"
              className={knowledgeControl}
              disabled={!approved}
              onClick={() => {
                if (approved && current()) finish(review.writing);
              }}
            >
              {m.notes_pause_continue()}
            </Button>
          ) : (
            <Button type="button" className={knowledgeControl} disabled={!approved} onClick={download}>
              <Download aria-hidden />
              {m.notes_export_download()}
            </Button>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
      {output && approved && (
        <details className="space-y-2">
          <NativeDisclosureSummary className={knowledgeSummary}>{m.noterescue_manual()}</NativeDisclosureSummary>
          <p>{m.notes_visitor_json_paste()}</p>
          <Textarea
            readOnly
            ref={manual}
            aria-label={m.noterescue_file()}
            value={output.json}
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button
            type="button"
            className={knowledgeControl}
            variant="outline"
            onClick={() => {
              manual.current?.focus();
              manual.current?.select();
            }}
          >
            {m.notes_visitor_select()}
          </Button>
        </details>
      )}
    </div>
  );
}
