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
import { viewerExposureLifetime } from '../kernel/viewer-exposure';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime';
import { useSession } from '../session/query';
import { ResourceIdentifier } from '../resource-identifier';
import { PageHeading } from '../shell/page-heading';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import { isKnowledgeId, type KnowledgePrivateAddress, type KnowledgeRevisionCommand } from './private-knowledge';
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
  type ReferenceRepairSelection,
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
type Intent = Readonly<Omit<KnowledgeRevisionCommand, 'authorization'> & Expected & { credential: string }>;
type Source = { title: string; reference: KnowledgeReference; label: string; number: number };
type Review = {
  source: Source;
  target: Target;
  title: string;
  excerpt: string;
  notebookId: string | null;
  publicationId?: string | undefined;
};
type InputName = keyof typeof blank;
type Issue = { field: InputName; invalidField: boolean; message: string };
type View =
  | { state: 'loading' | 'missing' | 'stale' | 'denied' | 'retired' | 'not-found' | 'invalid' }
  | { state: 'saved'; passage: boolean; number: number }
  | { state: 'editing'; source: Source; issue?: Issue }
  | { state: 'review'; review: Review }
  | { state: 'uncertain'; review: Review; intent: Intent };
type Visit = {
  expected: Expected;
  current: () => boolean;
  subscribe: (retire: () => void) => () => void;
  read: (address: KnowledgePrivateAddress) => Promise<KnowledgePrivateVisitRead>;
  inspect: (target: KnowledgeReferenceTarget, notebookId: string | null) => Promise<ReferenceInspection>;
  revise: (intent: Intent) => ReturnType<typeof reviseKnowledgePrivateDocumentRequest>;
};

const blank = { documentId: '', notebookId: '', blockId: '', revisionId: '', sha256: '' };

function sourceReference(result: KnowledgePrivateVisitRead, selection: ReferenceRepairSelection, expected: Expected) {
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
  const lifetime = viewerExposureLifetime(client);
  useSyncExternalStore(lifetime.subscribe, lifetime.getSnapshot, lifetime.getServerSnapshot);
  const read = useOperationAdmission('knowledge_document.private_read');
  const revise = useOperationAdmission('knowledge_document.revise');
  const locale = getLocale();
  const options = { locale };
  const viewer = session.state === 'signed-in' ? (session.subject ?? null) : null;
  const csrfToken = session.state === 'signed-in' ? session.csrfToken : null;
  const version = referenceRepairExposure(client, viewer);
  const visit = useMemo<Visit | null>(() => {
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
}: {
  selection: ReferenceRepairSelection;
  visit: Visit;
  locale: ReturnType<typeof getLocale>;
}) {
  const fields = useId();
  const copy = referenceCopy(locale);
  const options = { locale };
  const { expected } = visit;
  const [view, setView] = useState<View>({ state: 'loading' });
  const [input, setInput] = useState(blank);
  const [manual, setManual] = useState(false);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const running = useRef(false);
  const lastField = useRef<InputName>('documentId');
  const form = useRef<HTMLFormElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const previousState = useRef<View['state']>('loading');
  const current = () => active.current && visit.current();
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
      else if (previousState.current === 'review') focusField(lastField.current);
    } else if (view.state !== 'loading') feedback.current?.focus();
    previousState.current = view.state;
  }, [view, busy]);

  useLayoutEffect(() => {
    active.current = true;
    const stop = visit.subscribe(() => {
      active.current = false;
      setView({ state: 'retired' });
      setInput(blank);
      setLink('');
      setBusy(false);
    });
    return () => {
      active.current = false;
      stop();
    };
  }, [visit]);
  useEffect(() => {
    if (!current()) return;
    let live = true;
    void readSource().then((result) => {
      if (!live || !current()) return;
      const reference = sourceReference(result, selection, expected);
      setView(
        reference && result.state === 'ready'
          ? {
              state: 'editing',
              source: {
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
  }, [selection, visit]);

  const unresolved = busy || view.state === 'uncertain';
  const dirty =
    view.state === 'review' || (view.state === 'editing' && (link.length > 0 || Object.values(input).some(Boolean)));
  useAuthoringDeparture(dirty || unresolved, unresolved, JSON.stringify([link, input, view.state, busy]));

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
    if (result.state === 'retired' || result.state === 'signed-out') return setView({ state: 'retired' });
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
      result.receipt.revisionId !== intent.expectedHeadRevisionId
    ) {
      setInput(blank);
      setLink('');
      setView({ state: 'saved', passage: review.target.blockId !== undefined, number: review.source.number });
    } else if (result.state === 'conflict') setView({ state: 'stale' });
    else if (result.state === 'retired' || result.state === 'signed-out') setView({ state: 'retired' });
    else if (result.state === 'denied') setView({ state: 'denied' });
    else if (result.state === 'unavailable' || result.state === 'uncertain' || result.state === 'acknowledged')
      setView({ state: 'uncertain', review, intent });
    else setView({ state: result.state === 'not-found' ? 'not-found' : 'invalid' });
  }

  async function save(review: Review) {
    const target = await inspect(review.target, review.notebookId);
    if (!current()) return;
    if (target.state === 'retired' || target.state === 'signed-out') return setView({ state: 'retired' });
    if (
      target.state !== 'ready' ||
      target.documentId !== review.target.documentId ||
      target.revisionId !== review.target.revisionId ||
      target.sha256 !== review.target.sha256 ||
      (review.publicationId &&
        (target.mediaSelection?.representation !== 'public' ||
          target.mediaSelection.publicationId !== review.publicationId))
    ) {
      return correct(review.source, null, m.knowledge_reference_repair_target_unavailable({}, options));
    }
    if (review.target.blockId !== undefined && !referenceBlock(target.body, review.target.blockId))
      return correct(review.source, 'blockId', m.rwkbfix_block({}, options));
    const result = await readSource();
    if (!current()) return;
    const reference = sourceReference(result, selection, expected);
    if (!reference || result.state !== 'ready') return setView({ state: failure(result) });
    const previous = review.source.reference.target;
    if (previous?.kind !== 'revision' || !sameExactReferenceTarget(reference.target, previous))
      return setView({ state: 'stale' });
    const { head } = result;
    const intent: Intent = {
      ...expected,
      credential: result.credential,
      idempotencyKey: crypto.randomUUID(),
      documentId: head.documentId,
      expectedHeadRevisionId: selection.sourceRevisionId,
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
    view.state === 'editing'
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
  function evidence(target: Target, proposed?: Review) {
    const location = m.rwkbfix_destination({}, options);
    const heading = `${fields}-${proposed ? 'new' : 'old'}`;
    const side = review ? 'row-span-4 grid grid-rows-subgrid sm:row-span-3' : 'space-y-2';
    const positions = review
      ? 'row-span-2 grid-rows-subgrid sm:row-span-1 sm:grid-cols-2 sm:grid-rows-1'
      : 'grid-cols-2';
    return (
      <section
        className={`min-w-0 ${side} ${proposed ? 'border-s border-border ps-3 sm:ps-4' : ''}`}
        aria-labelledby={heading}
      >
        <h3 id={heading} className="text-sm font-semibold sm:text-base">
          {proposed ? replacementLabel : currentLabel}
        </h3>
        <dl className={`grid min-w-0 gap-x-3 gap-y-1 ${positions}`}>
          <KnowledgeValue
            label={location}
            value={
              target.blockId === undefined ? (
                <strong className="font-semibold">{copy.whole}</strong>
              ) : (
                <>
                  <strong className="block font-semibold">{copy.passage}</strong>
                  <ResourceIdentifier
                    locale={locale}
                    label={location}
                    value={target.blockId}
                    peers={compared.map((item) => item.blockId ?? '')}
                  />
                </>
              )
            }
          />
          <KnowledgeIdentity
            locale={locale}
            label={copy.revisionId}
            value={target.revisionId}
            peers={compared.map((item) => item.revisionId)}
          />
        </dl>
        <div className="min-w-0 space-y-2">
          {proposed && (
            <>
              <p className="text-sm font-medium">
                <bdi>{proposed.title}</bdi>
              </p>
              <PassagePreview text={proposed.excerpt} />
            </>
          )}
          <KnowledgeDetails label={copy.details}>
            <dl className="grid min-w-0 gap-2">
              <KnowledgeIdentity
                locale={locale}
                label={copy.documentId}
                value={target.documentId}
                peers={compared.map((item) => item.documentId ?? '')}
              />
              <KnowledgeIdentity
                locale={locale}
                label={copy.digest}
                value={target.sha256}
                peers={compared.map((item) => item.sha256 ?? '')}
              />
            </dl>
          </KnowledgeDetails>
        </div>
      </section>
    );
  }

  function edit() {
    if (current() && !running.current && view.state === 'review')
      setView({ state: 'editing', source: view.review.source });
  }

  return (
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
      {view.state === 'saved' && (
        <dl id={`${fields}-saved`}>
          <KnowledgeValue label={m.rwkbfix_destination({}, options)} value={view.passage ? copy.passage : copy.whole} />
        </dl>
      )}
      {view.state === 'review' && (
        <p ref={feedback} tabIndex={-1} aria-describedby={wholeWarning} className="scroll-mt-24 text-sm font-medium">
          {m.rwkbfix_review({}, options)}
        </p>
      )}
      {source && (
        <section className="min-w-0 space-y-2">
          <h2 className="text-base font-semibold">
            <bdi>{source.title}</bdi>
          </h2>
          {source.label && (
            <p className="border-s-2 border-border ps-3">
              <span className="sr-only">{copy.label} </span>
              <bdi className="whitespace-pre-wrap">{source.label}</bdi>
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            <span className="tabular-nums">[{source.number}] </span>
            <span className="sr-only">{copy.role} </span>
            {copy.roles[source.reference.role]}
          </p>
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
          </KnowledgeDetails>
        </section>
      )}
      {before?.kind === 'revision' && (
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
            {m.knowledge_private_save({}, options)}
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
      <SourceLink address={selection.address} locale={locale} />
    </div>
  );
}
