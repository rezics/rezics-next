import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { documentText, fromPlainText, type DocumentSnapshot } from '@rezics/document';
import { Check, Copy, Download } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { AccountEntryActions } from '../session/account-entry-actions';
import { downloadLocalBlob } from '../shell/local-download';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import { currentClipboard, writeCodeToClipboard } from '../threads/wide-document-copy';
import { MemoComposer } from './memo-composer';
import { prepareVisitorMemoExport, type VisitorMemoCopy, type VisitorMemoExport } from './memo-visitor-export';
import { knowledgeControl } from './workspace';

type Visit = { locale: string; current: () => boolean };

export function MemoVisitor(props: Visit) {
  const [departed, setDeparted] = useState(false);
  useLayoutEffect(() => {
    // A page restored from the back-forward cache starts with a new, empty editor.
    const hide = () => flushSync(() => setDeparted(true));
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
    <AuthoringDepartureBoundary sessionBound={false}>
      <VisitorDraft {...props} />
    </AuthoringDepartureBoundary>
  );
}

function VisitorDraft({ locale, current }: Visit) {
  const [draft, setDraft] = useState(() => fromPlainText(''));
  const [changing, setChanging] = useState(false);
  const [kept, setKept] = useState(false);
  const [review, setReview] = useState(false);
  const pending = useRef(false);
  const requested = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const text = useMemo(() => documentText(draft), [draft]);
  const valid = !!text.trim();
  const dirty = changing || (valid && !kept);
  const { requestNavigation } = useAuthoringDeparture(
    () => pending.current || dirty,
    false,
    JSON.stringify([dirty, changing]),
    undefined,
    () => {
      requested.current = false;
    },
    undefined,
    { title: m.knowledge_note_leave_title(), unsaved: m.notes_visitor_leave(), pending: m.notes_visitor_leave() },
    ({ pathname, search }) => JSON.stringify([pathname, search]),
  );
  const invalidate = () => {
    pending.current = true;
    requested.current = false;
    setChanging(true);
    setKept(false);
    setReview(false);
  };
  const open = () => {
    if (!current()) return;
    if (pending.current) requested.current = true;
    else setReview(true);
  };
  const reviewing = review && valid && !changing;
  return (
    <div className="min-w-0 space-y-4">
      <p className="text-pretty text-muted-foreground">{m.notes_visitor_notice()}</p>
      <div className="max-lg:[&_[data-reply-mode]:not([data-reply-mode=full])_.ProseMirror]:min-h-40!">
        <MemoComposer
          value={draft}
          locale={locale}
          onShortcut={open}
          onSnapshotPending={invalidate}
          onSnapshotError={invalidate}
          onChange={(value) => {
            pending.current = false;
            setDraft(value);
            setChanging(false);
            setReview(requested.current);
            requested.current = false;
          }}
          actions={
            <Button
              type="button"
              ref={trigger}
              className={knowledgeControl}
              aria-expanded={reviewing}
              aria-haspopup="dialog"
              disabled={!valid || changing}
              onClick={open}
            >
              <Download aria-hidden />
              {m.notes_visitor_keep()}
            </Button>
          }
        />
      </div>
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
        description={m.notes_visitor_format()}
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
        <p className="max-w-prose text-pretty text-sm leading-relaxed text-muted-foreground">
          {m.notes_visitor_import({ transfer: m.notes_transfer_title(), files: m.notes_transfer_import() })}
        </p>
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

const deliveryMessage = {
  requested: () => m.thread_portable_download_started(),
  blocked: () => m.thread_portable_error_download(),
  copying: () => m.notes_visitor_copying(),
  copied: () => m.notes_visitor_paste(),
  partial: () => m.thread_portable_copy_hint(),
  denied: () => m.thread_portable_error_copy(),
};
type Delivery = keyof typeof deliveryMessage;

type ReviewActions = { current: () => boolean; confirm: () => void };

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
  if (result.state !== 'ready' && result.state !== 'copy-only') return null;
  return <CopyDelivery result={result} current={current} confirm={confirm} />;
}

function CopyDelivery({ result, current, confirm }: ReviewActions & { result: VisitorMemoCopy }) {
  const { text } = result;
  const file = result.state === 'ready' ? result : null;
  const [delivery, setDelivery] = useState<Delivery>();
  const selection = useRef<HTMLTextAreaElement>(null);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function select() {
    selection.current?.focus();
    selection.current?.select();
  }
  async function copy() {
    if (!current()) return;
    setDelivery('copying');
    const copied = await writeCodeToClipboard(text, currentClipboard());
    if (!mounted.current || !current()) return;
    setDelivery(copied === 'copied' ? 'copied' : 'denied');
    if (copied !== 'copied') select();
  }
  function download() {
    if (!file || !current()) return;
    try {
      if (!('download' in HTMLAnchorElement.prototype)) throw new Error('No browser download');
      downloadLocalBlob(new Blob([file.bytes], { type: file.mediaType }), file.filename);
      setDelivery('requested');
    } catch {
      setDelivery('blocked');
      select();
    }
  }

  return (
    <div className="min-w-0 space-y-3 text-sm">
      {file === null && <p role="alert">{m.notes_visitor_limit()}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          className={knowledgeControl}
          disabled={!file || delivery === 'copying'}
          onClick={download}
        >
          <Download aria-hidden />
          {m.notes_export_download()} .txt
        </Button>
        <Button
          type="button"
          variant="outline"
          className={knowledgeControl}
          disabled={delivery === 'copying'}
          onClick={copy}
        >
          <Copy aria-hidden />
          {m.notes_export_copy()}
        </Button>
      </div>
      {delivery && <p role="status">{deliveryMessage[delivery]()}</p>}
      <Textarea
        readOnly
        autoComplete="off"
        spellCheck={false}
        aria-label={m.thread_portable_export_preview()}
        ref={selection}
        className="h-44 max-h-64 [field-sizing:fixed] text-base"
        dir="auto"
        value={text}
        onCopy={({ currentTarget }) => {
          if (!current() || delivery === 'copying') return;
          const complete =
            currentTarget.selectionStart === 0 && currentTarget.selectionEnd === currentTarget.value.length;
          setDelivery(complete ? 'copied' : 'partial');
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" className={knowledgeControl} variant="ghost" onClick={select}>
          {m.notes_visitor_select()}
        </Button>
        {(delivery === 'requested' || delivery === 'copied') && (
          <Button type="button" className={knowledgeControl} variant="outline" onClick={confirm}>
            {m.notes_visitor_confirm()}
          </Button>
        )}
      </div>
    </div>
  );
}
