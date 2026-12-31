import { parseKnowledgeReview, type KnowledgeReview } from '@rezics/client/knowledge-review';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Label } from '@rezics/ui/shadcn/label';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceDetails } from '../resource-details';
import type { UnsharedDestination } from './private-knowledge';
import { referenceCopy } from './reference-copy';
import { sameExactReferenceTarget } from './reference-repair-selection';
import { ReferenceRepairVisit } from './reference-repair';
import {
  forOpenDocument,
  readReferenceReview,
  retainReferenceDecisions,
  type Decisions,
  type ReviewOwner,
  type ReviewRequest,
} from './reference-review';
import { ReferenceReviewItems } from './reference-review-items';
import { KnowledgeIdentity, knowledgeControl } from './workspace';

type Ready = {
  state: 'ready';
  evidence: KnowledgeReview;
  destination: UnsharedDestination | null;
  decisions: Decisions;
  repaired: boolean;
};
type Readback = {
  prior: Ready;
  item: KnowledgeReview['items'][number];
  target: Extract<KnowledgeReview['items'][number]['reference']['target'], { kind: 'revision' }>;
};
type View =
  | { state: 'input' | 'invalid' | 'reading' | 'stale' }
  | { state: 'failed'; request: ReviewRequest; previous?: Readback | undefined }
  | Ready;
type Props = ReviewOwner & {
  row?: { request: ReviewRequest; description: string; refresh: () => void };
};

/** A mounted private visit. No checklist coordinates or decisions enter the router, query cache or storage. */
export function ReferenceReviewPanel(props: Props) {
  const { row, operations, binding, onRetire } = props;
  const locale = props.locale as Locale;
  const options = { locale };
  const copy = referenceCopy(locale);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const ticket = useRef(0);
  const refresh = useRef(false);
  const [view, setView] = useState<View | null>(null);
  const [text, setText] = useState('');
  const [inspection, setInspection] = useState<ComponentProps<typeof ReferenceRepairVisit> | null>(null);
  const id = useId();
  const current = (value: number) => ticket.current === value && props.isCurrent();
  useLayoutEffect(
    () => () => {
      ticket.current++;
    },
    [],
  );
  useLayoutEffect(() => {
    if (view?.state === 'ready' || view?.state === 'stale' || view?.state === 'failed') {
      heading.current?.focus();
      heading.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [view?.state]);

  async function read(request: ReviewRequest, previous?: Readback) {
    if (!props.isCurrent()) return;
    const value = ++ticket.current;
    setView({ state: 'reading' });
    const result = await readReferenceReview({ ...props, isCurrent: () => current(value) }, request).catch(() => ({
      state: 'failed' as const,
    }));
    if (!current(value)) return;
    if (result.state === 'signed-out' || result.state === 'retired') return onRetire(result.state);
    if (result.state === 'failed') return setView({ state: 'failed', request, previous });
    if (result.state !== 'ready') {
      refresh.current = true;
      return setView({ state: 'stale' });
    }
    if (previous) {
      const repaired = result.evidence.items.find((entry) => entry.number === previous.item.number);
      const { id, role, sourceBlockId } = previous.item.reference;
      if (
        repaired?.state !== 'current' ||
        repaired.reference.id !== id ||
        repaired.reference.role !== role ||
        repaired.reference.sourceBlockId !== sourceBlockId ||
        !sameExactReferenceTarget(repaired.reference.target, previous.target)
      ) {
        return setView({ state: 'stale' });
      }
    }
    const decisions: Decisions = previous
      ? retainReferenceDecisions(previous.prior.evidence, result.evidence, previous.prior.decisions)
      : new Map();
    setView({ ...result, decisions, repaired: !!previous });
  }

  function check() {
    const selection = parseKnowledgeReview(text);
    if (!selection || !forOpenDocument(selection, props)) return setView({ state: 'invalid' });
    setText('');
    void read(selection);
  }

  function close() {
    if (inspection) return;
    ticket.current++;
    setText('');
    setView(null);
    if (refresh.current) row?.refresh();
    refresh.current = false;
  }

  function repair(item: KnowledgeReview['items'][number], opener: HTMLButtonElement) {
    if (
      view?.state !== 'ready' ||
      !view.destination ||
      inspection ||
      !props.isCurrent() ||
      operations.repairAdmission !== 'available' ||
      operations.metadataAdmission !== 'available' ||
      item.state !== 'frozen' ||
      item.reference.target.kind !== 'revision'
    )
      return;
    const { source, target } = view.evidence.selection;
    const { reference } = item;
    const value = ticket.current;
    const expected = { viewer: binding.viewer, csrfToken: binding.csrfToken };
    const address = { notebookId: source.notebookId, documentId: source.documentId };
    setInspection({
      locale,
      selection: {
        address,
        sourceRevisionId: source.revisionId,
        sourceSha256: source.sha256,
        referenceId: reference.id,
        role: reference.role,
        ...(reference.sourceBlockId && { sourceBlockId: reference.sourceBlockId }),
        target: item.reference.target,
      },
      visit: {
        expected,
        current: () => current(value),
        read: () => operations.source.read(address, expected),
        inspect: async (locator, notebookId) => {
          if (
            !operations.source.inspectReference ||
            notebookId !== target.notebookId ||
            !('documentId' in locator) ||
            locator.documentId !== target.documentId
          )
            return { state: 'unavailable' };
          return operations.source.inspectReference({ target: locator, notebookId, locale }, expected);
        },
        revise: ({ viewer, csrfToken, credential, ...intent }) =>
          operations.source.revise({ ...intent, binding: { viewer, csrfToken, credential } }),
      },
      backlink: {
        opener,
        position: 0,
        total: 1,
        move: () => {},
        occurrenceDetail: null,
        sourceDetail: null,
        canInspect: false,
        canRepair: true,
        notebookId: target.notebookId,
        targetTitle: view.evidence.previousTitle,
        onRetire,
        separate: null,
        checklist: {
          pinned: item.reference.target,
          current: {
            kind: 'revision',
            documentId: target.documentId,
            revisionId: target.revisionId,
            sha256: target.sha256,
          },
          destination: view.destination,
        },
        returnToDocument: operations.returnToDocument,
        close(changed, saved) {
          if (!current(value)) return;
          setInspection(null);
          if (!changed) return;
          refresh.current = true;
          if (!saved) return setView({ state: 'stale' });
          void read(
            { ...view.evidence.selection, source: { ...source, revisionId: saved.revisionId } },
            { prior: view, item, target: saved.target },
          );
        },
      },
    });
  }

  const evidence = view?.state === 'ready' ? view.evidence : null;
  const repairable =
    view?.state === 'ready' &&
    view.destination &&
    operations.repairAdmission === 'available' &&
    operations.metadataAdmission === 'available';
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={knowledgeControl}
        ref={trigger}
        aria-haspopup="dialog"
        aria-describedby={row?.description}
        onClick={() => {
          if (!props.isCurrent()) return;
          if (row) void read(row.request);
          else setView({ state: 'input' });
        }}
      >
        {row ? m.knowledge_review_row({}, options) : m.knowledge_review_open({}, options)}
      </Button>
      <Dialog
        open={!!view}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <DialogContent
          initialFocus={heading}
          finalFocus={trigger}
          className="min-w-0 gap-3 sm:max-w-3xl [overflow-wrap:anywhere]"
        >
          <div className="flex items-center gap-2 pe-8">
            <DialogTitle tabIndex={-1} ref={heading}>
              {m.knowledge_review_title({}, options)}
            </DialogTitle>
            {evidence && (
              <ResourceDetails label={m.knowledge_review_details({}, options)} locale={locale}>
                {[
                  { label: m.knowledge_review_uses({}, options), save: evidence.selection.source },
                  {
                    label: m.knowledge_review_earlier({}, options),
                    save: { ...evidence.selection.target, ...evidence.selection.previous },
                  },
                  { label: m.knowledge_review_current({}, options), save: evidence.selection.target },
                ].map(({ label, save }) => (
                  <section key={save.revisionId}>
                    <h3 className="font-semibold">{label}</h3>
                    <dl className="grid gap-2 sm:grid-cols-2">
                      <KnowledgeIdentity
                        label={m.knowledge_private_notebook_id({}, options)}
                        value={save.notebookId}
                        locale={locale}
                      />
                      <KnowledgeIdentity label={copy.documentId} value={save.documentId} locale={locale} />
                      <KnowledgeIdentity label={copy.revisionId} value={save.revisionId} locale={locale} />
                      <KnowledgeIdentity label={copy.digest} value={save.sha256} locale={locale} />
                    </dl>
                  </section>
                ))}
              </ResourceDetails>
            )}
          </div>
          {(view?.state === 'input' || view?.state === 'invalid') && (
            <>
              <p className="text-sm">{m.knowledge_review_input({}, options)}</p>
              <Label htmlFor={id}>{m.knowledge_review_paste({}, options)}</Label>
              <Textarea
                id={id}
                value={text}
                spellCheck={false}
                autoComplete="off"
                maxLength={1025}
                className="max-h-40 font-mono text-xs"
                aria-invalid={view.state === 'invalid'}
                onChange={(event) => {
                  setText(event.currentTarget.value);
                  setView({ state: 'input' });
                }}
              />
              {view.state === 'invalid' && <p role="alert">{m.knowledge_review_invalid({}, options)}</p>}
              <Button type="button" className={knowledgeControl} disabled={!text.trim()} onClick={check}>
                {m.knowledge_review_check({}, options)}
              </Button>
            </>
          )}
          {view?.state === 'reading' && <p role="status">{copy.loading}</p>}
          {view?.state === 'stale' && <p role="alert">{m.knowledge_review_stale({}, options)}</p>}
          {view?.state === 'failed' && (
            <>
              <p role="alert">{m.knowledge_review_failed({}, options)}</p>
              <Button type="button" className={knowledgeControl} onClick={() => void read(view.request, view.previous)}>
                {m.knowledge_review_retry({}, options)}
              </Button>
            </>
          )}
          {view?.state === 'ready' && evidence && (
            <>
              <div className="space-y-1 text-sm">
                <p>
                  <span className="text-muted-foreground">{m.knowledge_review_uses({}, options)} · </span>
                  <bdi className="font-medium">{evidence.sourceTitle}</bdi>{' '}
                  <bdi dir="ltr" className="font-mono text-xs text-muted-foreground">
                    {shortenIdentifier(evidence.selection.source.documentId)}
                  </bdi>
                </p>
                <div className="grid gap-1 sm:grid-cols-2 sm:gap-3">
                  {[
                    [
                      m.knowledge_review_earlier({}, options),
                      evidence.previousTitle,
                      evidence.selection.previous.revisionId,
                    ],
                    [
                      m.knowledge_review_current({}, options),
                      evidence.currentTitle,
                      evidence.selection.target.revisionId,
                    ],
                  ].map(([label, title, revisionId]) => (
                    <p key={revisionId}>
                      <span className="text-muted-foreground">{label} · </span>
                      <bdi>{title}</bdi>
                      {evidence.previousTitle === evidence.currentTitle && (
                        <bdi dir="ltr" className="ms-1 font-mono text-xs text-muted-foreground">
                          {shortenIdentifier(revisionId!, [
                            evidence.selection.previous.revisionId,
                            evidence.selection.target.revisionId,
                          ])}
                        </bdi>
                      )}
                    </p>
                  ))}
                </div>
              </div>
              <p className="text-sm text-muted-foreground">{m.knowledge_review_hint({}, options)}</p>
              {evidence.withheld > 0 && (
                <p className="text-sm">{m.knowledge_review_withheld({ count: evidence.withheld }, options)}</p>
              )}
              {!repairable && evidence.items.some((item) => item.state === 'frozen') && (
                <p className="text-sm">{m.knowledge_review_guard({}, options)}</p>
              )}
              {view.repaired && (
                <p role="status" className="text-sm">
                  {m.knowledge_review_saved({}, options)}
                </p>
              )}
              <ReferenceReviewItems
                evidence={evidence}
                decisions={view.decisions}
                change={(decisions) => setView({ ...view, decisions })}
                repair={repairable ? repair : null}
                locale={locale}
              />
            </>
          )}
          {inspection && <ReferenceRepairVisit {...inspection} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
