import { useRouter } from '@tanstack/react-router';
import { productAnchor } from '../product-entry-navigation';
import { flushSync } from 'react-dom';
import { FactPreview } from './fact-preview';
import { factCitation } from './fact-citation';
import { privateDocumentLink, referenceAddressLimit } from './reference-paste';
import { isKnowledgeId, privateDocumentHref } from './private-knowledge';
import type { KnowledgeMediaSelection } from '@rezics/definitions/knowledge-media';
import { useKnowledgeImageRenderer } from './media-view';
import {
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { focusPassage } from './scroll-to-passage';
import { ArrowUp, ExternalLink } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Input } from '@rezics/ui/shadcn/input';
import type { DocumentSnapshot } from '@rezics/document';
import { DocumentBody } from '../document-body';
import { readingHref } from '../conversations/addresses';
import { candidateContext } from '../features/catalogue/candidate-context';
import { valueCitations } from '../features/catalogue/value-address';
import { valueExplanationHref } from '../features/catalogue/value-explanation-href';
import { subjectHref } from '../subject/subject-href';
import { knowledgeExactHref, knowledgeLiveHref, type KnowledgePublicProvenance } from './public-read';
import { KnowledgeDetails, KnowledgeIdentity, KnowledgeValue, knowledgeLink } from './workspace';
import { m } from '../paraglide/messages.js';
import { PassagePreview } from './passage-preview';
import type { FollowInlineReference } from './reference-quick';
import { referenceCopy } from './reference-copy';
import {
  componentReferenceId,
  visitReferenceNodes,
  referenceLabel,
  type KnowledgeReference,
  type KnowledgeReferenceTarget,
} from './reference-model';
import type { ReferenceInspection, ReferenceInspector } from './reference-read';
import { inspectKnowledgePublicReferenceRequest } from './reference-server';
import { PrivateSourceComparison } from './public-comparison';

export const referenceControl = 'ui-control text-start leading-snug';
export const referenceInput = 'min-w-0 w-full max-w-full text-foreground';
const publicInspector: ReferenceInspector = (input) => inspectKnowledgePublicReferenceRequest({ data: input });
type InspectionContext = {
  reference: KnowledgeReference;
  target: KnowledgeReferenceTarget;
  notebookId: string | null;
};
type ReferenceWorkspace = {
  sourceKey: string;
  context: InspectionContext;
  result: ReferenceInspection | { state: 'loading' } | null;
};

/** The native source manifest is the disclosure authority. No target metadata is inferred or cached here. */
export function ReferenceIdentity({ reference, locale }: { reference: KnowledgeReference; locale: string }) {
  const copy = referenceCopy(locale);
  const target = reference.target;
  const options = { locale: locale as never };
  return (
    <dl className="grid min-w-0 gap-2 text-sm [overflow-wrap:anywhere]">
      <div>
        <dt className="font-medium">{copy.role}</dt>
        <dd>{copy.roles[reference.role]}</dd>
      </div>
      {reference.sourceBlockId !== undefined ? (
        <KnowledgeIdentity locale={locale} label={copy.sourceBlock} value={reference.sourceBlockId} />
      ) : null}
      {target === null ? (
        <div>
          <dd>{copy.unavailable}</dd>
        </div>
      ) : target.kind === 'fact' ? (
        <>
          <KnowledgeIdentity locale={locale} label={copy.subjectId} value={target.subjectId} />
          <KnowledgeValue label={m.candidate_field({}, options)} value={target.property} />
          <KnowledgeIdentity locale={locale} label={m.catalogue_statement_id({}, options)} value={target.statementId} />
          <KnowledgeValue label={m.value_proposal_revision({}, options)} value={target.revision} />
          <KnowledgeIdentity locale={locale} label={m.value_proposal_release({}, options)} value={target.release} />
        </>
      ) : target.kind === 'conversation' ? (
        <>
          <KnowledgeValue label={copy.kind} value={copy.turn} />
          <KnowledgeIdentity locale={locale} label={copy.conversationId} value={target.conversationId} />
          <KnowledgeIdentity locale={locale} label={copy.revisionId} value={target.revisionId} />
          <KnowledgeIdentity locale={locale} label={copy.messageId} value={target.messageId} />
        </>
      ) : (
        <>
          <div>
            <dt className="font-medium">{copy.kind}</dt>
            <dd>{target.kind === 'subject' ? copy.subject : target.kind === 'document' ? copy.live : copy.exact}</dd>
          </div>
          <KnowledgeIdentity
            locale={locale}
            label={target.kind === 'subject' ? copy.subjectId : copy.documentId}
            value={target.kind === 'subject' ? target.subjectId : target.documentId}
          />
          {target.kind === 'revision' && (
            <>
              <KnowledgeIdentity locale={locale} label={copy.revisionId} value={target.revisionId} />
              <KnowledgeIdentity locale={locale} label={copy.digest} value={target.sha256} />
              {target.blockId !== undefined && (
                <KnowledgeIdentity locale={locale} label={copy.blockId} value={target.blockId} />
              )}
            </>
          )}
        </>
      )}
    </dl>
  );
}

export function KnowledgeReuseProvenance({
  provenance,
  locale,
  openInNewTab = false,
}: {
  provenance: KnowledgePublicProvenance & { sha256?: string };
  openInNewTab?: boolean;
  locale: string;
}) {
  const copy = referenceCopy(locale);
  const options = { locale: locale as never };
  const href = knowledgeExactHref(locale, provenance.documentId, provenance.revisionId, {
    sha256: provenance.sourceSha256,
    publicationId: provenance.publicationId,
  });
  return (
    <div className="min-w-0 space-y-3 border-t border-border pt-3">
      <h4 className="text-sm font-medium">{m.knowledge_history_provenance({}, options)}</h4>
      <KnowledgeDetails label={copy.details}>
        <dl className="min-w-0 space-y-2">
          <KnowledgeIdentity locale={locale} label={copy.documentId} value={provenance.documentId} />
          <KnowledgeIdentity locale={locale} label={copy.revisionId} value={provenance.revisionId} />
          <KnowledgeIdentity
            locale={locale}
            label={m.knowledge_publication_identity({}, options)}
            value={provenance.publicationId}
          />
          <KnowledgeIdentity
            locale={locale}
            label={m.knowledge_history_source_digest({}, options)}
            value={provenance.sourceSha256}
            peers={provenance.sha256 ? [provenance.sha256] : []}
          />
          {provenance.sha256 && (
            <KnowledgeIdentity
              locale={locale}
              label={m.knowledge_history_public_digest({}, options)}
              value={provenance.sha256}
              peers={[provenance.sourceSha256]}
            />
          )}
        </dl>
      </KnowledgeDetails>
      <a
        href={href}
        className={knowledgeLink}
        {...(openInNewTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      >
        {openInNewTab ? m.revision_history_open_exact({}, options) : m.knowledge_history_source({}, options)}
      </a>
    </div>
  );
}

export function referenceHref(reference: KnowledgeReference, locale: string): string | null {
  const target = reference.target;
  if (!target || target.kind === 'fact') return null;
  if (target.kind === 'subject') return subjectHref({ id: target.subjectId, label: '' }, locale).href;
  if (target.kind === 'conversation')
    return readingHref(locale, { id: target.conversationId, revisionId: target.revisionId }, target.messageId);
  if (target.kind === 'document') return knowledgeLiveHref(locale, target.documentId);
  return knowledgeExactHref(locale, target.documentId, target.revisionId, target);
}

export function ConversationTurnPreview({
  locale,
  result,
}: {
  locale: string;
  result: Extract<ReferenceInspection, { state: 'turn' }>;
}) {
  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <h4 className="font-semibold">{result.title}</h4>
      <p className="text-sm font-medium">{result.speaker}</p>
      <DocumentBody document={result.body} locale={locale} visitKey={JSON.stringify(result.target)} />
    </div>
  );
}

function moveTo(element: HTMLElement | null) {
  if (!element?.getClientRects().length || element.closest('[hidden], [inert], [aria-hidden="true"]')) return;
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: 'center' });
}

type ReadingPlaces = {
  prefix: string;
  markers: Map<string, number[]>;
  componentIds: Map<string, string>;
  labels: Map<string, string>;
};

type PublicReferenceReading = {
  onRecheckReference?: ((id: string) => void) | undefined;
  copyLocked?: boolean;
  onInspecting?: ((pending: boolean) => void) | undefined;
};

/** Only compare the names, roles and scopes the reader sees together. */
function sourceChoices(labels: Map<string, string>, references: readonly KnowledgeReference[], open: string) {
  const exact = references.flatMap(({ id, role, target }) =>
    target?.kind === 'revision' ? [{ ...target, role, label: labels.get(id) || open }] : [],
  );
  const revisions = identityPeers(
    exact,
    (row) => row.revisionId,
    (row) => [row.label, row.role, row.blockId !== undefined],
  );
  const blocks = identityPeers(
    exact.filter((row) => row.blockId !== undefined),
    (row) => row.blockId!,
    (row) => [row.label, row.role, row.revisionId],
  );
  return ({ revisionId, blockId }: Extract<KnowledgeReferenceTarget, { kind: 'revision' }>) =>
    [
      revisions.has(revisionId) && shortenIdentifier(revisionId, revisions.get(revisionId)),
      blockId && blocks.has(blockId) && shortenIdentifier(blockId, blocks.get(blockId)),
    ]
      .filter(Boolean)
      .join(' · ');
}

/** One selected target at a time. Body rendering intentionally has no reference expansion controls. */
export function KnowledgeReferenceList({
  body,
  references = [],
  locale,
  inspect = publicInspector,
  privateTargets = false,
  followInline,
  localNotebookId,
  inspectable = true,
  openInNewTab = false,
  linkToPublicFact = false,
  embedded = false,
  places,
  onRecheckReference,
  copyLocked = false,
  onInspecting,
  sourcePassage,
  actions,
}: {
  body: DocumentSnapshot;
  references?: readonly KnowledgeReference[] | undefined;
  locale: string;
  inspect?: ReferenceInspector | undefined;
  privateTargets?: boolean;
  followInline?: RefObject<FollowInlineReference | null> | undefined;
  localNotebookId?: string | undefined;
  inspectable?: boolean | 'facts';
  openInNewTab?: boolean;
  /** Private notes can return to the public evidence after a matching anonymous inspection. */
  linkToPublicFact?: boolean;
  /** An enclosing landmark already identifies this embedded reference preview. */
  embedded?: boolean;
  places?: ReadingPlaces;
  sourcePassage?: (reference: KnowledgeReference) => string | undefined;
  actions?: (reference: KnowledgeReference, description?: string, distinction?: string) => ReactNode;
} & PublicReferenceReading) {
  const copy = referenceCopy(locale);
  const router = useRouter({ warn: false });
  const heading = useId();
  const notebookField = useId();
  const [workspace, setWorkspace] = useState<ReferenceWorkspace | null>(null);
  const [notebookId, setNotebookId] = useState('');
  const inspectionRegion = useRef<HTMLElement>(null);
  const inspectionHeader = useRef<HTMLDivElement>(null);
  const inspectedBody = useRef<HTMLDivElement>(null);
  const [missingBlock, setMissingBlock] = useState(false);
  const opening = useRef<{ control: HTMLButtonElement; sourceKey: string; enter: 'focus' | 'scroll' | null } | null>(
    null,
  );
  const key = JSON.stringify([
    body,
    references,
    locale,
    privateTargets,
    localNotebookId,
    inspectable,
    linkToPublicFact,
  ]);
  const current = useRef({ key: '', generation: 0, active: true, context: null as InspectionContext | null });
  if (current.current.key !== key) {
    current.current.key = key;
    current.current.generation++;
    current.current.context = null;
    setWorkspace(null);
    setNotebookId('');
  }
  useLayoutEffect(() => {
    current.current.active = true;
    function retireFact() {
      if (current.current.context?.target.kind !== 'fact') return;
      current.current.generation++;
      current.current.context = null;
      flushSync(() => setWorkspace(null));
    }
    window.addEventListener('pagehide', retireFact);
    return () => {
      window.removeEventListener('pagehide', retireFact);
      current.current.active = false;
      current.current.generation++;
      current.current.context = null;
    };
  }, []);
  const activeWorkspace = workspace?.sourceKey === key ? workspace : null;
  const reference = activeWorkspace?.context.reference;
  const result = activeWorkspace?.result ?? null;
  const checkingDocument =
    result?.state === 'loading' && (reference?.target?.kind === 'revision' || reference?.target?.kind === 'document');
  useLayoutEffect(() => {
    if (!onInspecting || !checkingDocument) return;
    onInspecting(true);
    return () => onInspecting(false);
  }, [onInspecting, checkingDocument]);
  useLayoutEffect(() => {
    const origin = opening.current;
    if (!origin) return;
    if (origin.sourceKey !== key) {
      opening.current = null;
      return;
    }
    if (!reference || origin.enter === null) return;
    if (origin.enter === 'focus' && origin.control.ownerDocument.activeElement === origin.control)
      inspectionRegion.current?.focus({ preventScroll: true });
    inspectionRegion.current?.scrollIntoView?.({ block: 'start' });
    origin.enter = null;
  }, [key, reference]);
  function openInspection(event: MouseEvent<HTMLButtonElement>, item: KnowledgeReference, notebook: string | null) {
    const control = event.currentTarget;
    opening.current = {
      control,
      sourceKey: key,
      enter: event.detail === 0 && control.ownerDocument.activeElement === control ? 'focus' : 'scroll',
    };
    setNotebookId('');
    void read(item, notebook);
  }
  useImperativeHandle(followInline ?? null, (): FollowInlineReference => (event, id) => {
    if (!privateTargets || !localNotebookId || inspectable !== true || copyLocked) return;
    const item = references.find((row) => row.id === id && row.target?.kind === 'document');
    if (item) openInspection(event, item, localNotebookId);
  });
  function currentInspection(generation: number, context: InspectionContext) {
    return (
      current.current.active &&
      current.current.generation === generation &&
      current.current.key === key &&
      current.current.context === context
    );
  }
  function changeNotebook(value: string) {
    setNotebookId(value);
    // Changing the destination retires even a pending result. Retyping an old ID is not a read.
    current.current.generation++;
    current.current.context = null;
    setWorkspace((previous) => previous && { ...previous, result: null });
  }
  async function read(item: KnowledgeReference, privateNotebook: string | null) {
    if (!current.current.active || current.current.key !== key || !item.target || item.target.kind === 'subject')
      return;
    const target: KnowledgeReferenceTarget = { ...item.target };
    const context: InspectionContext = {
      reference: { ...item, target },
      target,
      notebookId: privateNotebook,
    };
    const generation = ++current.current.generation;
    current.current.context = context;
    setMissingBlock(false);
    setWorkspace({ sourceKey: key, context, result: { state: 'loading' } });
    try {
      const next = await inspect({ target: context.target, locale, notebookId: context.notebookId });
      if (!currentInspection(generation, context)) return;
      if (
        onRecheckReference &&
        privateNotebook === null &&
        (target.kind === 'revision' || target.kind === 'document') &&
        (next.state === 'denied' || next.state === 'not-found')
      ) {
        // Only the citing publication can supply a new projection, including any withdrawn labels.
        onRecheckReference(item.id);
        return;
      }
      const matches =
        target.kind === 'fact'
          ? (next.state === 'fact' || next.state === 'changed') && factCitation(next.target) === factCitation(target)
          : next.state !== 'fact' && next.state !== 'changed';
      setWorkspace({ sourceKey: key, context, result: matches ? next : { state: 'unavailable' } });
    } catch {
      if (currentInspection(generation, context))
        setWorkspace({ sourceKey: key, context, result: { state: 'unavailable' } });
    }
  }
  const privateLink =
    notebookId && typeof window !== 'undefined' ? privateDocumentLink(notebookId.trim(), window.location.origin) : null;
  const privateAddress =
    privateLink &&
    reference?.target &&
    'documentId' in reference.target &&
    privateLink.documentId === reference.target.documentId
      ? privateLink.notebookId
      : isKnowledgeId(notebookId)
        ? notebookId
        : null;
  const blockId = reference?.target?.kind === 'revision' ? reference.target.blockId : undefined;
  function jumpToBlock() {
    const body = inspectedBody.current;
    if (!body || blockId === undefined) return;
    setMissingBlock(!focusPassage(body, blockId, inspectionHeader.current));
  }
  function close(event: MouseEvent<HTMLButtonElement> | KeyboardEvent<HTMLElement>) {
    const origin = opening.current;
    opening.current = null;
    current.current.generation++;
    current.current.context = null;
    setWorkspace(null);
    setNotebookId('');
    if (origin?.sourceKey !== key || !origin.control.isConnected) return;
    if (event.detail === 0) origin.control.focus();
    else origin.control.scrollIntoView?.({ block: 'center' });
  }
  const selectingSource = embedded && !!actions;
  const labels = useMemo(
    () => places?.labels ?? (selectingSource ? readingPlaces(body, references).labels : undefined),
    [places, selectingSource, body, references],
  );
  if (!references.length) return null;
  const distinguish =
    (onRecheckReference || selectingSource) && labels ? sourceChoices(labels, references, copy.open) : undefined;
  const evidenceHref =
    linkToPublicFact && openInNewTab && result?.state === 'fact'
      ? valueExplanationHref(
          {
            id: result.target.subjectId,
            title: result.title,
            property: result.target.property,
            statement: result.target.statementId,
            context: candidateContext,
          },
          locale,
        ) + valueCitations
      : undefined;
  const linkProps = openInNewTab ? { target: '_blank', rel: 'noopener noreferrer' } : {};
  const newTabHint = openInNewTab && (
    <>
      <ExternalLink aria-hidden className="ms-1 size-4 shrink-0" />
      <span className="sr-only"> {m.catalogue_context_new_tab({}, { locale: locale as never })}</span>
    </>
  );
  return (
    <section className="min-w-0 space-y-4 border-t border-border pt-5" aria-labelledby={embedded ? undefined : heading}>
      {!embedded && (
        <h3 id={heading} className="text-base font-semibold">
          {copy.title} ({references.length})
        </h3>
      )}
      <ol className="min-w-0 divide-y divide-border">
        {references.map((item, index) => {
          const href = referenceHref(item, locale);
          const isFact = item.target?.kind === 'fact';
          const label = isFact
            ? copy.fact
            : !item.target
              ? ''
              : labels
                ? labels.get(item.id)
                : referenceLabel(body, item.id);
          const number = index + 1;
          const distinction = item.target?.kind === 'revision' ? distinguish?.(item.target) : undefined;
          const summary = onRecheckReference ? `${heading}-citation-${number}` : undefined;
          const description = summary && `${summary}-number ${summary}`;
          const documentTarget = item.target?.kind === 'revision' || item.target?.kind === 'document';
          const passage =
            sourcePassage && (isFact || item.target?.kind === 'revision') ? `${heading}-passage-${number}` : undefined;
          const marker =
            places && item.sourceBlockId && places.markers.has(item.sourceBlockId)
              ? `${places.prefix}-source-${number}`
              : undefined;
          return (
            <li
              key={item.id}
              id={places && `${places.prefix}-entry-${number}`}
              tabIndex={places ? -1 : undefined}
              className="min-w-0 space-y-2 py-4 focus:outline-2 focus:outline-offset-2 focus:outline-ring"
              data-reference-id={item.id}
              data-block-id={places?.componentIds.get(item.id)}
            >
              <div id={passage} className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
                <div id={marker && `${marker}-label`} className="flex items-baseline gap-2">
                  {(places || privateTargets || (sourcePassage && item.target?.kind === 'revision')) && (
                    <span
                      id={summary && `${summary}-number`}
                      className="shrink-0 whitespace-nowrap text-sm tabular-nums text-muted-foreground"
                    >
                      [{number}]
                    </span>
                  )}
                  {!href && label && <bdi className="font-medium">{label}</bdi>}
                  {href && (
                    <a
                      href={productAnchor(router, href)}
                      {...linkProps}
                      aria-describedby={description}
                      className={`${knowledgeLink} min-w-0 min-h-11 font-medium`}
                    >
                      <bdi>
                        {label || copy.open}
                        {privateTargets && ` · ${m.library_publication_view({}, { locale: locale as never })}`}
                      </bdi>
                      {newTabHint}
                    </a>
                  )}
                </div>
                <p id={summary} className="text-sm text-muted-foreground">
                  {copy.roles[item.role]} ·{' '}
                  {item.target === null ? (
                    <span>
                      {onRecheckReference
                        ? m.knowledge_history_reference_unavailable({}, { locale: locale as never })
                        : copy.unavailable}
                    </span>
                  ) : item.target.kind === 'fact' ? (
                    m.ctxw_global({}, { locale: locale as never })
                  ) : item.target.kind === 'subject' ? (
                    copy.subject
                  ) : item.target.kind === 'conversation' ? (
                    copy.turn
                  ) : item.target.kind === 'document' ? (
                    copy.live
                  ) : (
                    copy.exact
                  )}
                  {(actions || onRecheckReference) && item.target?.kind === 'revision' && (
                    <> · {item.target.blockId === undefined ? copy.whole : copy.passage}</>
                  )}
                  {distinction && (
                    <>
                      {' '}
                      ·{' '}
                      <bdi dir="ltr" className="font-mono text-xs">
                        {distinction}
                      </bdi>
                    </>
                  )}
                </p>
                {passage && <PassagePreview text={sourcePassage?.(item)} />}
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                {marker && (
                  <Button
                    type="button"
                    variant="link"
                    className={`${referenceControl} px-0`}
                    onClick={(event) => moveTo(event.currentTarget.ownerDocument.getElementById(marker))}
                  >
                    <ArrowUp aria-hidden />
                    {m.knowledge_reference_return_passage({}, { locale: locale as never })}
                  </Button>
                )}
                {onRecheckReference && !item.target && (
                  <Button
                    type="button"
                    variant="outline"
                    className={referenceControl}
                    aria-describedby={description}
                    disabled={copyLocked}
                    onClick={() => onRecheckReference(item.id)}
                  >
                    {m.knowledge_retry({}, { locale: locale as never })}
                  </Button>
                )}
                {privateTargets && localNotebookId && inspectable === true && documentTarget && (
                  <Button
                    type="button"
                    variant="outline"
                    className={referenceControl}
                    disabled={copyLocked}
                    aria-describedby={passage}
                    onClick={(event) => openInspection(event, item, localNotebookId)}
                  >
                    {m.knowledge_outline_read({}, { locale: locale as never })}
                  </Button>
                )}
                {(inspectable === true || (inspectable === 'facts' && isFact)) &&
                item.target &&
                item.target.kind !== 'subject' ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={referenceControl}
                    disabled={documentTarget && copyLocked}
                    aria-describedby={description ?? passage}
                    onClick={(event) => openInspection(event, item, null)}
                  >
                    {isFact
                      ? copy.factCheck
                      : privateTargets && localNotebookId && documentTarget
                        ? copy.publicMode
                        : copy.inspect}
                  </Button>
                ) : null}
                {actions?.(item, passage, distinction)}
              </div>
              {item.target && !isFact && (
                <KnowledgeDetails label={copy.details}>
                  <ReferenceIdentity reference={item} locale={locale} />
                </KnowledgeDetails>
              )}
            </li>
          );
        })}
      </ol>
      {reference ? (
        <section
          ref={inspectionRegion}
          data-reference-inspection=""
          tabIndex={-1}
          className="min-w-0 scroll-mt-[var(--shell-header-height,0px)] space-y-4 border-t border-border pt-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          aria-label={copy.inspect}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            event.stopPropagation();
            close(event);
          }}
        >
          <div
            ref={inspectionHeader}
            className="sticky top-[var(--shell-rail-top,var(--shell-header-height,0px))] z-10 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background py-2"
          >
            <span className="text-sm font-medium">
              {(places || privateTargets) && `[${references.findIndex((item) => item.id === reference.id) + 1}] `}
              {!result
                ? copy.inspect
                : activeWorkspace?.context.notebookId == null
                  ? copy.publicMode
                  : copy.privateMode}
            </span>
            <Button type="button" variant="outline" className={referenceControl} onClick={close}>
              {copy.close}
            </Button>
          </div>
          {reference.target?.kind !== 'fact' && (
            <KnowledgeDetails label={copy.details}>
              <ReferenceIdentity reference={reference} locale={locale} />
            </KnowledgeDetails>
          )}
          {privateTargets && reference.target && 'documentId' in reference.target ? (
            <KnowledgeDetails label={copy.privateMode}>
              {localNotebookId && (
                <Button
                  type="button"
                  variant="outline"
                  className={referenceControl}
                  onClick={() => {
                    setNotebookId('');
                    void read(reference, localNotebookId);
                  }}
                >
                  {m.knowledge_backlinks_current_notebook({}, { locale: locale as never })}
                </Button>
              )}
              <label htmlFor={notebookField} className="block text-sm font-medium">
                {m.knowledge_reference_privateAddress({}, { locale: locale as never })}
              </label>
              <Input
                id={notebookField}
                className={referenceInput}
                value={notebookId}
                maxLength={referenceAddressLimit + 1}
                autoComplete="off"
                onChange={(event) => changeNotebook(event.currentTarget.value)}
              />
              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className={referenceControl}
                  onClick={() => {
                    setNotebookId('');
                    void read(reference, null);
                  }}
                >
                  {copy.publicMode}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={referenceControl}
                  disabled={!privateAddress}
                  onClick={() => privateAddress && void read(reference, privateAddress)}
                >
                  {copy.privateMode}
                </Button>
              </div>
            </KnowledgeDetails>
          ) : null}
          {result?.state === 'loading' ? (
            <p role="status">{copy.loading}</p>
          ) : result?.state === 'fact' || result?.state === 'changed' ? (
            <>
              <FactPreview locale={locale} result={result}>
                {evidenceHref && (
                  <a
                    href={productAnchor(router, evidenceHref)}
                    {...linkProps}
                    className={`${knowledgeLink} min-h-11 text-sm md:pointer-fine:min-h-7`}
                  >
                    {m.value_why({}, { locale: locale as never })}
                    {newTabHint}
                  </a>
                )}
              </FactPreview>
              <KnowledgeDetails label={copy.details}>
                <ReferenceIdentity reference={reference} locale={locale} />
              </KnowledgeDetails>
            </>
          ) : result?.state === 'turn' ? (
            <ConversationTurnPreview locale={locale} result={result} />
          ) : result?.state === 'ready' ? (
            <div className="min-w-0 space-y-3">
              <h4 className="font-semibold [overflow-wrap:anywhere]">{result.title}</h4>
              {privateTargets &&
                openInNewTab &&
                localNotebookId &&
                activeWorkspace?.context.notebookId === localNotebookId &&
                result.mediaSelection?.representation === 'authoring' &&
                reference.target &&
                'documentId' in reference.target &&
                result.documentId === reference.target.documentId && (
                  <a
                    className={`${knowledgeLink} me-3 min-h-11`}
                    {...linkProps}
                    href={productAnchor(router, privateDocumentHref(locale, localNotebookId, result.documentId))}
                  >
                    {m.knowledge_outline_open({}, { locale: locale as never })}
                    {newTabHint}
                  </a>
                )}
              {!privateTargets &&
                activeWorkspace?.context.notebookId === null &&
                result.mediaSelection?.representation === 'public' && (
                  <a
                    className={`${knowledgeLink} me-3 min-h-11`}
                    {...linkProps}
                    href={knowledgeExactHref(locale, result.documentId, result.revisionId, {
                      sha256: result.sha256,
                      publicationId: result.mediaSelection.publicationId,
                      ...(blockId === undefined ? {} : { blockId }),
                    })}
                  >
                    {copy.exact}
                    {newTabHint}
                  </a>
                )}
              {privateTargets &&
                activeWorkspace?.context.notebookId === null &&
                reference.target?.kind === 'revision' &&
                result.mediaSelection?.representation === 'public' &&
                result.publicBodyDigest && (
                  <PrivateSourceComparison
                    source={result.mediaSelection}
                    locale={locale}
                    citation={{
                      blockId,
                      bodyDigest: result.publicBodyDigest,
                      onSourceLost: () => {
                        if (current.current.context !== activeWorkspace.context) return;
                        setWorkspace({ ...activeWorkspace, result: { state: 'unavailable' } });
                      },
                    }}
                  />
                )}
              {blockId !== undefined && (
                <Button type="button" variant="outline" className={referenceControl} onClick={jumpToBlock}>
                  {m.knowledge_reference_jump({}, { locale: locale as never })}
                </Button>
              )}
              {missingBlock && <p role="status">{copy.unavailable}</p>}
              <div
                ref={inspectedBody}
                className="[&_[data-block-id]:focus]:outline-2 [&_[data-block-id]:focus]:outline-ring"
              >
                <KnowledgeReferenceBody
                  document={result.body}
                  locale={locale}
                  inspectable={false}
                  mediaSelection={result.mediaSelection ?? null}
                  visitKey={`${reference.id}:${result.documentId}:${result.revisionId}`}
                />
              </div>
            </div>
          ) : result ? (
            <>
              <p role="status">{copy.unavailable}</p>
              {(!privateTargets || reference.target?.kind === 'conversation' || reference.target?.kind === 'fact') && (
                <Button
                  type="button"
                  variant="outline"
                  className={referenceControl}
                  disabled={
                    copyLocked && (reference.target?.kind === 'revision' || reference.target?.kind === 'document')
                  }
                  onClick={() => {
                    inspectionRegion.current?.focus({ preventScroll: true });
                    void read(reference, null);
                  }}
                >
                  {m.knowledge_retry({}, { locale: locale as never })}
                </Button>
              )}
            </>
          ) : null}
        </section>
      ) : null}
    </section>
  );
}

function readingPlaces(document: DocumentSnapshot, references?: readonly KnowledgeReference[]) {
  const markers = new Map<string, number[]>();
  const labels = new Map<string, string>();
  const textBlocks = new Set<string>();
  if (references?.length)
    visitReferenceNodes(document.doc, (node) => {
      const id = componentReferenceId(node);
      if (id) labels.set(id, node.attrs!.fallback as string);
      if ((node.type === 'paragraph' || node.type === 'heading') && typeof node.attrs?.id === 'string')
        textBlocks.add(node.attrs.id);
    });
  const attached = new Set<string>();
  references?.forEach((item, index) => {
    if (!item.sourceBlockId || !textBlocks.has(item.sourceBlockId)) return;
    attached.add(item.id);
    const group = markers.get(item.sourceBlockId) ?? [];
    group.push(index + 1);
    markers.set(item.sourceBlockId, group);
  });
  // The writer appends standalone labels. Present that suffix once in the index, keeping
  // each block address on its row. Never move inline or interleaved authored content.
  const componentIds = new Map<string, string>();
  const { doc } = document;
  const content = doc.content ?? [];
  let end = content.length;
  while (end > 1 && references?.length) {
    const node = content[end - 1]!;
    const id = componentReferenceId(node);
    if (!id || node.type !== 'extensionBlock' || typeof node.attrs?.id !== 'string') break;
    if (!attached.has(id)) break;
    componentIds.set(id, node.attrs.id);
    end--;
  }
  const reading =
    end === content.length
      ? document
      : {
          ...document,
          doc: { ...doc, content: content.slice(0, end) },
        };
  return { markers, componentIds, labels, reading };
}

export function KnowledgeReferenceBody({
  privateNotebookId,
  references,
  inspectable = true,
  openInNewTab = true,
  linkToPublicFact = false,
  inspect,
  mediaSelection = null,
  visitKey,
  bodyRef,
  onRecheckReference,
  copyLocked = false,
  onInspecting,
  children,
  ...props
}: {
  document: DocumentSnapshot;
  references?: readonly KnowledgeReference[] | undefined;
  locale: string;
  inspectable?: boolean | 'facts';
  inspect?: ReferenceInspector;
  openInNewTab?: boolean;
  linkToPublicFact?: boolean;
  mediaSelection?: KnowledgeMediaSelection | null;
  visitKey?: string;
  privateNotebookId?: string;
  bodyRef?: RefObject<HTMLDivElement | null>;
  children?: ReactNode;
} & PublicReferenceReading) {
  const { renderImage, sources } = useKnowledgeImageRenderer(props.document, mediaSelection, props.locale);
  const prefix = useId();
  const { markers, componentIds, labels, reading } = readingPlaces(props.document, references);
  const copy = referenceCopy(props.locale);
  const body = (
    <>
      <DocumentBody
        linkedVideos={mediaSelection?.representation === 'public'}
        document={reading}
        locale={props.locale}
        {...(visitKey === undefined ? {} : { visitKey })}
        renderImage={renderImage}
        renderTextBlockEnd={(blockId) =>
          markers.get(blockId)?.map((number) => (
            <button
              type="button"
              key={number}
              id={`${prefix}-source-${number}`}
              aria-label={`${copy.title} ${number}`}
              aria-describedby={`${prefix}-source-${number}-label`}
              className="ms-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-md bg-muted px-1 text-sm font-semibold text-primary tabular-nums hover:underline focus:outline-2 focus:outline-ring"
              onClick={(event) => moveTo(event.currentTarget.ownerDocument.getElementById(`${prefix}-entry-${number}`))}
            >
              [{number}]
            </button>
          ))
        }
      />
      <KnowledgeReferenceList
        places={{ prefix, markers, componentIds, labels }}
        privateTargets={!!inspect && !!privateNotebookId}
        localNotebookId={inspect ? privateNotebookId : undefined}
        onRecheckReference={onRecheckReference}
        copyLocked={copyLocked}
        onInspecting={onInspecting}
        inspect={inspect}
        body={props.document}
        references={references}
        locale={props.locale}
        inspectable={inspectable}
        openInNewTab={openInNewTab}
        linkToPublicFact={linkToPublicFact}
      />
    </>
  );
  return (
    <>
      {bodyRef ? (
        <div ref={bodyRef} className="min-w-0">
          {body}
        </div>
      ) : (
        body
      )}
      {children}
      {sources}
    </>
  );
}
