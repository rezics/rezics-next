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
import { ReferenceIdentity, referenceInput } from './reference-view';
import { KnowledgeValue, knowledgeControl, knowledgeLink } from './workspace';

type Target = Extract<KnowledgeReferenceTarget, { kind: 'revision' }>;
type Expected = { viewer: string; csrfToken: string };
type Intent = Readonly<Omit<KnowledgeRevisionCommand, 'authorization'> & Expected & { credential: string }>;
type Source = { title: string; reference: KnowledgeReference; label: string };
type Review = { source: Source; target: Target; title: string; notebookId: string | null };
type View =
  | { state: 'loading' | 'missing' | 'stale' | 'denied' | 'retired' | 'saved' | 'not-found' | 'invalid' }
  | { state: 'editing'; source: Source; issue?: 'invalid' | 'target' }
  | { state: 'review'; review: Review }
  | { state: 'uncertain'; review: Review; intent: Intent };
type Visit = {
  expected: Expected;
  current: () => boolean;
  subscribe: (retire: () => void) => () => void;
};

const blank = { documentId: '', revisionId: '', sha256: '', blockId: '', notebookId: '' };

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
    return {
      expected: { viewer, csrfToken },
      current,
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
      className={knowledgeLink}
    >
      {m.knowledge_reference_repair_open_source({}, { locale })}
    </Link>
  );
}

function ReferenceRepairVisit({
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
  const headers = { 'X-CSRF-Token': expected.csrfToken };
  const [view, setView] = useState<View>({ state: 'loading' });
  const [input, setInput] = useState(blank);
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const running = useRef(false);
  const current = () => active.current && visit.current();
  const readSource = () =>
    readKnowledgePrivateVisit({ data: { address: selection.address, expected }, headers }).catch(
      (): KnowledgePrivateVisitRead => ({ state: 'unavailable', status: 503 }),
    );

  useLayoutEffect(() => {
    active.current = true;
    const stop = visit.subscribe(() => {
      active.current = false;
      setView({ state: 'retired' });
      setInput(blank);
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
              source: { title: result.head.title, reference, label: referenceLabel(result.head.body, reference.id) },
            }
          : { state: failure(result) },
      );
    });
    return () => {
      live = false;
    };
  }, [selection, visit]);

  const unresolved = busy || view.state === 'uncertain';
  const dirty = view.state === 'review' || (view.state === 'editing' && Object.values(input).some(Boolean));
  useAuthoringDeparture(dirty || unresolved, unresolved, JSON.stringify([input, view.state, busy]));

  function inspect(target: KnowledgeReferenceTarget, notebookId: string | null) {
    return inspectKnowledgePrivateReferenceRequest({ data: { target, locale, notebookId, expected }, headers }).catch(
      () => ({ state: 'unavailable' as const }),
    );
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

  async function preview(source: Source) {
    const documentId = input.documentId.trim();
    const revisionId = input.revisionId.trim();
    const sha256 = input.sha256.trim();
    const blockId = input.blockId;
    const notebookId = input.notebookId.trim() || null;
    const target = parseReferenceTarget(
      revisionId || sha256
        ? { kind: 'revision', documentId, revisionId, sha256, ...(blockId ? { blockId } : {}) }
        : { kind: 'document', documentId },
    );
    const edit = (issue: 'invalid' | 'target') => setView({ state: 'editing', source, issue });
    if (!target || (notebookId !== null && !isKnowledgeId(notebookId)) || blockId.length > 256) return edit('invalid');
    const result = await inspect(target, notebookId);
    if (!current()) return;
    if (result.state === 'retired' || result.state === 'signed-out') return setView({ state: 'retired' });
    if (result.state !== 'ready' || (blockId && !referenceBlock(result.body, blockId))) return edit('target');
    const replacement = parseReferenceTarget({
      kind: 'revision',
      documentId: result.documentId,
      revisionId: result.revisionId,
      sha256: result.sha256,
      ...(blockId ? { blockId } : {}),
    });
    if (
      result.documentId !== documentId ||
      replacement?.kind !== 'revision' ||
      sameExactReferenceTarget(source.reference.target, replacement)
    )
      return edit('invalid');
    setView({ state: 'review', review: { source, target: replacement, title: result.title, notebookId } });
  }

  async function send(review: Review, intent: Intent) {
    const result = await reviseKnowledgePrivateDocumentRequest({ data: intent, headers }).catch(() => ({
      state: 'uncertain' as const,
    }));
    if (!current()) return;
    if (
      result.state === 'acknowledged' &&
      result.receipt.documentId === intent.documentId &&
      result.receipt.revisionId !== intent.expectedHeadRevisionId
    ) {
      setInput(blank);
      setView({ state: 'saved' });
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
      (review.target.blockId !== undefined && !referenceBlock(target.body, review.target.blockId))
    ) {
      return setView({ state: 'editing', source: review.source, issue: 'target' });
    }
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
  return (
    <div className="min-w-0 space-y-5" aria-busy={busy || view.state === 'loading'}>
      {status && <p role={view.state === 'loading' || view.state === 'saved' ? 'status' : 'alert'}>{status}</p>}
      {source && (
        <>
          <h2 className="break-words text-base font-semibold">
            <bdi>{source.title}</bdi>
          </h2>
          <dl className="min-w-0 space-y-2">
            <KnowledgeValue
              label={m.knowledge_private_revision({}, options)}
              value={selection.sourceRevisionId}
              exact
            />
            {source.label && <KnowledgeValue label={copy.label} value={source.label} />}
          </dl>
          <div className="grid min-w-0 gap-5 md:grid-cols-2">
            <section className="min-w-0 space-y-2">
              <h3 className="font-semibold">{m.knowledge_reference_repair_old({}, options)}</h3>
              <ReferenceIdentity reference={source.reference} locale={locale} />
            </section>
            {(view.state === 'review' || view.state === 'uncertain') && (
              <section className="min-w-0 space-y-2">
                <h3 className="font-semibold">{m.knowledge_reference_repair_new({}, options)}</h3>
                <p>
                  <bdi>{view.review.title}</bdi>
                </p>
                <ReferenceIdentity reference={{ ...source.reference, target: view.review.target }} locale={locale} />
              </section>
            )}
          </div>
        </>
      )}
      {view.state === 'editing' && (
        <form
          className="grid min-w-0 gap-4 border-t border-border pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void during(() => preview(view.source));
          }}
        >
          <h3 className="font-semibold">{m.knowledge_reference_repair_new({}, options)}</h3>
          <p className="text-sm text-muted-foreground">{m.knowledge_reference_repair_replacement_head({}, options)}</p>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            {(Object.keys(blank) as Array<keyof typeof blank>).map((field) => (
              <Field key={field} className="min-w-0">
                <FieldLabel htmlFor={`${fields}-${field}`}>{labels[field]}</FieldLabel>
                <Input
                  id={`${fields}-${field}`}
                  className={referenceInput}
                  dir="ltr"
                  autoComplete="off"
                  value={input[field]}
                  disabled={busy}
                  required={field === 'documentId'}
                  maxLength={field === 'blockId' ? 256 : field === 'sha256' ? 64 : 36}
                  onChange={(event) => setInput({ ...input, [field]: event.currentTarget.value })}
                />
              </Field>
            ))}
          </div>
          {view.issue && (
            <p role="alert">
              {view.issue === 'invalid' ? copy.invalid : m.knowledge_reference_repair_target_unavailable({}, options)}
            </p>
          )}
          <Button type="submit" variant="outline" className={knowledgeControl} disabled={busy}>
            {m.knowledge_reference_repair_preview({}, options)}
          </Button>
        </form>
      )}
      {view.state === 'review' && (
        <div className="flex flex-wrap gap-2">
          <Button className={knowledgeControl} disabled={busy} onClick={() => void during(() => save(view.review))}>
            {m.knowledge_private_save({}, options)}
          </Button>
          <Button
            variant="outline"
            className={knowledgeControl}
            disabled={busy}
            onClick={() => setView({ state: 'editing', source: view.review.source })}
          >
            {copy.edit}
          </Button>
        </div>
      )}
      {view.state === 'uncertain' && (
        <>
          <p role="alert">{m.knowledge_private_uncertain({}, options)}</p>
          <Button
            className={knowledgeControl}
            disabled={busy}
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
