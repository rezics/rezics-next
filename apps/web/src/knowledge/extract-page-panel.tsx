import { Link } from '@tanstack/react-router';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { FilePlus2, ArrowUpRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { KnowledgeDestinationReview } from './authoring-controls';
import { pageExcerpt, type PageExcerpt, type PassageReader } from './extract-page';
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
  current: () => boolean;
};
type Review = { excerpt: PageExcerpt; placement: NonNullable<KnowledgePrivateHead['placement']> };

export function ExtractPage({ head, locale, blocked, capture, read, create, retire, pending, insert, current }: Props) {
  const copy = extractCopy[locale as Locale] ?? extractCopy.en;
  const options = { locale: locale as Locale };
  const titleId = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<Review>();
  const [title, setTitle] = useState('');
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

  function close() {
    if (running.current) return;
    setOpen(false);
    if (!retry) {
      setReview(undefined);
      setReceipt(undefined);
      setFailure('');
      setTitle('');
    }
  }

  async function run(action: 'review' | 'create' | 'link') {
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
        placement.placementId !== head.placement?.placementId
      ) {
        if (!retry && !receipt) setReview(undefined);
        setFailure(copy.changed);
        return;
      }
      if (action === 'review') {
        const excerpt = pageExcerpt(source.head.body, passage);
        if (typeof excerpt === 'string') setFailure(copy[excerpt]);
        else {
          setReview({ excerpt, placement });
          setTitle(excerpt.title.length <= 256 ? excerpt.title : '');
        }
        return;
      }
      if (!review) return;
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
          setReceipt(undefined);
          setReview(undefined);
          setTitle('');
        }
        return;
      }
      if (receipt || !title.trim()) return;
      if (
        !retry &&
        (review.placement.structureRevisionId !== placement.structureRevisionId ||
          review.placement.notebookTitle !== placement.notebookTitle ||
          review.placement.notebookSubjectId !== placement.notebookSubjectId)
      ) {
        setFailure(m.knowledge_private_structure_changed({}, options));
        setReview(undefined);
        return;
      }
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
          body: review.excerpt.body,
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
        setReview(undefined);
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
  const trigger = retry ? m.knowledge_private_retry_exact({}, options) : copy.open;
  const { excerpt, placement } = review ?? {};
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
        onClick={() => (retry ? setOpen(true) : void run('review'))}
      >
        <FilePlus2 aria-hidden />
        <span className={retry ? undefined : 'max-sm:sr-only'}>{trigger}</span>
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        finalFocus={() => opener.current ?? false}
        title={receipt ? copy.created : copy.open}
        description={review ? copy.unchanged : copy.hint}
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
          {excerpt && placement && !receipt && (
            <>
              <div className="space-y-1">
                <Label htmlFor={titleId}>{m.knowledge_private_document_title({}, options)}</Label>
                <Input
                  id={titleId}
                  autoComplete="off"
                  value={title}
                  maxLength={256}
                  disabled={busy || !!retry}
                  onChange={(event) => setTitle(event.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.preventDefault();
                  }}
                />
              </div>
              <section className="space-y-2">
                <h3 className="font-medium">
                  {excerpt.selection ? copy.selection : copy.section} · #{excerpt.first + 1}
                  {excerpt.last !== excerpt.first && '–' + (excerpt.last + 1)}
                </h3>
                <div className="max-h-[30dvh] overflow-auto border-s-2 border-border ps-4 text-base" tabIndex={0}>
                  <DocumentBody document={excerpt.body} locale={locale} />
                </div>
              </section>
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
              <Button
                type="button"
                className={knowledgeControl}
                disabled={busy || !title.trim()}
                onClick={() => void run('create')}
              >
                {retry ? m.knowledge_private_retry_exact({}, options) : copy.create}
              </Button>
            </>
          )}
          {receipt && (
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
                  <Button
                    type="button"
                    className={knowledgeControl}
                    disabled={busy || blocked}
                    onClick={() => void run('link')}
                  >
                    {copy.add}
                  </Button>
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
