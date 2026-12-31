import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { documentText, fromPlainText, type DocumentSnapshot } from '@rezics/document';
import { findSnapshotPassages, type EditorEditPositionRestorer, type EditorPassage } from '@rezics/editor';
import { Check, Download, ListPlus, Monitor, Plus, Trash2 } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { m } from '../paraglide/messages.js';
import { AccountEntryActions } from '../session/account-entry-actions';
import { DocumentBody } from '../document-body';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import { MemoFileLinks } from './memo-file-links';
import { visitorDocument } from './memo-text-file';
import { CopyDelivery, type ReviewActions } from './memo-visitor-delivery';
import { MemoComposer } from './memo-composer';
import { StarterLibrary } from './memo-starter-library';
import { getLocale } from '../paraglide/runtime.js';
import { deviceCopy } from './memo-device-copy';
import { DeviceList, type DeviceSelection } from './memo-device-list';
import { useDeviceDraft } from './memo-device-draft';
import { prepareVisitorMemoExport, type VisitorMemoCopy, type VisitorMemoExport } from './memo-visitor-export';
import { selectionFallbackFocus } from './public-selection';
import { knowledgeControl } from './workspace';

type Visit = { locale: string; current: () => boolean };
type VisitorEditor = { key: number; selection?: DeviceSelection; deleted?: boolean; templates?: boolean };

export function MemoVisitor({ startWithTemplates, ...props }: Visit & { startWithTemplates?: boolean }) {
  const [departed, setDeparted] = useState(false);
  const [editor, setEditor] = useState<VisitorEditor>({ key: 0, templates: !!startWithTemplates });
  useLayoutEffect(() => {
    // A page restored from the back-forward cache starts with a new, empty editor.
    const hide = () =>
      flushSync(() => {
        setDeparted(true);
        setEditor({ key: 0 });
      });
    const restore = () => setDeparted(false);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, []);
  if (departed) return null;
  return (
    <AuthoringDepartureBoundary sessionBound={false} fallbackFocus={selectionFallbackFocus}>
      <VisitorDraft
        key={editor.key}
        {...props}
        editor={editor}
        replace={(selection, deleted) => {
          if (props.current())
            setEditor({ key: editor.key + 1, ...(selection && { selection }), ...(deleted && { deleted }) });
        }}
      />
    </AuthoringDepartureBoundary>
  );
}

function VisitorDraft({
  locale,
  current,
  editor,
  replace,
}: Visit & {
  editor: VisitorEditor;
  replace: (selection?: DeviceSelection, deleted?: boolean) => void;
}) {
  const copy = deviceCopy[getLocale()];
  const selection = editor.selection;
  const [initial] = useState(() => selection?.note.body ?? fromPlainText(''));
  const [draft, setDraft] = useState(initial);
  const [starter, setStarter] = useState(false);
  const [blank, setBlank] = useState<EditorPassage>();
  const [panel, setPanel] = useState<'open' | 'keep' | 'delete' | 'templates' | undefined>(
    editor.templates ? 'templates' : undefined,
  );
  const [removed, setRemoved] = useState(!!editor.deleted);
  const [changing, setChanging] = useState(false);
  const [kept, setKept] = useState(false);
  const [review, setReview] = useState(false);
  const pending = useRef(false);
  const requested = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLButtonElement>(null);
  const templates = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const remove = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (panel) returnTo.current = { open: list, delete: remove, keep, templates }[panel].current;
  }, [panel]);
  const composer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!editor.key) return;
    const frame = requestAnimationFrame(() => composer.current?.querySelector<HTMLElement>('.ProseMirror')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [editor.key]);
  const text = useMemo(() => documentText(draft), [draft]);
  const valid = !!text.trim();
  // A visually empty edit can still contain formatting or a concealed block.
  const pristine = !selection && !changing && draft === initial;
  const reveal = useMemo(
    () => (restore: EditorEditPositionRestorer | null) => {
      if (!restore || !blank) return;
      const frame = requestAnimationFrame(() => {
        if (current() && !pending.current) restore(blank);
        setBlank(undefined);
      });
      return () => cancelAnimationFrame(frame);
    },
    [blank, current],
  );
  const device = useDeviceDraft(
    selection && { head: selection.entry, body: selection.note.body },
    draft,
    !changing && valid,
    current,
  );
  const dirty = changing || device.busy || (!kept && !device.stored && (valid || !!device.saved));
  const warning = device.saved ? copy.leave : m.notes_visitor_leave();
  const { requestNavigation } = useAuthoringDeparture(
    () => pending.current || dirty,
    false,
    JSON.stringify([dirty, changing]),
    undefined,
    () => {
      requested.current = false;
    },
    undefined,
    { title: m.knowledge_note_leave_title(), unsaved: warning, pending: warning },
    ({ pathname, search }) => JSON.stringify([pathname, search]),
  );
  const invalidate = () => {
    pending.current = true;
    setBlank(undefined);
    requested.current = false;
    setChanging(true);
    setRemoved(false);
    setKept(false);
    setReview(false);
    setPanel(undefined);
  };
  const shortcut = () => {
    if (!current() || device.busy) return;
    if (pending.current) requested.current = true;
    else if (valid && (!device.saved || device.failure === 'changed')) setPanel('keep');
    else if (valid && device.failure) void device.save();
  };
  function switchMemo(next?: DeviceSelection) {
    setPanel(undefined);
    requestNavigation(() => replace(next));
  }
  const reviewing = review && valid && !changing;
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          ref={list}
          variant="outline"
          className={knowledgeControl}
          aria-haspopup="dialog"
          disabled={device.busy}
          onClick={() => setPanel('open')}
        >
          <Monitor aria-hidden />
          {copy.open}
        </Button>
        {pristine ? (
          <Button
            ref={templates}
            variant="ghost"
            className={knowledgeControl}
            aria-haspopup="dialog"
            disabled={device.busy}
            onClick={() => setPanel('templates')}
          >
            <ListPlus aria-hidden />
            {m.notes_form_title()}
          </Button>
        ) : (
          <Button variant="ghost" className={knowledgeControl} disabled={device.busy} onClick={() => switchMemo()}>
            <Plus aria-hidden />
            {m.knowledge_memo_new()}
          </Button>
        )}
        {starter && text.includes('___') && (
          <Button
            variant="outline"
            className={knowledgeControl}
            disabled={changing}
            onClick={() => {
              if (!pending.current && current()) setBlank(findSnapshotPassages(draft, '___', 0, 1).passages[0]);
            }}
          >
            {m.notes_form_fill()}
          </Button>
        )}
        <p role="status" className="min-w-0 text-sm text-muted-foreground sm:ms-auto">
          {removed
            ? copy.deleted
            : device.busy
              ? copy.saving
              : device.saved
                ? changing || !device.stored
                  ? device.failure || !valid
                    ? ''
                    : copy.saving
                  : copy.saved
                : copy.temporary}
        </p>
      </div>
      <div ref={composer} className="max-lg:[&_[data-reply-mode]:not([data-reply-mode=full])_.ProseMirror]:min-h-40!">
        <MemoComposer
          key={starter ? 'starter' : 'memo'}
          handoff={
            valid && !changing && !device.busy && !device.failure
              ? {
                  baseVersion: device.saved?.head.version ?? null,
                  draft: !device.stored,
                  autosave: !!device.saved,
                  current: () => !pending.current && current(),
                }
              : null
          }
          editPositionRef={reveal}
          value={draft}
          locale={locale}
          onShortcut={shortcut}
          onSnapshotPending={invalidate}
          onSnapshotError={invalidate}
          onChange={(value) => {
            pending.current = false;
            setDraft(value);
            setChanging(false);
            if (requested.current && !device.saved && documentText(value).trim()) setPanel('keep');
            requested.current = false;
          }}
          actions={
            <>
              <Button
                type="button"
                ref={trigger}
                variant="ghost"
                className={knowledgeControl}
                aria-expanded={reviewing}
                aria-haspopup="dialog"
                disabled={!valid || changing}
                onClick={() => {
                  if (!pending.current && current()) setReview(true);
                }}
              >
                <Download aria-hidden />
                {m.notes_visitor_keep()}
              </Button>
              {!device.saved || device.failure === 'changed' ? (
                <Button
                  type="button"
                  ref={keep}
                  className={knowledgeControl}
                  aria-haspopup="dialog"
                  disabled={!valid || changing || device.busy}
                  onClick={() => setPanel('keep')}
                >
                  {device.saved ? copy.another : copy.keep}
                </Button>
              ) : device.failure ? (
                <Button
                  className={knowledgeControl}
                  disabled={!valid || changing || device.busy}
                  onClick={() => void device.save()}
                >
                  {m.knowledge_private_retry_save()}
                </Button>
              ) : null}
            </>
          }
        />
      </div>
      {device.failure && (
        <p role="alert" className="text-sm text-destructive">
          {copy[device.failure]}
        </p>
      )}
      {device.saved && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>{!changing && !valid ? copy.leave : new Date(device.saved.head.updated).toLocaleString(locale)}</span>
          <Button
            ref={remove}
            variant="ghost"
            className={knowledgeControl}
            aria-haspopup="dialog"
            disabled={device.busy || changing || device.failure === 'changed'}
            onClick={() => setPanel('delete')}
          >
            <Trash2 aria-hidden />
            {copy.remove}
          </Button>
        </div>
      )}
      <ResponsiveDialog
        open={!!panel}
        onOpenChange={(next) => {
          if (!next) setPanel(undefined);
        }}
        title={
          panel === 'templates'
            ? m.notes_form_title()
            : panel === 'delete'
              ? copy.remove
              : panel === 'keep'
                ? copy.keep
                : copy.open
        }
        description={panel === 'templates' ? null : panel === 'delete' ? copy.confirm : copy.risk}
        className={panel === 'templates' ? 'sm:max-w-xl' : undefined}
        finalFocus={() =>
          returnTo.current?.isConnected
            ? returnTo.current
            : (composer.current?.querySelector<HTMLElement>('.ProseMirror') ?? false)
        }
        closeLabel={m.editor_workbench_close()}
      >
        {panel === 'templates' ? (
          <StarterLibrary
            disabled={!pristine || device.busy}
            insert={(value) => {
              if (!pristine || pending.current || device.busy || !current()) return false;
              setPanel(undefined);
              setRemoved(false);
              setStarter(true);
              setDraft(value);
              setBlank(findSnapshotPassages(value, '___', 0, 1).passages[0]);
              return true;
            }}
          />
        ) : panel === 'open' ? (
          <DeviceList current={current} locale={locale} open={switchMemo} />
        ) : (
          panel && (
            <div className="space-y-3">
              {panel === 'delete' && dirty && <p className="text-sm">{copy.leave}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" className={knowledgeControl} onClick={() => setPanel(undefined)}>
                  {m.editor_cancel()}
                </Button>
                {panel === 'delete' ? (
                  <Button
                    variant="destructive"
                    className={knowledgeControl}
                    onClick={() => {
                      setPanel(undefined);
                      void device.remove(() => replace(undefined, true));
                    }}
                  >
                    {copy.remove}
                  </Button>
                ) : (
                  <Button
                    className={knowledgeControl}
                    onClick={() => {
                      setPanel(undefined);
                      if (!pending.current) void device.save(true);
                    }}
                  >
                    {device.saved ? copy.another : copy.keep}
                  </Button>
                )}
              </div>
            </div>
          )
        )}
      </ResponsiveDialog>
      {kept && (
        <p role="status" className="flex items-center gap-2 text-sm">
          <Check className="size-4 shrink-0" aria-hidden />
          {m.notes_visitor_kept()}
        </p>
      )}
      <ResponsiveDialog
        open={reviewing}
        onOpenChange={setReview}
        title={m.notes_visitor_keep()}
        description={m.notes_visitor_privacy()}
        finalFocus={() => trigger.current ?? false}
        closeLabel={m.editor_workbench_close()}
      >
        {reviewing && (
          <CopyReview
            draft={draft}
            current={() => !pending.current && current()}
            confirm={() => {
              if (!current() || pending.current) return;
              setKept(true);
              setReview(false);
            }}
          />
        )}
      </ResponsiveDialog>
      <section className="space-y-3 border-t border-border pt-5">
        <h2 className="text-lg font-semibold">{m.notes_visitor_account()}</h2>
        <p className="max-w-prose text-pretty text-sm leading-relaxed text-muted-foreground">{copy.handoff}</p>
        <div
          className="flex flex-wrap gap-2"
          onClick={(event) => {
            if (
              event.defaultPrevented ||
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey ||
              !(event.target instanceof Element)
            )
              return;
            const link = event.target.closest('a');
            if (!link || (!pending.current && !dirty)) return;
            event.preventDefault();
            const destination = link.href;
            requestNavigation(() => {
              if (current()) window.location.assign(destination);
            });
          }}
        >
          <AccountEntryActions returnTo={`/${locale}/knowledge`} primary="sign-in" />
        </div>
      </section>
    </div>
  );
}

function CopyReview({ draft, current, confirm }: ReviewActions & { draft: DocumentSnapshot }) {
  const [revealed, setRevealed] = useState<DocumentSnapshot>();
  const [review, setReview] = useState<{ draft: DocumentSnapshot; result: VisitorMemoExport }>();
  useEffect(() => {
    const controller = new AbortController();
    void prepareVisitorMemoExport(
      () => ({ draft, revealSpoilers: revealed === draft, current }),
      controller.signal,
    ).then((result) => {
      if (!controller.signal.aborted && current()) setReview({ draft, result });
    });
    return () => controller.abort();
  }, [draft, revealed, current]);

  if (review?.draft !== draft) return null;
  const { result } = review;
  if (result.state === 'concealed')
    return (
      <Button type="button" className={knowledgeControl} onClick={() => setRevealed(draft)}>
        {m.notes_export_spoilers()}
      </Button>
    );
  if (result.state === 'invalid') return <p role="alert">{m.notes_visitor_json_limit()}</p>;
  if (result.state !== 'ready' && result.state !== 'copy-only') return null;
  return <FileChoice draft={draft} plain={result} current={current} confirm={confirm} />;
}

function FileChoice({ draft, plain, ...actions }: ReviewActions & { draft: DocumentSnapshot; plain: VisitorMemoCopy }) {
  const [json, setJson] = useState(true);
  const [links, setLinks] = useState(false);
  const structured = useMemo(() => visitorDocument(draft, links), [draft, links]);
  return (
    <div className="min-w-0 space-y-3 text-sm">
      <RadioGroup
        className="flex w-auto flex-wrap gap-x-4 gap-y-1"
        aria-label={m.notes_export_format()}
        value={json ? 'json' : 'txt'}
        onValueChange={(next) => setJson(next === 'json')}
      >
        <label className="flex min-h-11 cursor-pointer items-center gap-2 font-medium">
          <RadioGroupItem value="json" />
          {m.thread_portable_format_json()}
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 font-medium">
          <RadioGroupItem value="txt" />
          {m.thread_portable_format_text()}
        </label>
      </RadioGroup>
      {json ? (
        structured ? (
          <>
            <p className="text-pretty text-muted-foreground">{m.notes_visitor_json()}</p>
            <div
              className="max-h-44 min-w-0 overflow-auto rounded-lg border border-border p-3 [overflow-wrap:anywhere]"
              tabIndex={0}
            >
              <DocumentBody document={structured.preview} />
            </div>
            {structured.mentions > 0 && <p>{m.thread_portable_mentions({ count: structured.mentions })}</p>}
            {structured.omitted > 0 && <p>{m.notes_visitor_omitted()}</p>}
            {structured.destinations.length > 0 && (
              <MemoFileLinks destinations={structured.destinations} checked={links} change={setLinks} />
            )}
            <CopyDelivery key={links ? 'links' : 'labels'} result={structured.file} json {...actions} />
          </>
        ) : (
          <>
            <p role="alert">{m.notes_visitor_json_limit()}</p>
            {links && (
              <Button type="button" variant="outline" className={knowledgeControl} onClick={() => setLinks(false)}>
                {m.notes_visitor_without_links()}
              </Button>
            )}
          </>
        )
      ) : (
        <>
          <p className="text-pretty text-muted-foreground">{m.notes_visitor_format()}</p>
          <CopyDelivery key="txt" result={plain} json={false} {...actions} />
        </>
      )}
    </div>
  );
}
