import { serializeDocument } from '@rezics/document';
import { Link } from '@tanstack/react-router';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { FilePlus2, ArrowUpRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { outlineBody, outlineRows, type Outline } from './blank-outline';
import { outlineCopy } from './blank-outline-copy';
import { OutlineFields } from './blank-outline-fields';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { KnowledgeDestinationReview } from './authoring-controls';
import { pageExcerpt, type PageExcerpt, type PassageReader } from './extract-page';
import { sectionLabels } from './extract-page-labels';
import { matchesSectionCopy, sectionChange, type SectionChange } from './extract-page-section';
import { extractCopy } from './extract-page-copy';
import type { KnowledgePrivateOperations } from './private-page';
import { isKnowledgeId, type KnowledgePrivateHead, type KnowledgeDocumentReceipt } from './private-knowledge';
import { referenceLimit } from './reference-model';
import { knowledgeActionLink, knowledgeControl, KnowledgeIdentity } from './workspace';

type Command = Parameters<KnowledgePrivateOperations['createDocument']>[0];
type Props = {
  head: KnowledgePrivateHead;
  locale: string;
  blocked: boolean;
  capture: () => ReturnType<PassageReader>;
  read: (documentId: string) => Promise<{ head: KnowledgePrivateHead; binding: Command['binding'] } | null>;
  create: KnowledgePrivateOperations['createDocument'];
  retire: (state: 'denied' | 'retired' | 'signed-out') => void;
  pending: (value: boolean) => void;
  insert: (anchor: string, documentId: string, label: string) => boolean;
  stage: (change: SectionChange, source: KnowledgePrivateHead) => boolean;
  current: () => boolean;
};
type Review = { excerpt: PageExcerpt; placement: NonNullable<KnowledgePrivateHead['placement']> };

export function ExtractPage({ head, locale, blocked, capture, read, create, retire, pending, insert, stage, current }: Props) {
  const copy = extractCopy[locale as Locale] ?? extractCopy.en;
  const options = { locale: locale as Locale };
  const labels = sectionLabels[options.locale] ?? sectionLabels.en;
  const [change, setChange] = useState<SectionChange>();
  const titleId = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<Review>();
  const blank = outlineCopy[locale as Locale] ?? outlineCopy.en;
  const [outline, setOutline] = useState<Outline>();
  const [discard, setDiscard] = useState(false);
  const [stale, setStale] = useState(false);
  const [copyTitle, setCopyTitle] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const title = outline ? draftTitle : copyTitle;
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<Command>();
  const [receipt, setReceipt] = useState<KnowledgeDocumentReceipt>();
  const sequence = useRef(0);
  const running = useRef(false);
  const status = useRef<HTMLDivElement>(null);
  useLayoutEffect(
    () => () => {
      sequence.current++;
    },
    [],
  );
  useLayoutEffect(() => {
    if (!busy && (failure || receipt || retry)) status.current?.focus();
  }, [failure, receipt, retry, busy]);

  const written = !!outline && !receipt && !retry && (!!title || outline.rows.some((row) => row.answer));
  useAuthoringDeparture(written, false, head.revisionId, close);
  const stepStart = useRef<HTMLDivElement>(null);
  const outlineButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!outline && !discard) return;
    const start = stepStart.current;
    start?.focus({ preventScroll: true });
    const pane = start?.closest<HTMLElement>('[data-slot="bottom-sheet-body"],[role="dialog"]');
    if (pane) pane.scrollTop = 0;
  }, [outline?.step, discard]);

  function invalidateReview(message: string) {
    if (written) {
      setStale(true);
      if (outline?.step === 'choose') setOutline({ ...outline, step: 'edit' });
    } else if (!retry && !receipt) {
      setReview(undefined);
      setOutline(undefined);
    }
    setFailure(message);
  }

  function reset() {
    setOutline(undefined);
    setDiscard(false);
    setStale(false);
    setReview(undefined);
    setReceipt(undefined);
    setChange(undefined);
    setFailure('');
    setCopyTitle('');
    setDraftTitle('');
  }

  function close() {
    if (running.current) return;
    setOpen(false);
    if (!retry) reset();
  }

  async function run(action: 'review' | 'draft' | 'create' | 'link' | 'inspect' | 'replace') {
    if (running.current || (!retry && blocked) || !current()) return;
    const passage = action === 'review' ? capture() : null;
    const attempt = ++sequence.current;
    const alive = () => sequence.current === attempt && current();
    running.current = true;
    setBusy(true);
    setFailure('');
    setOpen(true);
    try {
      const source = await read(head.documentId);
      if (!alive()) {
        if (sequence.current === attempt) setFailure(copy.changed);
        return;
      }
      if (!source) {
        setFailure(m.knowledge_private_unavailable({}, options));
        return;
      }
      const { placement } = source.head;
      if (
        !placement ||
        source.head.revisionId !== head.revisionId ||
        source.head.sha256 !== head.sha256 ||
        serializeDocument(source.head.body) !== serializeDocument(head.body) ||
        placement.placementId !== head.placement?.placementId
      ) {
        invalidateReview(copy.changed);
        return;
      }
      if (action === 'review') {
        const excerpt = pageExcerpt(source.head.body, passage);
        if (typeof excerpt === 'string') setFailure(copy[excerpt]);
        else {
          setReview({ excerpt, placement });
          setCopyTitle(excerpt.title.length <= 256 ? excerpt.title : '');
        }
        return;
      }
      if (!review) return;
      if ((action === 'inspect' || action === 'replace') && receipt) {
        if (outline || review.excerpt.selection || (action === 'replace' && !change)) return;
        const proof = { excerpt: review.excerpt, receipt, title: title.trim() };
        const child = await read(receipt.documentId);
        if (!alive() || !matchesSectionCopy(head, source.head, child?.head, proof)) {
          setFailure(labels.changed);
          return;
        }
        if (action === 'inspect') {
          const proposal = sectionChange(source.head, proof);
          if (proposal === 'anchored') setFailure(labels.anchored);
          else if (proposal) setChange(proposal);
          else setFailure(labels.blocked);
        } else if (change && stage(change, source.head)) {
          setOpen(false);
          setChange(undefined);
        } else setFailure(labels.changed);
        return;
      }
      if (action === 'link' && receipt) {
        const destination = await read(receipt.documentId);
        if (!alive()) {
          setFailure(copy.linkFailed);
          return;
        }
        if (
          JSON.stringify(source.head.references ?? []) !== JSON.stringify(head.references ?? []) ||
          !destination ||
          destination.head.revisionId !== receipt.revisionId ||
          destination.head.placement?.placementId !== receipt.placementId ||
          destination.head.title !== title.trim() ||
          !insert(review.excerpt.anchor, receipt.documentId, title.trim())
        )
          setFailure(copy.linkFailed);
        else {
          setOpen(false);
          reset();
        }
        return;
      }
      if (receipt || stale) return;
      if (
        !retry &&
        (review.placement.structureRevisionId !== placement.structureRevisionId ||
          review.placement.notebookTitle !== placement.notebookTitle ||
          review.placement.notebookSubjectId !== placement.notebookSubjectId)
      ) {
        invalidateReview(m.knowledge_private_structure_changed({}, options));
        return;
      }
      if (action === 'draft') {
        if (outline?.step === 'choose' && outline.rows.some((row) => row.selected))
          setOutline({ ...outline, step: 'edit' });
        return;
      }
      const body = outline ? outline.preview : review.excerpt.body;
      if (!title.trim() || !body) return;
      const command: Command =
        retry ??
        Object.freeze({
          notebookId: head.notebookId,
          parentPlacementId: placement.placementId,
          structureRevisionId: placement.structureRevisionId,
          subjectId: placement.notebookSubjectId,
          subjectIds: Object.freeze([]),
          requireUnshared: true,
          language: head.language,
          licence: head.licence,
          title: title.trim(),
          body,
          references: Object.freeze([]),
          idempotencyKey: crypto.randomUUID(),
          binding: source.binding,
        });
      pending(true);
      let result;
      try {
        result = await create(command);
      } catch {
        result = { state: 'uncertain' } as const;
      }
      if (sequence.current !== attempt) return;
      if (result.state === 'signed-out' || result.state === 'retired' || result.state === 'denied') {
        retire(result.state);
        return;
      }
      const saved = result.state === 'acknowledged' ? result.receipt : null;
      if (
        saved &&
        saved.notebookId === head.notebookId &&
        saved.documentId !== head.documentId &&
        saved.placementId !== placement.placementId &&
        [saved.documentId, saved.revisionId, saved.placementId, saved.structureRevisionId].every(isKnowledgeId)
      ) {
        setReceipt(saved);
      } else if (result.state === 'acknowledged' || result.state === 'uncertain' || result.state === 'unavailable') {
        setRetry(command);
        return;
      } else {
        if (!outline) setReview(undefined);
        else if (result.state === 'conflict') setStale(true);
        setFailure(
          result.state === 'conflict'
            ? result.reason === 'notebook_shared'
              ? m.knowledge_memo_insert_shared({}, options)
              : m.knowledge_private_structure_changed({}, options)
            : copy.rejected,
        );
      }
      pending(false);
      setRetry(undefined);
    } catch {
      if (alive()) setFailure(m.knowledge_private_unavailable({}, options));
    } finally {
      running.current = false;
      if (sequence.current === attempt) setBusy(false);
    }
  }

  const linkAllowed = (head.references?.length ?? 0) < referenceLimit;
  const trigger = retry ? m.knowledge_private_retry_exact({}, options) : receipt && !blocked ? copy.created : copy.open;
  const { excerpt, placement } = review ?? {};
  const choosing = outline?.step === 'choose';
  const editing = outline?.step === 'edit';
  const canCreate = !outline || !!outline.preview;
  return (
    <>
      <Button
        ref={opener}
        type="button"
        variant="outline"
        className={knowledgeControl + ' min-w-11'}
        disabled={blocked && !retry}
        aria-haspopup="dialog"
        title={trigger}
        onClick={() => (retry || receipt ? setOpen(true) : void run('review'))}
      >
        <FilePlus2 aria-hidden />
        <span className={retry ? undefined : 'max-sm:sr-only'}>{trigger}</span>
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (next || busy) return;
          if (written) setDiscard(!discard);
          else close();
        }}
        finalFocus={() => opener.current ?? false}
        title={change ? labels.open : receipt ? copy.created : outline ? blank.open : copy.open}
        description={change ? m.knowledge_reference_liveHint({}, options) : choosing ? blank.choose : editing ? blank.hint : review ? copy.unchanged : copy.hint}
        closeLabel={m.editor_workbench_close({}, options)}
        className="sm:max-w-xl"
      >
        <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere] sm:space-y-4">
          <div ref={status} tabIndex={-1} className="space-y-2 focus:outline-none empty:hidden">
            {busy && <p role="status">{m.knowledge_private_preparing({}, options)}</p>}
            {retry && <p role="alert">{copy.uncertain}</p>}
            {failure && <p role="alert">{failure}</p>}
            {receipt && (
              <>
                <h3 className="text-lg font-semibold">
                  <bdi>{title.trim()}</bdi>
                </h3>
                <dl>
                  <KnowledgeIdentity
                    label={m.knowledge_private_document_id({}, options)}
                    value={receipt.documentId}
                    locale={locale}
                  />
                </dl>
                <Link
                  className={knowledgeActionLink}
                  to="/knowledge/notebooks/$notebookId/documents/$documentId"
                  params={{ notebookId: receipt.notebookId, documentId: receipt.documentId }}
                  preload={false}
                >
                  {m.knowledge_private_open_document({}, options)}
                  <ArrowUpRight aria-hidden className="ms-1 size-4" />
                </Link>
              </>
            )}
          </div>
          <div tabIndex={-1} ref={stepStart} className="space-y-2 focus:outline-none empty:hidden">
            {discard && (
              <div className="flex flex-wrap gap-2">
                <Button type="button" className={knowledgeControl} onClick={() => setDiscard(false)}>
                  {m.authored_keep_draft({}, options)}
                </Button>
                <Button type="button" className={knowledgeControl} variant="outline" onClick={close}>
                  {m.authored_discard({}, options)}
                </Button>
              </div>
            )}
            {outline && !receipt && !discard && (
              <p className="font-medium">
                {choosing
                  ? copy.section
                  : editing
                    ? m.authored_edit_draft({}, options)
                    : m.authored_preview_draft({}, options)}
              </p>
            )}
          </div>
          {excerpt && placement && !receipt && !discard && (
            <>
              {!retry && !outline && !excerpt.selection && (
                <Button
                  ref={outlineButton}
                  type="button"
                  className={knowledgeControl}
                  variant="outline"
                  disabled={busy || stale}
                  onClick={() => {
                    const rows = outlineRows(excerpt);
                    if (!rows) return setFailure(blank.unavailable);
                    setFailure('');
                    setOutline({ rows, step: 'choose' });
                  }}
                >
                  {blank.open}
                </Button>
              )}
              {!choosing && (
                <div className="space-y-1">
                  <Label htmlFor={titleId}>{m.knowledge_private_document_title({}, options)}</Label>
                  <Input
                    id={titleId}
                    autoComplete="off"
                    value={title}
                    maxLength={256}
                    disabled={busy || !!retry}
                    readOnly={!!outline?.preview}
                    onChange={(event) => (outline ? setDraftTitle : setCopyTitle)(event.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.preventDefault();
                    }}
                  />
                </div>
              )}
              {outline && !outline.preview ? (
                <OutlineFields outline={outline} copy={blank} disabled={busy} change={setOutline} />
              ) : (
                <section className="space-y-2">
                  {!outline && (
                    <h3 className="font-medium">
                      {excerpt.selection ? copy.selection : copy.section} · #{excerpt.first + 1}
                      {excerpt.last !== excerpt.first && '–' + (excerpt.last + 1)}
                    </h3>
                  )}
                  <div
                    className={
                      'border-s-2 border-border ps-4 text-base ' +
                      (outline
                        ? '[&_li]:my-2 [&_li_li]:ms-4 [&_li>input]:me-2 [&_li>input]:border-foreground [&_li>p:first-of-type]:inline'
                        : 'max-h-[30dvh] overflow-auto')
                    }
                    tabIndex={outline ? undefined : 0}
                  >
                    <DocumentBody document={outline?.preview ?? excerpt.body} locale={locale} />
                  </div>
                </section>
              )}
              {!choosing && (
                <>
                  <KnowledgeDestinationReview
                    locale={locale}
                    destination={{
                      notebookId: head.notebookId,
                      notebookTitle: placement.notebookTitle,
                      subjectId: placement.notebookSubjectId,
                      structureRevisionId: placement.structureRevisionId,
                      parentPlacementId: placement.placementId,
                      parentTitle: head.title,
                    }}
                    sourceRevisionId={head.revisionId}
                    subjectIds={[placement.notebookSubjectId]}
                  />
                  <div className="space-y-1 text-muted-foreground">
                    <p>
                      {m.knowledge_private_language({}, options)} · <bdi>{head.language || '—'}</bdi> ·{' '}
                      {m.knowledge_private_licence({}, options)} · <bdi>{head.licence}</bdi>
                    </p>
                    <p>{m.knowledge_memo_insert_access({}, options)}</p>
                  </div>
                </>
              )}
              <div className="flex flex-wrap gap-2">
                {outline && !retry && !(choosing && written) && (
                  <Button
                    type="button"
                    variant="outline"
                    className={knowledgeControl}
                    disabled={busy || (editing && stale)}
                    onClick={() => {
                      if (choosing) {
                        setOutline(undefined);
                        requestAnimationFrame(() => outlineButton.current?.focus());
                      } else setOutline({ rows: outline.rows, step: editing ? 'choose' : 'edit' });
                    }}
                  >
                    {choosing
                      ? m.notes_transfer_back({}, options)
                      : editing
                        ? m.knowledge_out_edit({}, options)
                        : m.authored_edit_draft({}, options)}
                  </Button>
                )}
                {choosing && (
                  <Button
                    type="button"
                    className={knowledgeControl}
                    disabled={busy || stale || !outline.rows.some((row) => row.selected)}
                    onClick={() => void run('draft')}
                  >
                    {written ? m.authored_edit_draft({}, options) : blank.edit}
                  </Button>
                )}
                {editing && (
                  <Button
                    type="button"
                    className={knowledgeControl}
                    disabled={busy || !title.trim()}
                    onClick={() => {
                      const preview = outlineBody(outline.rows);
                      if (!preview) return setFailure(copy.rejected);
                      setOutline({ ...outline, step: 'preview', preview });
                    }}
                  >
                    {m.authored_preview_draft({}, options)}
                  </Button>
                )}
                {canCreate && (
                  <Button
                    type="button"
                    className={knowledgeControl}
                    disabled={busy || stale || !title.trim()}
                    onClick={() => void run('create')}
                  >
                    {retry ? m.knowledge_private_retry_exact({}, options) : copy.create}
                  </Button>
                )}
              </div>
            </>
          )}
          {change && excerpt && (
            <section className="space-y-3 border-t border-border pt-3">
              <p className="font-semibold"><bdi>{head.title}</bdi> · #{excerpt.first + 1}–{excerpt.last + 1}</p>
              <h3 className="font-medium">{labels.remove} · #{excerpt.first + 2}–{excerpt.last + 1}</h3>
              <div tabIndex={0} className="max-h-[26dvh] overflow-auto border-s-2 border-border ps-3 text-base">
                <DocumentBody
                  document={{ ...excerpt.body, doc: { ...excerpt.body.doc, content: excerpt.body.doc.content!.slice(1) } }}
                  locale={locale}
                />
              </div>
              <h3 className="font-medium">{labels.keep} · #{excerpt.first + 1}</h3>
              <div className="border-s-2 border-primary ps-3">
                <DocumentBody
                  document={{ ...excerpt.body, doc: { ...excerpt.body.doc, content: excerpt.body.doc.content!.slice(0, 1) } }}
                  locale={locale}
                />
                <p>{m.knowledge_reference_live({}, options)} · {m.knowledge_reference_role_about({}, options)} · <bdi>{change.title}</bdi></p>
              </div>
              <p>{labels.staged}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" className={knowledgeControl} disabled={busy || blocked || !!failure}
                  onClick={() => void run('replace')}>
                  {labels.apply}
                </Button>
                <Button type="button" variant="outline" className={knowledgeControl} disabled={busy}
                  onClick={() => {
                    setChange(undefined);
                    setFailure('');
                    status.current?.focus();
                  }}>
                  {m.knowledge_reference_cancel({}, options)}
                </Button>
              </div>
            </section>
          )}
          {receipt && !change && (
            <>
              <section className="space-y-2 border-t border-border pt-3">
                <h3 className="font-medium">
                  {m.knowledge_reference_live({}, options)} · {m.knowledge_reference_role_about({}, options)}
                </h3>
                <p>
                  <bdi>{head.title}</bdi> · #{excerpt && excerpt.first + 1}
                </p>
                <p>{copy.link}</p>
                {linkAllowed ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      className={knowledgeControl}
                      disabled={busy || blocked}
                      onClick={() => void run('link')}
                    >
                      {copy.add}
                    </Button>
                    {!outline && excerpt && !excerpt.selection && excerpt.first < excerpt.last && (
                      <Button type="button" variant="outline" className={knowledgeControl}
                        disabled={busy || blocked} onClick={() => void run('inspect')}>
                        {labels.open}
                      </Button>
                    )}
                  </div>
                ) : (
                  <p>{m.knowledge_reference_max({}, options)}</p>
                )}
              </section>
            </>
          )}
        </div>
      </ResponsiveDialog>
    </>
  );
}
