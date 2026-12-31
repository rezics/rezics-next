import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { LiveBacklinkTarget } from './live-backlink-target';
import { BacklinkPassage, citedPassage } from './backlink-passage';
import { ReferencePassages, savedPassages } from './reference-passages';
import { knowledgeLiveHref } from './public-read';
import { PassagePreview } from './passage-preview';
import { inspectedPassage, publicPasteOrigin, referenceAddressLimit, replacementLink } from './reference-paste';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useOperationAdmission } from '../kernel/exposure';
import { browserObservation } from '../reader/lifetime/index';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime';
import { useSession } from '../session/query';
import { ResourceIdentifier } from '../resource-identifier';
import { PageHeading } from '../shell/page-heading';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import {
  isKnowledgeId,
  type KnowledgePrivateAddress,
  type KnowledgeRevisionCommand,
  type UnsharedDestination,
} from './private-knowledge';
import {
  inspectKnowledgePrivateReferenceRequest,
  readKnowledgePrivateVisit,
  reviseKnowledgePrivateDocumentRequest,
  type KnowledgePrivateVisitRead,
} from './private-server';
import { referenceCopy } from './reference-copy';
import {
  parseReferenceTarget,
  referenceBlock,
  referenceLabel,
  type KnowledgeReference,
  type KnowledgeReferenceTarget,
} from './reference-model';
import {
  readReferenceRepair,
  referenceRepairExposure,
  referenceRepairNavigationContext,
  replaceReferenceTarget,
  sameExactReferenceTarget,
  selectedSourceReference,
  type BacklinkSelection,
} from './reference-repair-selection';
import type { ReferenceInspection } from './reference-read';
import { referenceInput } from './reference-view';
import {
  KnowledgeDetails,
  KnowledgeIdentity,
  KnowledgeValue,
  knowledgeActionLink,
  knowledgeControl,
} from './workspace';

type Target = Extract<KnowledgeReferenceTarget, { kind: 'revision' }>;
type Expected = { viewer: string; csrfToken: string };
type Intent = Readonly<
  Omit<KnowledgeRevisionCommand, 'authorization'> &
    Expected & { credential: string; references: readonly KnowledgeReference[] }
>;
type Source = { excerpt: string; title: string; reference: KnowledgeReference; label: string; number: number };
type Review = {
  source: Source;
  target: Target;
  title: string;
  excerpt: string;
  cited?: string;
  notebookId: string | null;
  publicationId?: string | undefined;
};
type InputName = keyof typeof blank;
type Issue = { field: InputName; invalidField: boolean; message: string };
type View =
  | { state: 'loading' | 'missing' | 'stale' | 'denied' | 'retired' | 'not-found' | 'invalid' }
  | { state: 'saved'; number: number; revisionId: string; target: Target }
  | { state: 'context'; source: Source; failed?: boolean }
  | {
      state: 'choosing';
      source: Source;
      title: string;
      target: Target;
      cited: string;
      passages: ReturnType<typeof savedPassages>;
    }
  | { state: 'editing'; source: Source; issue?: Issue }
  | { state: 'review'; review: Review }
  | { state: 'uncertain'; review: Review; intent: Intent };
type ReferenceRepairOperations = {
  expected: Expected;
  current: () => boolean;
  subscribe?: (retire: () => void) => () => void;
  read: (address: KnowledgePrivateAddress) => Promise<KnowledgePrivateVisitRead>;
  inspect: (target: KnowledgeReferenceTarget, notebookId: string | null) => Promise<ReferenceInspection>;
  revise: (intent: Intent) => ReturnType<import('./private-page').KnowledgePrivateOperations['revise']>;
};

type BacklinkVisit = {
  opener: HTMLButtonElement;
  sourceDetail: string | null;
  occurrenceDetail: string | null;
  position: number;
  total: number;
  move: (position: number) => void;
  returnToDocument: () => void;
  canInspect: boolean;
  targetTitle: string | undefined;
  onRetire: (state: 'signed-out' | 'retired') => void;
  notebookId: string;
  canRepair: boolean;
  close: (refresh: boolean, saved?: { revisionId: string; target: Target }) => void;
  checklist?: { pinned: Target; current: Target; destination: UnsharedDestination };
  separate: React.ReactNode;
};

const blank = { documentId: '', notebookId: '', blockId: '', revisionId: '', sha256: '' };

function sourceReference(result: KnowledgePrivateVisitRead, selection: BacklinkSelection, expected: Expected) {
  if (
    result.state !== 'ready' ||
    !result.credential ||
    result.viewer !== expected.viewer ||
    result.csrfToken !== expected.csrfToken
  )
    return null;
  return selectedSourceReference(selection, expected.viewer, result.head);
}

function failure(result: KnowledgePrivateVisitRead): 'stale' | 'denied' | 'retired' | 'missing' {
  if (result.state === 'ready') return 'stale';
  if (result.state === 'denied') return 'denied';
  if (result.state === 'retired' || result.state === 'signed-out') return 'retired';
  return 'missing';
}

/** The repair route renders after the existing private read and revise operations are admitted. */
export function KnowledgeReferenceRepairRoute({ address, token }: { address: KnowledgePrivateAddress; token: string }) {
  const client = useQueryClient();
  const session = useSession();
  const sessionSource = readerSessionSource(client);
  const sessionRevision = useSyncExternalStore(
    sessionSource.subscribe,
    sessionSource.snapshot,
    sessionSource.serverSnapshot,
  );
  const lifetime = browserObservation(client);
  useSyncExternalStore(lifetime.subscribe, lifetime.getSnapshot, lifetime.getServerSnapshot);
  const read = useOperationAdmission('knowledge_document.private_read');
  const revise = useOperationAdmission('knowledge_document.revise');
  const locale = getLocale();
  const options = { locale };
  const viewer = session.state === 'signed-in' ? (session.subject ?? null) : null;
  const csrfToken = session.state === 'signed-in' ? session.csrfToken : null;
  const version = referenceRepairExposure(client, viewer);
  const visit = useMemo<ReferenceRepairOperations | null>(() => {
    if (read !== 'available' || revise !== 'available' || version === null || !isKnowledgeId(viewer) || !csrfToken)
      return null;
    const current = () =>
      sessionSource.snapshot() === sessionRevision &&
      referenceRepairExposure(client, viewer) === version &&
      getLocale() === locale;
    const expected = { viewer, csrfToken };
    const headers = { 'X-CSRF-Token': csrfToken };
    return {
      expected,
      current,
      read: (address) => readKnowledgePrivateVisit({ data: { address, expected }, headers }),
      inspect: (target, notebookId) =>
        inspectKnowledgePrivateReferenceRequest({ data: { target, locale, notebookId, expected }, headers }),
      revise: (intent) => reviseKnowledgePrivateDocumentRequest({ data: intent, headers }),
      subscribe(retire) {
        const check = () => {
          if (!current()) retire();
        };
        const stop = [
          sessionSource.subscribe(check),
          lifetime.subscribe(check),
          client.getQueryCache().subscribe(check),
        ];
        check();
        return () => stop.forEach((unsubscribe) => unsubscribe());
      },
    };
  }, [client, csrfToken, lifetime, locale, read, revise, sessionRevision, sessionSource, version, viewer]);
  const selection = visit ? readReferenceRepair(client, token, address, visit.expected, sessionRevision, locale) : null;
  let status = m.knowledge_navigation_preparing({}, options);
  if (session.state === 'signed-out') status = m.knowledge_private_signed_out({}, options);
  else if (session.state === 'unavailable' || read === 'unavailable' || revise === 'unavailable')
    status = m.knowledge_private_unavailable({}, options);
  else if (read === 'denied' || revise === 'denied') status = m.knowledge_private_denied({}, options);
  else if (visit && !selection) status = m.knowledge_reference_repair_source_unavailable({}, options);
  return (
    <section className="mx-auto w-full min-w-0 max-w-3xl space-y-5 pb-8">
      <PageHeading>{m.knowledge_reference_repair_heading({}, options)}</PageHeading>
      {visit && selection ? (
        <AuthoringDepartureBoundary navigationContext={referenceRepairNavigationContext}>
          <ReferenceRepairVisit
            key={JSON.stringify([token, sessionRevision, version, locale])}
            selection={selection}
            visit={visit}
            locale={locale}
          />
        </AuthoringDepartureBoundary>
      ) : (
        <>
          <p role="status">{status}</p>
          <SourceLink address={address} locale={locale} />
        </>
      )}
    </section>
  );
}

function SourceLink({ address, locale }: { address: KnowledgePrivateAddress; locale: ReturnType<typeof getLocale> }) {
  return (
    <Link
      to="/knowledge/notebooks/$notebookId/documents/$documentId"
      params={address}
      search={{}}
      preload={false}
      className={knowledgeActionLink}
    >
      {m.knowledge_reference_repair_open_source({}, { locale })}
    </Link>
  );
}

export function ReferenceRepairVisit({
  selection,
  visit,
  locale,
  backlink,
}: {
  selection: BacklinkSelection;
  visit: ReferenceRepairOperations;
  backlink?: BacklinkVisit;
  locale: ReturnType<typeof getLocale>;
}) {
  const fields = useId();
  const copy = referenceCopy(locale);
  const options = { locale };
  const { expected } = visit;
  const [view, setView] = useState<View>({ state: 'loading' });
  const [open, setOpen] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [input, setInput] = useState(blank);
  const [manual, setManual] = useState(false);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const active = useRef(false);
  const running = useRef(false);
  const resume = useRef(false);
  const stepped = useRef(false);
  const lastField = useRef<InputName>('documentId');
  const form = useRef<HTMLFormElement>(null);
  const feedback = useRef<HTMLHeadingElement>(null);
  const previousState = useRef<View['state']>('loading');
  const current = () => active.current && visit.current();
  function retired(state: string) {
    if (state !== 'retired' && state !== 'signed-out') return false;
    if (backlink) backlink.onRetire(state);
    else setView({ state: 'retired' });
    return true;
  }
  const readSource = () =>
    visit.read(selection.address).catch((): KnowledgePrivateVisitRead => ({ state: 'unavailable', status: 503 }));

  function focusField(field: InputName) {
    const control = form.current?.elements.namedItem(manual ? field : 'link');
    if (control instanceof HTMLInputElement) control.focus();
  }

  useLayoutEffect(() => {
    if (busy) return;
    if (view.state === 'editing') {
      if (view.issue) focusField(view.issue.field);
      else if (previousState.current === 'review' || previousState.current === 'context') focusField(lastField.current);
    } else if (
      view.state !== 'loading' &&
      (view.state !== 'context' || previousState.current !== 'loading' || stepped.current)
    ) {
      feedback.current?.focus();
      stepped.current = false;
    }
    previousState.current = view.state;
  }, [view, busy]);

  useLayoutEffect(() => {
    active.current = true;
    const stop = visit.subscribe?.(() => {
      active.current = false;
      setView({ state: 'retired' });
      setInput(blank);
      setLink('');
      setBusy(false);
    });
    return () => {
      active.current = false;
      stop?.();
    };
  }, [visit]);
  useEffect(() => {
    if (!current()) return;
    let live = true;
    void readSource().then((result) => {
      if (!live || !current() || retired(result.state)) return;
      const reference = sourceReference(result, selection, expected);
      if (backlink?.checklist && reference && !sameExactReferenceTarget(reference.target, backlink.checklist.pinned))
        return setView({ state: 'stale' });
      setView(
        reference && result.state === 'ready'
          ? {
              state: backlink ? 'context' : 'editing',
              source: {
                excerpt: reference.sourceBlockId
                  ? inspectedPassage(result.head.body, referenceBlock(result.head.body, reference.sourceBlockId))
                  : '',
                title: result.head.title,
                reference,
                label: referenceLabel(result.head.body, reference.id),
                number: result.head.references!.indexOf(reference) + 1,
              },
            }
          : { state: failure(result) },
      );
    });
    return () => {
      live = false;
    };
  }, [selection, visit, attempt, backlink]);

  const unresolved = busy || view.state === 'uncertain';
  const dirty =
    view.state === 'review' || (view.state === 'editing' && (link.length > 0 || Object.values(input).some(Boolean)));
  const close = () => setOpen(false);
  const { requestDiscard } = useAuthoringDeparture(
    dirty || unresolved,
    unresolved,
    JSON.stringify([link, input, view.state, busy]),
    close,
  );
  function dismiss() {
    if (running.current) return;
    if (dirty || unresolved) requestDiscard(close);
    else close();
  }

  function inspect(target: KnowledgeReferenceTarget, notebookId: string | null) {
    return visit.inspect(target, notebookId).catch(() => ({ state: 'unavailable' as const }));
  }

  async function during(action: () => Promise<void>) {
    if (!current() || running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      running.current = false;
      if (current()) setBusy(false);
    }
  }

  function correct(source: Source, field: InputName | null, message: string) {
    // An unavailable inspection does not disclose which part of the address failed.
    const issue = { field: field ?? lastField.current, invalidField: field !== null, message };
    setView({ state: 'editing', source, issue });
  }

  async function chooseSaved(source: Source) {
    const old = source.reference.target;
    if (!backlink?.canRepair || old?.kind !== 'revision') return;
    const { notebookId } = backlink;
    // Keep only the visible excerpt from the pinned version before reading the saved head.
    const cited = old.blockId ? await readCited(old, notebookId) : '';
    if (!current()) return;
    if (cited === null) return;
    const result = await inspect({ kind: 'document', documentId: old.documentId }, notebookId);
    if (!current()) return;
    if (retired(result.state)) return;
    if (
      result.state !== 'ready' ||
      result.documentId !== old.documentId ||
      result.mediaSelection?.representation !== 'authoring'
    )
      return setView({ state: 'context', source, failed: true });
    const target = parseReferenceTarget({
      kind: 'revision',
      documentId: result.documentId,
      revisionId: result.revisionId,
      sha256: result.sha256,
    });
    if (target?.kind !== 'revision') return setView({ state: 'context', source, failed: true });
    if (backlink.checklist && !citedPassage(result, backlink.checklist.current, 'authoring'))
      return setView({ state: 'stale' });
    setView({
      state: 'choosing',
      source,
      title: result.title,
      target,
      cited,
      passages: savedPassages(result.body, old.blockId),
    });
  }

  async function readCited(old: Target, notebookId: string) {
    const result = await inspect(old, notebookId);
    if (!current()) return null;
    if (retired(result.state)) return null;
    return citedPassage(result, old, 'authoring')?.excerpt ?? '';
  }

  async function preview(source: Source, address = link) {
    const href = address.trim();
    const parsed = manual ? null : replacementLink(href, window.location.origin, publicPasteOrigin(href));
    if (!manual && !parsed) return correct(source, null, m.knowledge_reference_replacementInvalid({}, options));
    const pinned = parsed?.target.kind === 'revision' ? parsed.target : null;
    const documentId = parsed?.target.documentId ?? input.documentId.trim();
    const revisionId = parsed ? (pinned?.revisionId ?? '') : input.revisionId.trim();
    const sha256 = parsed ? (pinned?.sha256 ?? '') : input.sha256.trim();
    const blockId = parsed ? (pinned?.blockId ?? '') : input.blockId;
    const notebookId = parsed ? parsed.notebookId : input.notebookId.trim() || null;
    const publicationId = parsed?.publicationId;
    if (!isKnowledgeId(documentId)) return correct(source, 'documentId', m.rwkbfix_id({}, options));
    if (notebookId && !isKnowledgeId(notebookId)) return correct(source, 'notebookId', m.rwkbfix_id({}, options));
    if (blockId.length > 256) return correct(source, 'blockId', m.rwkbfix_block({}, options));
    if ((revisionId || sha256) && !isKnowledgeId(revisionId))
      return correct(source, 'revisionId', m.rwkbfix_id({}, options));
    const target = parseReferenceTarget(
      revisionId || sha256
        ? { kind: 'revision', documentId, revisionId, sha256, ...(blockId ? { blockId } : {}) }
        : { kind: 'document', documentId },
    );
    if (!target) return correct(source, 'sha256', copy.invalid);
    if (target.kind === 'revision' && sameExactReferenceTarget(source.reference.target, target))
      return correct(source, null, m.rwkbfix_same({}, options));
    const result = await inspect(target, notebookId);
    if (!current()) return;
    if (retired(result.state)) return;
    const unavailable = m.knowledge_reference_repair_target_unavailable({}, options);
    if (
      result.state !== 'ready' ||
      result.documentId !== documentId ||
      (publicationId &&
        (result.mediaSelection?.representation !== 'public' || result.mediaSelection.publicationId !== publicationId))
    )
      return correct(source, null, unavailable);
    const replacement = parseReferenceTarget({
      kind: 'revision',
      documentId: result.documentId,
      revisionId: result.revisionId,
      sha256: result.sha256,
      ...(blockId ? { blockId } : {}),
    });
    if (
      replacement?.kind !== 'revision' ||
      (target.kind === 'revision' && !sameExactReferenceTarget(target, replacement))
    )
      return correct(source, null, unavailable);
    const block = blockId ? referenceBlock(result.body, blockId) : null;
    if (blockId && !block) return correct(source, 'blockId', m.rwkbfix_block({}, options));
    if (sameExactReferenceTarget(source.reference.target, replacement))
      return correct(source, null, m.rwkbfix_same({}, options));
    setView({
      state: 'review',
      review: {
        source,
        target: replacement,
        title: result.title,
        excerpt: inspectedPassage(result.body, block),
        notebookId,
        publicationId,
      },
    });
  }

  async function send(review: Review, intent: Intent) {
    const result = await visit.revise(intent).catch(() => ({
      state: 'uncertain' as const,
    }));
    if (!current()) return;
    if (
      result.state === 'acknowledged' &&
      result.receipt.documentId === intent.documentId &&
      isKnowledgeId(result.receipt.revisionId) &&
      result.receipt.revisionId !== intent.expectedHeadRevisionId
    ) {
      setInput(blank);
      setLink('');
      setView({
        state: 'saved',
        target: review.target,
        number: review.source.number,
        revisionId: result.receipt.revisionId,
      });
    } else if (result.state === 'conflict') setView({ state: 'stale' });
    else if (retired(result.state)) return;
    else if (result.state === 'denied') setView({ state: 'denied' });
    else if (result.state === 'unavailable' || result.state === 'uncertain' || result.state === 'acknowledged')
      setView({ state: 'uncertain', review, intent });
    else setView({ state: result.state === 'not-found' ? 'not-found' : 'invalid' });
  }

  async function save(review: Review) {
    // A checklist compares a specific pair of saves. A pin can remain readable after a third save.
    const guard = backlink?.checklist;
    const target = await inspect(
      guard ? { kind: 'document', documentId: guard.current.documentId } : review.target,
      review.notebookId,
    );
    if (!current()) return;
    if (retired(target.state)) return;
    if (guard && !citedPassage(target, guard.current, 'authoring')) return setView({ state: 'stale' });
    if (
      target.state !== 'ready' ||
      target.documentId !== review.target.documentId ||
      target.revisionId !== review.target.revisionId ||
      target.sha256 !== review.target.sha256 ||
      (review.cited !== undefined && target.mediaSelection?.representation !== 'authoring') ||
      (review.publicationId &&
        (target.mediaSelection?.representation !== 'public' ||
          target.mediaSelection.publicationId !== review.publicationId))
    ) {
      if (review.cited !== undefined) return setView({ state: 'context', source: review.source, failed: true });
      return correct(review.source, null, m.knowledge_reference_repair_target_unavailable({}, options));
    }
    if (review.target.blockId !== undefined && !referenceBlock(target.body, review.target.blockId)) {
      if (review.cited !== undefined) return setView({ state: 'context', source: review.source, failed: true });
      return correct(review.source, 'blockId', m.rwkbfix_block({}, options));
    }
    const result = await readSource();
    if (!current() || retired(result.state)) return;
    const reference = sourceReference(result, selection, expected);
    if (!reference || result.state !== 'ready') return setView({ state: failure(result) });
    const previous = review.source.reference.target;
    if (previous?.kind !== 'revision' || !sameExactReferenceTarget(reference.target, previous))
      return setView({ state: 'stale' });
    const { head } = result;
    if (
      guard &&
      (head.placement?.placementId !== guard.destination.placementId ||
        head.placement.structureRevisionId !== guard.destination.structureRevisionId)
    )
      return setView({ state: 'stale' });
    const intent: Intent = {
      ...expected,
      credential: result.credential,
      idempotencyKey: crypto.randomUUID(),
      documentId: head.documentId,
      expectedHeadRevisionId: selection.sourceRevisionId,
      ...(guard && { unsharedDestination: guard.destination }),
      title: head.title,
      language: head.language,
      licence: head.licence,
      subjectIds: head.subjectIds,
      body: head.body,
      references: replaceReferenceTarget(head.references!, reference.id, review.target),
    };
    await send(review, intent);
  }

  const source =
    view.state === 'editing' || view.state === 'context' || view.state === 'choosing'
      ? view.source
      : view.state === 'review' || view.state === 'uncertain'
        ? view.review.source
        : null;
  const hints = { documentId: null, notebookId: 'public', blockId: 'scope', revisionId: 'pin', sha256: 'pin' };
  const labels = {
    documentId: copy.documentId,
    revisionId: copy.revisionId,
    sha256: copy.digest,
    blockId: copy.blockId,
    notebookId: copy.privateNotebook,
  };
  const status =
    view.state === 'loading'
      ? m.knowledge_navigation_preparing({}, options)
      : view.state === 'stale'
        ? m.knowledge_reference_repair_changed({}, options)
        : view.state === 'missing'
          ? m.knowledge_reference_repair_source_unavailable({}, options)
          : view.state === 'retired'
            ? m.knowledge_private_retired({}, options)
            : view.state === 'denied'
              ? m.knowledge_private_denied({}, options)
              : view.state === 'not-found'
                ? m.knowledge_private_not_found({}, options)
                : view.state === 'invalid'
                  ? m.knowledge_private_invalid({}, options)
                  : view.state === 'saved'
                    ? m.knowledge_reference_repair_saved({}, options)
                    : '';
  const review = view.state === 'review' || view.state === 'uncertain' ? view.review : null;
  const before = source?.reference.target;
  const currentLabel = m.knowledge_reference_repair_old({}, options);
  const replacementLabel = m.knowledge_reference_repair_new({}, options);

  const compared = review && before?.kind === 'revision' ? [before, review.target] : [];
  const wasPassage = before?.kind === 'revision' && before.blockId !== undefined;
  const wholeWarning = wasPassage && review && review.target.blockId === undefined ? `${fields}-whole` : undefined;
  function targetDetails(target: Target, title: string) {
    return (
      <div className="min-w-0 space-y-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <dl className="grid min-w-0 grid-cols-2 gap-2">
          <KnowledgeIdentity
            locale={locale}
            label={copy.revisionId}
            value={target.revisionId}
            peers={compared.map((item) => item.revisionId)}
          />
          <KnowledgeIdentity
            locale={locale}
            label={copy.blockId}
            value={target.blockId}
            fallback={copy.whole}
            peers={compared.map((item) => item.blockId ?? '')}
          />
          <KnowledgeIdentity
            locale={locale}
            label={copy.documentId}
            value={target.documentId}
            peers={compared.map((item) => item.documentId)}
          />
          <KnowledgeIdentity
            locale={locale}
            label={copy.digest}
            value={target.sha256}
            peers={compared.map((item) => item.sha256)}
          />
        </dl>
      </div>
    );
  }

  function evidence(target: Target, proposed?: Review) {
    const title = proposed ? proposed.title : backlink?.targetTitle;
    const excerpt = proposed ? proposed.excerpt : review?.cited;
    const heading = `${fields}-${proposed ? 'new' : 'old'}`;
    // Keep repeated titles and passages distinguishable without expanding technical details.
    const showBlock = !excerpt || review?.cited === review?.excerpt;
    return (
      <section
        className={`min-w-0 ${review ? 'row-span-3 grid grid-rows-subgrid' : 'space-y-2'} ${proposed ? 'border-s border-border ps-3 sm:ps-4' : ''}`}
        aria-labelledby={heading}
      >
        <h3 id={heading} className="text-sm font-semibold sm:text-base">
          {proposed ? replacementLabel : currentLabel}
        </h3>
        <div className="min-w-0 text-sm">
          {title && <bdi className="block">{title}</bdi>}
          <span className="text-muted-foreground">{target.blockId ? copy.passage : copy.whole}</span>{' '}
          <ResourceIdentifier
            locale={locale}
            label={copy.revisionId}
            value={target.revisionId}
            peers={compared.map((item) => item.revisionId)}
          />
          {showBlock && target.blockId && (
            <div>
              <ResourceIdentifier
                locale={locale}
                label={copy.blockId}
                value={target.blockId}
                peers={compared.map((item) => item.blockId ?? '')}
              />
            </div>
          )}
        </div>
        <div className="min-w-0 space-y-2">
          {excerpt ? (
            <PassagePreview text={excerpt} />
          ) : excerpt !== undefined && target.blockId ? (
            <p className="text-sm text-muted-foreground">{m.knowledge_backlinks_empty_preview({}, options)}</p>
          ) : null}
          {!backlink && (
            <KnowledgeDetails label={m.knowledge_workspace_details({}, options)}>
              {targetDetails(target, proposed ? replacementLabel : currentLabel)}
            </KnowledgeDetails>
          )}
        </div>
      </section>
    );
  }

  function edit() {
    if (current() && !running.current && view.state === 'review') {
      if (view.review.cited !== undefined) void during(() => chooseSaved(view.review.source));
      else setView({ state: 'editing', source: view.review.source });
    }
  }

  async function checkPassage(
    target: KnowledgeReferenceTarget,
    notebookId: string | null,
    receive: (result: ReferenceInspection) => void,
  ) {
    if (!current() || checking || running.current) return;
    // This is a read. Closing or returning to the draft must remain possible while it is pending.
    setChecking(true);
    const result = await inspect(target, notebookId);
    if (!current() || retired(result.state)) return;
    setChecking(false);
    receive(result);
  }

  function step(offset: number) {
    if (!backlink || !current() || checking || running.current || !open || view.state !== 'context') return;
    stepped.current = true;
    setView({ state: 'loading' });
    backlink.move(backlink.position + offset);
  }

  const content = (
    <div
      className="min-w-0 space-y-4 [overflow-wrap:anywhere]"
      aria-busy={busy || view.state === 'loading'}
      onKeyDown={(event) => {
        if (
          view.state === 'review' &&
          event.key === 'Escape' &&
          !event.nativeEvent.isComposing &&
          !event.defaultPrevented &&
          !busy
        ) {
          event.preventDefault();
          edit();
        }
      }}
    >
      {backlink && view.state === 'context' && backlink.total > 1 && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            className={knowledgeControl}
            disabled={busy || checking || backlink.position === 0}
            onClick={() => step(-1)}
          >
            {m.knowledge_backlinks_before({}, options)}
          </Button>
          <span className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
            {backlink.position + 1} / {backlink.total}
          </span>
          <Button
            type="button"
            variant="outline"
            className={knowledgeControl}
            disabled={busy || checking || backlink.position + 1 === backlink.total}
            onClick={() => step(1)}
          >
            {m.knowledge_backlinks_after({}, options)}
          </Button>
        </div>
      )}
      {status && (
        <p
          ref={feedback}
          tabIndex={-1}
          className="scroll-mt-24"
          role={view.state === 'loading' || view.state === 'saved' ? 'status' : 'alert'}
          aria-describedby={view.state === 'saved' ? `${fields}-saved` : undefined}
        >
          {view.state === 'saved' && <span className="tabular-nums">[{view.number}] </span>}
          {status}
        </p>
      )}
      {view.state === 'missing' && (
        <Button
          type="button"
          className={knowledgeControl}
          variant="outline"
          onClick={() => {
            setView({ state: 'loading' });
            setAttempt((n) => n + 1);
          }}
        >
          {m.knowledge_navigation_retry({}, options)}
        </Button>
      )}
      {view.state === 'saved' && (
        <dl id={`${fields}-saved`}>
          <KnowledgeValue
            label={m.rwkbfix_destination({}, options)}
            value={view.target.blockId ? copy.passage : copy.whole}
          />
        </dl>
      )}
      {view.state === 'review' && (
        <p ref={feedback} tabIndex={-1} aria-describedby={wholeWarning} className="scroll-mt-24 text-sm font-medium">
          {m.rwkbfix_review({}, options)}
        </p>
      )}
      {source && view.state !== 'choosing' && (
        <section className="min-w-0 space-y-2">
          <h2
            className="text-base font-semibold"
            tabIndex={-1}
            ref={view.state === 'context' && !view.failed ? feedback : null}
          >
            <bdi>{source.title}</bdi>{' '}
            {backlink?.sourceDetail && (
              <bdi dir="ltr" className="font-mono text-xs font-normal text-muted-foreground">
                {backlink.sourceDetail}
              </bdi>
            )}
          </h2>
          {source.excerpt ? (
            <PassagePreview text={source.excerpt} />
          ) : (
            backlink && (
              <p className="text-sm text-muted-foreground">
                {source.reference.sourceBlockId ? m.knowledge_backlinks_empty_preview({}, options) : copy.whole}
              </p>
            )
          )}
          <p className="text-sm text-muted-foreground">
            <span className="tabular-nums">[{source.number}] </span>
            <span className="sr-only">{copy.role} </span>
            {copy.roles[source.reference.role]}{' '}
            {backlink?.occurrenceDetail && (
              <bdi dir="ltr" className="font-mono text-xs">
                {backlink.occurrenceDetail}
              </bdi>
            )}{' '}
            {source.label && <bdi className="whitespace-pre-wrap text-foreground">{source.label}</bdi>}
          </p>
          {view.state === 'context' &&
            backlink?.canInspect &&
            before?.kind === 'document' &&
            selection.target.kind === 'document' && (
              <LiveBacklinkTarget
                documentId={before.documentId}
                observed={selection.target.observed}
                locale={locale}
                checking={checking}
                check={(receive) => void checkPassage(before, backlink.notebookId, receive)}
              />
            )}
          {view.state === 'context' && backlink && before?.kind === 'revision' && (
            <div className="min-w-0 space-y-2 border-t border-border pt-3">
              <p className="text-sm">
                <span className="text-muted-foreground">{wasPassage ? copy.passage : copy.whole}</span> ·{' '}
                <bdi>{backlink.targetTitle}</bdi>{' '}
                <ResourceIdentifier locale={locale} label={copy.revisionId} value={before.revisionId} />
              </p>
              {backlink.canInspect && (
                <BacklinkPassage
                  target={before}
                  locale={locale}
                  busy={checking || busy}
                  check={(reading, receive) =>
                    void checkPassage(before, reading === 'authoring' ? backlink.notebookId : null, receive)
                  }
                />
              )}
            </div>
          )}
          <KnowledgeDetails label={copy.details}>
            <dl className="grid min-w-0 gap-x-4 gap-y-2 sm:grid-cols-3">
              <KnowledgeIdentity
                locale={locale}
                label={m.rwkbfix_occurrence({}, options)}
                value={source.reference.id}
              />
              {source.reference.sourceBlockId !== undefined && (
                <KnowledgeIdentity locale={locale} label={copy.sourceBlock} value={source.reference.sourceBlockId} />
              )}
              <KnowledgeIdentity
                locale={locale}
                label={m.knowledge_backlinks_source_revision({}, options)}
                value={selection.sourceRevisionId}
              />
            </dl>
            {backlink && before?.kind === 'revision' && targetDetails(before, currentLabel)}
            {backlink && review && targetDetails(review.target, replacementLabel)}
            {view.state === 'context' && backlink?.separate}
          </KnowledgeDetails>
        </section>
      )}
      {view.state === 'context' && before?.kind === 'revision' && backlink?.canRepair && (
        <>
          {view.failed && (
            <p role="alert" ref={feedback} tabIndex={-1} className="w-full text-sm">
              {m.knowledge_reference_repair_target_unavailable({}, options)}
            </p>
          )}
          {backlink.checklist ? (
            <>
              <p className="text-sm text-muted-foreground">{m.knowledge_review_private({}, options)}</p>
              <Button
                type="button"
                className={knowledgeControl}
                disabled={checking || busy}
                onClick={() => void during(() => chooseSaved(view.source))}
              >
                {busy ? m.knowledge_private_readback({}, options) : m.knowledge_backlinks_choose({}, options)}
              </Button>
            </>
          ) : (
            <KnowledgeDetails label={m.knowledge_reference_repair_action({}, options)} locked={busy}>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  className={knowledgeControl}
                  disabled={checking || busy}
                  variant="outline"
                  onClick={() => void during(() => chooseSaved(view.source))}
                >
                  {busy ? m.knowledge_private_readback({}, options) : m.knowledge_backlinks_choose({}, options)}
                </Button>
                <Button
                  type="button"
                  className={knowledgeControl}
                  variant="outline"
                  disabled={checking || busy}
                  onClick={() => setView({ state: 'editing', source: view.source })}
                >
                  {m.knowledge_backlinks_other({}, options)}
                </Button>
              </div>
            </KnowledgeDetails>
          )}
        </>
      )}
      {view.state === 'choosing' && backlink && before?.kind === 'revision' && (
        <section className="min-w-0 space-y-3">
          <p tabIndex={-1} ref={feedback} className="font-semibold">
            {m.knowledge_block_citation_choose({}, options)}
          </p>
          {view.cited && <PassagePreview text={view.cited} />}
          <p className="text-sm text-muted-foreground">
            {m.knowledge_private_native_version({}, options)} · <bdi>{view.title}</bdi>
          </p>
          <ReferencePassages
            passages={view.passages}
            anchor={before.blockId}
            locale={locale}
            sameRevision={view.target.revisionId === before.revisionId}
            choose={(blockId, excerpt) =>
              setView({
                state: 'review',
                review: {
                  source: view.source,
                  target: { ...view.target, blockId },
                  title: view.title,
                  excerpt,
                  cited: view.cited,
                  notebookId: backlink.notebookId,
                },
              })
            }
          />
          <Button
            type="button"
            variant="outline"
            className={knowledgeControl}
            onClick={() => setView({ state: 'context', source: view.source })}
          >
            {copy.cancel}
          </Button>
        </section>
      )}
      {before?.kind === 'revision' && view.state !== 'choosing' && view.state !== 'context' && (
        <div
          className={
            review ? 'grid min-w-0 grid-cols-2 gap-x-3 gap-y-2 border-y border-border py-4 sm:gap-x-4' : 'min-w-0'
          }
        >
          {evidence(before)}
          {review && evidence(review.target, review)}
        </div>
      )}
      {view.state === 'editing' && (
        <form
          ref={form}
          className="grid min-w-0 gap-3 border-t border-border pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void during(() => preview(view.source));
          }}
        >
          <h3 className="font-semibold">{replacementLabel}</h3>
          {manual ? (
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              {(Object.keys(blank) as InputName[]).map((field) => {
                const issue = view.issue?.field === field ? view.issue : null;
                const hint = hints[field];
                const id = `${fields}-${field}`;
                return (
                  <Field key={field} className={field === 'blockId' ? 'col-span-full min-w-0' : 'min-w-0'}>
                    <FieldLabel htmlFor={id}>{labels[field]}</FieldLabel>
                    <Input
                      id={id}
                      name={field}
                      className={`${referenceInput} scroll-mt-24 font-mono`}
                      dir="ltr"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={input[field]}
                      disabled={busy}
                      required={field === 'documentId'}
                      maxLength={field === 'blockId' ? 256 : field === 'sha256' ? 64 : 36}
                      aria-invalid={issue?.invalidField}
                      aria-describedby={issue ? `${fields}-issue` : hint ? `${fields}-${hint}` : undefined}
                      onFocus={() => {
                        lastField.current = field;
                      }}
                      onChange={(event) => {
                        setInput({ ...input, [field]: event.currentTarget.value });
                        if (
                          view.issue &&
                          (issue ||
                            !view.issue.invalidField ||
                            view.issue.field === 'blockId' ||
                            (hint === 'pin' && (view.issue.field === 'revisionId' || view.issue.field === 'sha256')))
                        )
                          setView({ state: 'editing', source: view.source });
                      }}
                    />
                    {issue && (
                      <p id={`${fields}-issue`} role="alert" className="text-sm text-destructive">
                        {issue.message}
                      </p>
                    )}
                    {field === 'blockId' && !issue && (
                      <p id={`${fields}-scope`} className="text-sm text-muted-foreground">
                        {m.knowledge_reference_repair_block_scope({}, options)}
                      </p>
                    )}
                    {field === 'documentId' && !input.documentId && (
                      <Button
                        type="button"
                        variant="link"
                        className={`${knowledgeControl} self-start px-0`}
                        disabled={busy}
                        onClick={() => {
                          setInput({ ...input, documentId: selection.target.documentId });
                          focusField('documentId');
                        }}
                      >
                        {m.rwkbfix_reuse({}, options)}
                      </Button>
                    )}
                    {field === 'notebookId' && (
                      <p id={`${fields}-public`} className="text-sm text-muted-foreground">
                        {m.rwkbfix_public({}, options)}
                      </p>
                    )}
                  </Field>
                );
              })}
              <p id={`${fields}-pin`} className="col-span-full text-sm text-muted-foreground">
                {m.knowledge_reference_repair_replacement_head({}, options)}
              </p>
            </div>
          ) : (
            <Field>
              <FieldLabel htmlFor={`${fields}-link`}>{m.knowledge_reference_replacementLink({}, options)}</FieldLabel>
              <Input
                id={`${fields}-link`}
                name="link"
                maxLength={referenceAddressLimit + 1}
                value={link}
                autoComplete="off"
                autoCapitalize="none"
                disabled={busy}
                aria-invalid={!!view.issue}
                aria-describedby={view.issue ? `${fields}-issue` : wasPassage ? `${fields}-scope` : undefined}
                onChange={(event) => {
                  setLink(event.currentTarget.value);
                  if (view.issue) setView({ state: 'editing', source: view.source });
                }}
              />
              {view.issue && (
                <p id={`${fields}-issue`} role="alert" className="text-sm text-destructive">
                  {view.issue.message}
                </p>
              )}
              {wasPassage && !view.issue && (
                <p id={`${fields}-scope`} className="text-sm text-muted-foreground">
                  {m.knowledge_reference_repair_link_scope({}, options)}
                </p>
              )}
              {!link && (
                <Button
                  variant="link"
                  type="button"
                  className={`${knowledgeControl} self-start px-0`}
                  disabled={busy}
                  onClick={() => {
                    const address = knowledgeLiveHref(locale, selection.target.documentId);
                    setLink(address);
                    void during(() => preview(view.source, address));
                  }}
                >
                  {m.knowledge_reference_useLatest({}, options)}
                </Button>
              )}
            </Field>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              variant="outline"
              className={`${knowledgeControl} sm:justify-self-start`}
              disabled={busy}
            >
              {m.knowledge_reference_repair_preview({}, options)}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setManual(!manual);
                setView({ state: 'editing', source: view.source });
                lastField.current = 'documentId';
              }}
            >
              {manual ? m.knowledge_reference_replacementLink({}, options) : copy.manual}
            </Button>
          </div>
        </form>
      )}
      {wholeWarning && (
        <p id={wholeWarning} className="border-s-2 border-foreground ps-3 font-medium">
          {m.knowledge_reference_repair_whole_warning({}, options)}
        </p>
      )}
      {view.state === 'review' && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className={knowledgeControl} disabled={busy} onClick={edit}>
            {m.rwkbfix_edit({}, options)}
          </Button>
          <Button
            className={knowledgeControl}
            disabled={busy}
            aria-describedby={wholeWarning}
            onClick={() => void during(() => save(view.review))}
          >
            {backlink ? m.knowledge_backlinks_save({}, options) : m.knowledge_private_save({}, options)}
          </Button>
        </div>
      )}
      {view.state === 'uncertain' && (
        <>
          <p ref={feedback} tabIndex={-1} className="scroll-mt-24" role="alert">
            {m.knowledge_private_uncertain({}, options)}
          </p>
          <Button
            className={knowledgeControl}
            disabled={busy}
            aria-describedby={wholeWarning}
            onClick={() => void during(() => send(view.review, view.intent))}
          >
            {m.knowledge_private_retry_exact({}, options)}
          </Button>
        </>
      )}
      {!backlink && <SourceLink address={selection.address} locale={locale} />}
      {backlink && view.state !== 'loading' && view.state !== 'choosing' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="ghost" className={knowledgeControl} onClick={dismiss} disabled={busy}>
            {backlink.checklist ? m.knowledge_review_back({}, options) : m.knowledge_backlinks_return({}, options)}
          </Button>
          {!backlink.checklist && view.state === 'context' && (
            <Button
              type="button"
              className={knowledgeControl}
              disabled={busy}
              onClick={() => {
                resume.current = true;
                dismiss();
              }}
            >
              {m.knowledge_history_return({}, options)}
            </Button>
          )}
        </div>
      )}
    </div>
  );
  if (!backlink) return content;
  return (
    <ResponsiveDialog
      open={open}
      title={
        backlink.checklist
          ? m.knowledge_reference_repair_action({}, options)
          : selection.target.kind === 'document'
            ? m.knowledge_backlinks_live({}, options)
            : m.knowledge_backlinks_heading({}, options)
      }
      description={
        backlink.checklist
          ? null
          : selection.target.kind === 'document' ||
              view.state === 'context' ||
              view.state === 'loading' ||
              view.state === 'missing' ||
              view.state === 'stale'
            ? m.knowledge_backlinks_source_revision({}, options)
            : m.knowledge_reference_repair_heading({}, options)
      }
      className="sm:max-w-2xl"
      closeLabel={m.editor_workbench_close({}, options)}
      finalFocus={() => backlink.opener}
      onOpenChange={(next) => {
        if (!next) dismiss();
      }}
      onOpenChangeComplete={(next) => {
        if (next) return;
        backlink.close(
          ['saved', 'stale', 'not-found', 'denied', 'uncertain'].includes(view.state),
          view.state === 'saved' ? { revisionId: view.revisionId, target: view.target } : undefined,
        );
        if (resume.current && current()) backlink.returnToDocument();
      }}
    >
      {content}
    </ResponsiveDialog>
  );
}
