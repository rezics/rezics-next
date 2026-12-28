import type { DocumentSnapshot } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowLeft, Check, ClipboardPaste } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { KnowledgeDestinationReview } from './authoring-controls';
import type { KnowledgeAuthoringDestination } from './authoring';
import { addClips, clipDraft, type ClipReview, type ReviewedClip } from './connect-clips';
import { connectMemoCopy } from './connect-memo-copy';
import { excerptLabels } from './connect-excerpt-labels';
import { ConnectExcerpts } from './connect-excerpts';
import { revisionAudience } from './revision-audience';
import { RevisionLocation, type RevisionTarget } from './revision-destination';
import { useWritingReview } from './note-autosave';
import { knowledgeControl, memoShortcut } from './workspace';

type NewNote = {
  destination: KnowledgeAuthoringDestination;
  detail?: string | undefined;
  subjectIds: readonly string[];
  target?: never;
};
type SavedNote = { target: RevisionTarget };
type Append = {
  draft: DocumentSnapshot;
  defaultTitle?: never;
  check: () => Promise<'shared' | 'location' | 'failed' | undefined>;
};
type Memo = {
  memo: { shortcut: boolean; state: 'new' | 'pause' | 'full'; editor: () => HTMLElement | false };
  title?: never;
  defaultTitle?: never;
  check?: never;
  target?: never;
};
type Props = {
  reviewing?: (value: boolean) => void;
  locale: string;
  insert: (body: DocumentSnapshot, title: string) => void | 'large' | 'draft';
  disabled?: boolean;
} & (
  | Memo
  | ({ title: string; memo?: never } & (
      | (NewNote & { defaultTitle: string; check?: never })
      | ((NewNote | SavedNote) & Append)
    ))
);

export function PasteConnectClips(props: Props) {
  const [open, setOpen] = useState(false);
  useWritingReview(open, props.reviewing);
  const [addedId, setAddedId] = useState<string>();
  const added = props.check && addedId && props.draft.doc.content?.at(-1)?.attrs?.id === addedId;
  const shortcut = props.memo?.shortcut;
  const opener = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  useLayoutEffect(() => {
    if (open || props.memo || props.disabled || !returning.current) return;
    const frame = requestAnimationFrame(() => {
      returning.current = false;
      if (document.activeElement === document.body) opener.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, props.disabled, props.memo]);
  return (
    <>
      <Button
        ref={opener}
        type="button"
        variant={shortcut ? 'ghost' : 'outline'}
        className={
          shortcut
            ? memoShortcut + ' @max-4xl:min-w-16'
            : props.check
              ? knowledgeControl + ' min-w-11'
              : knowledgeControl
        }
        title={m.knowledge_clip_open()}
        disabled={props.disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          returning.current = false;
          setAddedId(undefined);
          setOpen(true);
        }}
      >
        {added ? (
          <Check aria-hidden />
        ) : (
          <ClipboardPaste aria-hidden className={props.check ? 'max-sm:hidden' : undefined} />
        )}
        {(shortcut || (props.check && !added)) && (
          <span aria-hidden className={shortcut ? '@4xl:hidden' : 'sm:hidden'}>
            Connect
          </span>
        )}
        <span className={shortcut ? '@max-4xl:sr-only' : props.check ? 'max-sm:sr-only' : undefined}>
          {m.knowledge_clip_open()}
        </span>
      </Button>
      {props.check && (
        <span role="status" className="sr-only">
          {added ? m.knowledge_memo_append_added() : ''}
        </span>
      )}
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={m.knowledge_clip_open()}
        description={
          <span className="sr-only">
            {props.memo?.state === 'full' ? connectMemoCopy(props.locale).full : m.knowledge_clip_hint()}
          </span>
        }
        closeLabel={m.editor_workbench_close()}
        className="sm:max-w-2xl"
        finalFocus={() => (props.memo && returning.current ? props.memo.editor() : (opener.current ?? false))}
      >
        {open && (
          <Review
            {...props}
            done={(body) => {
              const id = body.doc.content?.at(-1)?.attrs?.id;
              if (typeof id === 'string') setAddedId(id);
              returning.current = true;
              setOpen(false);
            }}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

function Option({
  checked,
  change,
  children,
}: {
  checked: boolean;
  change: (value: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3 ps-1">
      <Checkbox id={id} className="mt-3" checked={checked} onCheckedChange={change} />
      <label htmlFor={id} className="min-h-11 min-w-0 flex-1 cursor-pointer content-center py-2">
        {children}
      </label>
    </div>
  );
}

function Source({
  clip,
  index,
  update,
  locale,
  edit,
}: {
  clip: ReviewedClip;
  index: number;
  update: (clip: ReviewedClip) => void;
  locale: string;
  edit: () => void;
}) {
  const labels = excerptLabels(locale);
  const article = clip.passages.length === 1 && !clip.passages[0]!.location && !!clip.passages[0]!.text.trim();
  return (
    <fieldset className="min-w-0 space-y-1 pb-2">
      <legend className="w-full text-sm font-medium">
        <span className="me-2 tabular-nums text-muted-foreground">{index + 1}.</span>
        <bdi>{clip.citation}</bdi>
      </legend>
      {clip.matches && <p className="font-medium">{m.knowledge_clip_match({ index: clip.matches })}</p>}
      {article && (
        <div className="flex flex-wrap gap-1">
          <Button type="button" variant="outline" className={knowledgeControl} onClick={edit}>
            {clip.excerpts?.length ? m.notes_week_edit() : labels.open}
          </Button>
          {!!clip.excerpts?.length && (
            <Button
              type="button"
              variant="ghost"
              className={knowledgeControl}
              onClick={() => update({ ...clip, excerpts: [], selected: new Map(), includeURL: false })}
            >
              {labels.clear}
            </Button>
          )}
        </div>
      )}
      {clip.passages.map((piece, number) => (
        <div key={number}>
          <Option
            checked={clip.selected.has(piece)}
            change={(on) => {
              const selected = new Map(clip.selected);
              if (on) selected.set(piece, false);
              else selected.delete(piece);
              update({ ...clip, selected, includeURL: !!selected.size && clip.includeURL });
            }}
          >
            {article && !clip.excerpts?.length && (
              <span className="block text-xs font-medium text-muted-foreground">{labels.full}</span>
            )}
            {piece.location && <span className="block text-xs text-muted-foreground">{piece.location}</span>}
            <span
              dir="auto"
              className="block max-h-40 overflow-auto whitespace-break-spaces text-base leading-relaxed"
              tabIndex={clip.excerpts?.length || piece.text.length > 150 || piece.text.includes('\n') ? 0 : undefined}
            >
              {clip.excerpts?.length
                ? clip.excerpts.map((row) => (
                    <span key={row.start} className="block mb-1">
                      <span className="block text-xs text-muted-foreground">{row.location}</span>
                      {piece.text.slice(row.start, row.end)}
                    </span>
                  ))
                : piece.text || m.knowledge_clip_only()}
            </span>
          </Option>
          {piece.annotation && clip.selected.has(piece) && (
            <div className="ms-7">
              <Option
                checked={!!clip.selected.get(piece)}
                change={(on) => update({ ...clip, selected: new Map(clip.selected).set(piece, on) })}
              >
                {m.knowledge_clip_annotation()}
                <span className="block whitespace-break-spaces text-muted-foreground" dir="auto">
                  {piece.annotation}
                </span>
              </Option>
            </div>
          )}
        </div>
      ))}
      {clip.url &&
        (clip.selected.size ? (
          <Option checked={clip.includeURL} change={(includeURL) => update({ ...clip, includeURL })}>
            {m.knowledge_clip_url()}
            <span dir="ltr" className="block text-muted-foreground">
              {clip.url}
            </span>
          </Option>
        ) : (
          <p dir="ltr" className="ps-8 text-muted-foreground">
            {clip.url}
          </p>
        ))}
    </fieldset>
  );
}

function Review(props: Props & { done: (body: DocumentSnapshot) => void }) {
  const { locale, title, check, target, memo } = props;
  const copy = connectMemoCopy(locale);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  useLayoutEffect(
    () => () => {
      pending.current = false;
    },
    [],
  );
  const [review, setReview] = useState<ClipReview>({ clips: [], bytes: 0, lines: 0 });
  const [editing, edit] = useState<ReviewedClip>();
  const [pasting, setPasting] = useState(true);
  const [input, setInput] = useState('');
  const [preview, setPreview] = useState<ReturnType<typeof clipDraft>>(null);
  const [error, setError] = useState('');
  const refusal = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (preview && error) refusal.current?.focus();
  }, [preview, error]);
  const field = useRef<HTMLTextAreaElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const focus = useRef(0);
  const { clips } = review;

  useLayoutEffect(() => {
    if (editing) return;
    const target = pasting
      ? field.current
      : preview
        ? back.current
        : list.current?.querySelectorAll('fieldset')[focus.current]?.querySelector<HTMLElement>('[role=checkbox]');
    target?.focus({ preventScroll: true });
    const region = target?.closest('fieldset') ?? target;
    region?.scrollIntoView({ block: 'start' });
  }, [pasting, preview, editing]);

  function update(clip: ReviewedClip, next: ReviewedClip) {
    setError('');
    setReview({ ...review, clips: clips.map((item) => (item === clip ? next : item)) });
  }

  async function confirm() {
    if (!preview || props.disabled || pending.current) return;
    if (check) {
      pending.current = true;
      setBusy(true);
      setError('');
      const issue = await check().catch(() => 'failed' as const);
      if (!pending.current) return;
      pending.current = false;
      setBusy(false);
      if (issue === 'shared') return setError(m.knowledge_folder_shared());
      if (issue === 'location')
        return setError(target ? m.knowledge_private_conflict() : m.knowledge_private_structure_changed());
      if (issue) return setError(m.knowledge_private_unavailable());
    }
    const result = props.insert(preview.body, preview.title);
    if (result === 'draft') return setError(m.knowledge_memo_append_changed());
    if (result === 'large') return setError(m.knowledge_memo_insert_large());
    props.done(preview.body);
  }

  function choose() {
    const next = addClips(review, input);
    if (typeof next === 'string')
      return setError(next === 'invalid' ? m.knowledge_clip_invalid() : m.knowledge_clip_limit());
    focus.current = clips.length;
    setReview(next);
    setInput('');
    setError('');
    setPasting(false);
  }

  if (memo?.state === 'full')
    return (
      <p role="status" className="text-sm">
        {copy.full}
      </p>
    );

  if (editing)
    return (
      <ConnectExcerpts
        clip={editing}
        index={clips.indexOf(editing)}
        locale={locale}
        done={(excerpts) => {
          if (excerpts && (excerpts !== editing.excerpts || !editing.selected.size)) {
            update(editing, {
              ...editing,
              excerpts,
              selected: new Map([[editing.passages[0]!, false]]),
              includeURL: false,
            });
          }
          edit(undefined);
        }}
      />
    );

  return (
    <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
      {pasting ? (
        <>
          <label className="block space-y-2">
            <span>{m.knowledge_clip_scope()}</span>
            <Textarea
              ref={field}
              value={input}
              spellCheck={false}
              autoComplete="off"
              dir="auto"
              className="min-h-36 max-h-[28dvh] overflow-auto"
              onChange={(event) => {
                setInput(event.currentTarget.value);
                setError('');
              }}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {!!clips.length && (
              <Button
                type="button"
                variant="outline"
                className={knowledgeControl}
                onClick={() => {
                  setPasting(false);
                  setInput('');
                  setError('');
                }}
              >
                <ArrowLeft aria-hidden />
                {m.notes_transfer_back()}
              </Button>
            )}
            <Button type="button" className={knowledgeControl} disabled={!input.trim()} onClick={choose}>
              {m.knowledge_clip_choose()}
            </Button>
          </div>
        </>
      ) : preview ? (
        <>
          <Button
            ref={back}
            type="button"
            variant="ghost"
            className={knowledgeControl}
            disabled={busy}
            onClick={() => {
              setError('');
              setPreview(null);
            }}
          >
            <ArrowLeft aria-hidden />
            {m.notes_week_edit()}
          </Button>
          <div
            key="preview"
            tabIndex={0}
            className={`space-y-2 overflow-auto border-s-2 border-primary ps-3 pe-2 ${memo ? 'max-h-[40dvh]' : 'max-h-[28dvh] sm:max-h-[40dvh]'}`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 dir="auto" className="text-xl font-semibold">
                {memo ? m.knowledge_memo_new() : check ? m.knowledge_memo_insert_preview() : preview.title}
              </h3>
              {memo && (
                <span className="text-muted-foreground">
                  {copy.sources} · {clips.filter((clip) => clip.selected.size).length}
                </span>
              )}
            </div>
            <p dir="auto" className="whitespace-break-spaces text-base leading-relaxed">
              {preview.text}
            </p>
          </div>
          {props.memo ? (
            <p>
              {copy.review} {props.memo.state === 'pause' && m.notes_pause_limit()}
            </p>
          ) : props.target ? (
            <RevisionLocation target={props.target} locale={locale} />
          ) : (
            <KnowledgeDestinationReview
              locale={locale}
              destination={props.destination}
              detail={props.detail}
              subjectIds={props.subjectIds}
              showSubject
            />
          )}
          {check && !props.target && (
            <p>
              {m.knowledge_private_document_title()} · <bdi>{title || '—'}</bdi>
            </p>
          )}
          {!memo && <p>{check ? revisionAudience(locale).guard : m.knowledge_memo_insert_access()}</p>}
          {busy && <p role="status">{m.knowledge_navigation_preparing()}</p>}
          <Button
            type="button"
            className={knowledgeControl + ' max-w-full whitespace-normal'}
            disabled={busy || props.disabled}
            onClick={() => void confirm()}
          >
            {memo
              ? memo.state === 'pause'
                ? copy.pause
                : copy.start
              : check
                ? m.knowledge_memo_append_confirm()
                : m.knowledge_memo_insert_confirm()}
          </Button>
        </>
      ) : (
        <>
          <p>{m.knowledge_clip_hint()}</p>
          <div ref={list} className="max-h-[40dvh] space-y-3 divide-y divide-border overflow-auto px-1 py-1">
            {clips.map((clip, index) => (
              <Source
                key={index}
                clip={clip}
                index={index}
                locale={locale}
                edit={() => {
                  focus.current = index;
                  edit(clip);
                }}
                update={(next) => update(clip, next)}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className={knowledgeControl}
              disabled={!clips.some((clip) => clip.selected.size)}
              onClick={() => {
                const draft = clipDraft(
                  clips,
                  props.memo ? 'memo' : { title: props.title, defaultTitle: props.defaultTitle },
                );
                if (!draft) return setError(m.knowledge_memo_insert_large());
                setPreview(draft);
              }}
            >
              {m.notes_week_preview()}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={knowledgeControl}
              onClick={() => {
                setError('');
                setPasting(true);
              }}
            >
              {m.knowledge_clip_more()}
            </Button>
          </div>
        </>
      )}
      {error && (
        <p ref={refusal} role="alert" tabIndex={-1} className="font-medium">
          {error}
        </p>
      )}
    </div>
  );
}
