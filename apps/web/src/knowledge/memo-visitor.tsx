import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { documentText, fromPlainText, type DocumentSnapshot } from '@rezics/document';
import { Check, Download } from 'lucide-react';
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
import { prepareVisitorMemoExport, type VisitorMemoCopy, type VisitorMemoExport } from './memo-visitor-export';
import { selectionFallbackFocus } from './public-selection';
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
    <AuthoringDepartureBoundary sessionBound={false} fallbackFocus={selectionFallbackFocus}>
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
