import { CatalogueNameFields, CatalogueNameLookup } from './catalogue-name-fields';
import { ResourceIdentifier } from '../../resource-identifier';
import { creditLabel, distinguishTargets, roleFirst, targetPeers, type ScopedTargetSearch } from './credit-fields';
import { ReadingDate } from '../pages/reading-date';
import { firstStatementControl } from './statement-focus';
import { CreatedSubjectIdentity, CreateSubjectActions } from './create-subject-layout';
import { catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { pickText } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { EntityPicker, type EntityPickerSearch, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Field, FieldError, FieldLabel, FieldTitle } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { albumFieldLabel, albumCreateCorrections, type AlbumCorrection, type AlbumRow } from './album-create-guidance';
import { AlbumCreateReview, SubmittedAlbumFacts, albumCreateFingerprint } from './album-create-review';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { CreateSubjectLanguageRemove } from './create-subject-language-remove';
import { useSpecialistLanguageAddFocus } from './specialist-language-add-focus';
import {
  albumDraft,
  albumFields,
  albumTarget,
  albumType,
  type AlbumCommand,
  type AlbumTransport,
} from './album-profile';
import type { CreateFailure, CreateResult, TermDraft } from './create-subject';
import { isAllowedCreateAuthority, observedCreateAuthority, type CreateAuthority } from './identity-intake';
import { CreateAuthorityStatus } from './identity-intake-view';
import { QualifierInput } from './relation-editor';
import type { StatementInput } from './statement-editor';
import { ScalarControl } from './statement-editor-view';
import { DefinitionGuideLink } from './definition-guide-view';
import { DefinitionMeaning } from './definition-meaning';
import { InitialFieldChoice } from './initial-field-choice';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../threads/authoring-departure';

type Row = AlbumRow;
type TermRow = TermDraft & { id: number };
type StatementEdit = (current: StatementInput) => StatementInput | undefined;

// Semantic form owners retain form state; the lower family supplies only presentation.
const panelClassName =
  'min-w-0 max-w-full space-y-4 border-t pt-4 [overflow-wrap:anywhere] [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-ring [&_input:focus-visible]:outline-2 [&_input:focus-visible]:outline-offset-2 [&_input:focus-visible]:outline-ring [&:focus-visible]:outline-2 [&:focus-visible]:outline-offset-2 [&:focus-visible]:outline-ring [&_textarea:focus-visible]:outline-2 [&_textarea:focus-visible]:outline-offset-2 [&_textarea:focus-visible]:outline-ring';

const actionClassName = 'ui-control';
const inputClassName = 'min-w-0';
function albumControl(target: HTMLElement) {
  const precision = target.querySelector<HTMLElement>('[id$="-fact-precision"]');
  if (precision) {
    if (precision.hasAttribute('data-placeholder')) return precision;
    return (
      target.querySelector<HTMLElement>('[id$="-fact-day"]') ??
      target.querySelector<HTMLElement>('[id$="-fact-month"]') ??
      target.querySelector<HTMLElement>('[id$="-fact-year"]') ??
      precision
    );
  }
  return firstStatementControl(target) ?? target;
}
const labelClassName = 'min-w-0 max-w-full flex-wrap [overflow-wrap:anywhere]';
// Keep the shared Select trigger at the same phone target size as its neighboring fields.
const selectClassName = 'w-full min-w-0 max-w-full';
// QualifierInput has no class prop. Keep its caller's input/label sizing local to these rows.
const qualifierClassName =
  'min-w-0 w-full sm:w-auto sm:basis-64 sm:flex-1 [&_[data-slot=field-label]]:min-w-0 [&_[data-slot=field-label]]:max-w-full [&_[data-slot=field-label]]:flex-wrap [&_[data-slot=field-label]]:[overflow-wrap:anywhere]';

/** Initial facts only. Every optional assertion begins with the reader explicitly adding its field. */
export const AlbumProfileCreate = catalogueEditor(AlbumProfileCreateBoundary);

function AlbumProfileCreateBoundary(props: Parameters<typeof AlbumProfileCreateLive>[0]) {
  return (
    <AuthoringDepartureBoundary>
      <AlbumProfileCreateLive {...props} />
    </AuthoringDepartureBoundary>
  );
}

function AlbumProfileCreateLive({
  release,
  metadataCurrent,
  onReload,
  locale,
  transport,
  search,
  session = 'signed-in',
  enabled,
}: {
  release: Release;
  metadataCurrent: (release: Release) => boolean;
  onReload: () => Promise<void>;
  locale: string;
  transport: AlbumTransport;
  search: ScopedTargetSearch;
  session?: string;
  enabled: boolean;
}) {
  const lifetime = useEditorLifetime();
  const client = useQueryClient();
  const o = { locale: locale as never };
  const eligibilityKey = ['catalogue-album', 'eligibility', locale, String(lifetime.generation), session];
  const eligibilityQuery = useQuery({
    queryKey: eligibilityKey,
    queryFn: async () => {
      if (session === 'signed-out') return { state: 'guest' } satisfies CreateAuthority;
      if (!transport.eligibility) return { state: 'unknown', reason: 'unavailable' } satisfies CreateAuthority;
      return observedCreateAuthority(await transport.eligibility());
    },
    enabled: !!transport.eligibility && session !== 'unknown',
    retry: false,
    staleTime: 0,
  });
  const observedAuthority: CreateAuthority | null = !transport.eligibility
    ? null
    : session === 'signed-out'
      ? { state: 'guest' }
      : session === 'unknown'
        ? null
        : eligibilityQuery.data
          ? observedCreateAuthority(eligibilityQuery.data)
          : eligibilityQuery.isError
            ? { state: 'unknown', reason: 'unavailable' }
            : null;
  async function refreshCreateEligibility(
    source: AlbumTransport = transport,
    sourceSession: string = session,
    sourceKey: readonly unknown[] = eligibilityKey,
  ): Promise<CreateAuthority> {
    if (!source.eligibility) return { state: 'unknown', reason: 'unavailable' };
    if (sourceSession === 'signed-out') return { state: 'guest' };
    try {
      return observedCreateAuthority(
        await client.fetchQuery({
          queryKey: sourceKey,
          queryFn: () => source.eligibility!(),
          staleTime: 0,
          retry: false,
        }),
      );
    } catch {
      const next: CreateAuthority = { state: 'unknown', reason: 'unavailable' };
      client.setQueryData(sourceKey, next);
      return next;
    }
  }
  const metadataReady = metadataCurrent(release);
  const termsId = useId();
  const nextTermId = useRef(1);
  const focusAddedLanguage = useSpecialistLanguageAddFocus();
  const currentRelease = useRef(release);
  currentRelease.current = release;
  const [terms, setTerms] = useState<TermRow[]>([{ id: 0, language: locale, label: '', description: '', aliases: '' }]);
  const currentTerms = useRef(terms);
  const draftRevision = useRef(0);
  const replaceTerms = (next: TermRow[] | ((current: TermRow[]) => TermRow[])) => {
    const updated = typeof next === 'function' ? next(currentTerms.current) : next;
    if (updated !== currentTerms.current) draftRevision.current++;
    currentTerms.current = updated;
    setTerms(updated);
  };
  const termIds = useRef<ReadonlySet<number>>(new Set());
  termIds.current = new Set(terms.map((term) => term.id));
  const [rows, setRows] = useState<Row[]>([]);
  const currentRows = useRef(rows);
  const replaceRows = (next: Row[]) => {
    if (next !== currentRows.current) draftRevision.current++;
    currentRows.current = next;
    setRows(next);
  };
  const [failure, setFailure] = useState<CreateFailure>();
  const [corrections, setCorrections] = useState<AlbumCorrection[]>([]);
  const [created, setCreated] = useState<Extract<CreateResult, { ok: true }>>();
  const [busy, setBusy] = useState(false);
  const [admissionPending, setAdmissionPending] = useState(false);
  const admissionEpisode = useRef<{ promise: Promise<void> } | null>(null);
  const [admissionNotice, setAdmissionNotice] = useState<'stale' | 'authority' | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const reviewReturnFocus = useRef(false);
  const reviewRevision = useRef(0);
  const pending = useRef<AlbumCommand | null>(null);
  const running = useRef(false);
  const [review, setReview] = useState<{ status: 'closed' | 'current' | 'stale'; fingerprint?: string }>({
    status: 'closed',
  });
  const reviewState = useRef(review);
  reviewState.current = review;
  const fingerprint = albumCreateFingerprint(
    release,
    terms,
    rows.map((row) => row.statement),
  );
  if (review.status === 'current' && review.fingerprint !== fingerprint)
    setReview(review.fingerprint ? { status: 'stale', fingerprint: review.fingerprint } : { status: 'stale' });
  const eligibilityBlocksNewCreate =
    !!transport.eligibility && !pending.current && !isAllowedCreateAuthority(observedAuthority);
  const reviewReady = review.status === 'current' && review.fingerprint === fingerprint;
  const admissionInputs = useRef({
    release,
    transport,
    create: transport.create,
    eligibility: transport.eligibility,
    enabled,
    session,
    locale,
    metadataReady,
    revision: 0,
  });
  const previousInputs = admissionInputs.current;
  const inputsChanged =
    previousInputs.release !== release ||
    previousInputs.transport !== transport ||
    previousInputs.create !== transport.create ||
    previousInputs.eligibility !== transport.eligibility ||
    previousInputs.enabled !== enabled ||
    previousInputs.session !== session ||
    previousInputs.locale !== locale ||
    previousInputs.metadataReady !== metadataReady;
  admissionInputs.current = {
    release,
    transport,
    create: transport.create,
    eligibility: transport.eligibility,
    enabled,
    session,
    locale,
    metadataReady,
    revision: previousInputs.revision + (inputsChanged ? 1 : 0),
  };
  const currentDraft = useRef({ release, terms: currentTerms.current, rows: currentRows.current, metadataCurrent });
  currentDraft.current = { release, terms: currentTerms.current, rows: currentRows.current, metadataCurrent };
  const fields = albumFields(release);
  const choices = metadataReady ? [...new Set([...fields.scalar, ...fields.relations, ...fields.classifications])] : [];
  const shortcuts = ['schema:contributor', 'schema:datePublished', 'schema:genre', 'schema:inLanguage']
    .filter((property) => choices.includes(property))
    .map((property) => ({ property, label: albumFieldLabel(property, locale)! }));
  const featured = shortcuts.map(({ property }) => property);
  const locked = busy || !!pending.current || !enabled || !metadataReady;
  const admission = useRef({ locked, created });
  admission.current = { locked, created };
  const editable = () =>
    lifetime.active() &&
    !admission.current.locked &&
    !admission.current.created &&
    !running.current &&
    !pending.current &&
    metadataCurrent(release);
  const reviewing = reviewReady && metadataReady;
  const outcome = useRef<HTMLDivElement>(null);
  const failureRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const destination = created ? outcome.current : failure && !busy ? failureRef.current : null;
    if (!destination) return;
    destination.focus({ preventScroll: true });
    destination.scrollIntoView?.({ block: 'center' });
  }, [created, failure, busy]);

  function editFromReview(targetId: string) {
    if (!editable()) return;
    reviewRevision.current++;
    if (admissionEpisode.current) setAdmissionNotice('stale');
    flushSync(() => setReview({ status: 'closed' }));
    const target = formRef.current?.ownerDocument.getElementById(targetId);
    if (!target) return;
    const details = target.closest('details');
    if (details) details.open = true;
    const input = albumControl(target);
    input.focus({ preventScroll: true });
    input.scrollIntoView?.({ block: 'center' });
  }
  const definiteFailure = failure && failure.reason !== 'unavailable';
  const [departed, setDeparted] = useState(false);

  useLayoutEffect(() => {
    if (!reviewReturnFocus.current || review.status !== 'closed') return;
    reviewReturnFocus.current = false;
    const first = document.getElementById(`${termsId}-label-0`);
    if (first instanceof HTMLElement && !first.matches(':disabled')) first.focus();
    else
      formRef.current
        ?.querySelector<HTMLElement>(
          'input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [role="combobox"]:not(:disabled)',
        )
        ?.focus();
  }, [review.status, termsId, metadataReady]);

  useLayoutEffect(() => {
    if (admissionNotice !== 'authority') return;
    const status = formRef.current?.querySelector<HTMLElement>('[role="alert"]');
    if (!status) return;
    status.tabIndex = -1;
    status.focus();
  }, [admissionNotice, observedAuthority]);

  const termEditingAdmitted = useRef<() => boolean>(() => false);
  termEditingAdmitted.current = () =>
    lifetime.active() &&
    !departed &&
    !created &&
    !busy &&
    !running.current &&
    !pending.current &&
    enabled &&
    metadataCurrent(release);
  const updateTerm = (id: number, field: keyof TermDraft, value: string) => {
    const admitted = () => termEditingAdmitted.current() && termIds.current.has(id);
    if (!admitted()) return;
    if (failure?.reason === 'invalid' && !pending.current) {
      const remaining = corrections.filter((entry) => entry.target !== `${termsId}-${field}-${id}`);
      if (remaining.length !== corrections.length) {
        setCorrections(remaining);
        if (!remaining.length) setFailure(undefined);
      }
    }
    replaceTerms((previous) => {
      if (!admitted() || !previous.some((row) => row.id === id)) return previous;
      return previous.map((row) => (row.id === id ? { ...row, [field]: value } : row));
    });
  };
  // Observe the producer's retained state, including rows whose metadata is unavailable.
  // The default language and an extra blank language scaffold are not authored terms.
  const dirty =
    rows.length > 0 ||
    terms.some(
      (term) =>
        !!(term.label || term.description || term.aliases) ||
        (term.id === 0 ? term.language !== locale : !!term.language),
    );
  const departure = useAuthoringDeparture(
    () => lifetime.active() && !created && (dirty || !!pending.current),
    () => !!pending.current,
    String(lifetime.generation),
    undefined,
    () => {
      // Retire local recovery before the router starts destination reads. A sent create
      // still belongs to the native producer and is neither cancelled nor reversed.
      lifetime.retire();
      pending.current = null;
      admissionEpisode.current = null;
      running.current = false;
      replaceTerms([]);
      replaceRows([]);
      setFailure(undefined);
      setCorrections([]);
      setAdmissionNotice(null);
      setReview({ status: 'closed' });
      setDeparted(true);
    },
    undefined,
    {
      title: m.thread_authoring_leave_title({}, o),
      unsaved: m.thread_authoring_leave_unsaved({}, o),
      pending: m.thread_authoring_leave_pending({}, o),
    },
  );

  async function send() {
    if (!pending.current) return;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      const result = await transport.create(pending.current);
      if (!lifetime.active()) return;
      if (result.ok) {
        // Native success releases departure protection before exposing its returned reader.
        departure.release();
        setCreated(result);
      } else {
        setFailure(result);
        setCorrections(albumCreateCorrections(result.errors ?? [], terms, rows, release, locale, termsId));
        if (result.refreshDefinitions) await onReload();
      }
    } catch {
      if (!lifetime.active()) return;
      setFailure({ ok: false, reason: 'unavailable' });
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      setBusy(false);
    }
  }

  async function submit() {
    if (!lifetime.active()) return;
    if (admissionEpisode.current) return admissionEpisode.current.promise;
    if (running.current || created || !enabled || (pending.current && definiteFailure)) return;
    if (pending.current) {
      await send();
      return;
    }
    if (!metadataCurrent(release) || eligibilityBlocksNewCreate) return;
    const draft = albumDraft(
      release,
      terms,
      rows.map((row) => row.statement),
    );
    if (draft.errors.length) {
      setFailure({ ok: false, reason: 'invalid', errors: draft.errors });
      setCorrections(albumCreateCorrections(draft.errors, terms, rows, release, locale, termsId));
      setReview({ status: 'closed' });
      return;
    }
    if (!reviewReady) {
      reviewRevision.current++;
      setAdmissionNotice(null);
      setFailure(undefined);
      setCorrections([]);
      setReview({ status: 'current', fingerprint });
      return;
    }
    const reviewed = {
      fingerprint,
      draftRevision: draftRevision.current,
      reviewRevision: reviewRevision.current,
      inputRevision: admissionInputs.current.revision,
      transport,
      session,
      eligibilityKey,
    };
    if (!transport.eligibility) {
      if (!metadataCurrent(release) || !enabled) return;
      pending.current = { item: draft.item, key: crypto.randomUUID() };
      setReview({ status: 'closed' });
      await send();
      return;
    }

    // Claim this reviewed intent before calling the eligibility transport. Other activations
    // join this episode; the original draft is checked again before it can be sent.
    const episode = { promise: Promise.resolve() };
    admissionEpisode.current = episode;
    setAdmissionPending(true);
    setAdmissionNotice(null);
    episode.promise = Promise.resolve().then(async () => {
      try {
        const admitted = await refreshCreateEligibility(reviewed.transport, reviewed.session, reviewed.eligibilityKey);
        if (!lifetime.active() || admissionEpisode.current !== episode) return;

        const latestInputs = admissionInputs.current;
        const latestDraft = currentDraft.current;
        const latestRows = latestDraft.rows;
        const latestFingerprint = albumCreateFingerprint(
          latestDraft.release,
          latestDraft.terms,
          latestRows.map((row) => row.statement),
        );
        const latestReview = reviewState.current;
        const currentReview = latestReview.status === 'current' && latestReview.fingerprint === latestFingerprint;
        const newerReview = currentReview && reviewRevision.current !== reviewed.reviewRevision;
        const stillCurrent =
          latestInputs.revision === reviewed.inputRevision &&
          latestInputs.transport === reviewed.transport &&
          latestInputs.create === reviewed.transport.create &&
          latestInputs.eligibility === reviewed.transport.eligibility &&
          latestInputs.enabled &&
          latestInputs.session === reviewed.session &&
          latestDraft.release === release &&
          latestDraft.metadataCurrent(latestDraft.release) &&
          draftRevision.current === reviewed.draftRevision &&
          reviewRevision.current === reviewed.reviewRevision &&
          currentReview &&
          latestFingerprint === reviewed.fingerprint;

        if (!stillCurrent) {
          if (!newerReview) {
            if (latestReview.status === 'closed') setAdmissionNotice('stale');
            else setReview({ status: 'stale', fingerprint: reviewed.fingerprint });
          }
          return;
        }
        if (!isAllowedCreateAuthority(admitted)) {
          setAdmissionNotice('authority');
          return;
        }

        const latest = albumDraft(
          latestDraft.release,
          latestDraft.terms,
          latestRows.map((row) => row.statement),
        );
        if (latest.errors.length) {
          setReview({ status: 'stale', fingerprint: reviewed.fingerprint });
          return;
        }
        pending.current = { item: latest.item, key: crypto.randomUUID() };
        setReview({ status: 'closed' });
        await send();
      } finally {
        if (lifetime.active() && admissionEpisode.current === episode) {
          admissionEpisode.current = null;
          setAdmissionPending(false);
        }
      }
    });
    await episode.promise;
  }

  if (departed) return null;

  if (created)
    return (
      <section className="min-w-0" aria-labelledby={`${termsId}-created`}>
        <ContentItemFrame as="div" className={panelClassName}>
          <ContentItemHeading className="text-xl font-semibold">
            <span id={`${termsId}-created`} role="status">
              {m.catalogue_create_created({}, o)}
            </span>
          </ContentItemHeading>
          <div data-content-item-slot="preview" className="min-w-0 space-y-4">
            <div
              ref={outcome}
              tabIndex={-1}
              className="min-w-0 space-y-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              <CreatedSubjectIdentity
                id={created.id}
                item={pending.current?.item}
                locale={locale}
                typeLabel={m.rw_catalogue_album({}, o)}
              />
              {pending.current && <SubmittedAlbumFacts item={pending.current.item} rows={rows} locale={locale} />}
            </div>
            {created.reader.state === 'ready' ? (
              <a className={buttonVariants({ className: actionClassName })} href={created.reader.href}>
                {m.catalogue_create_open({}, o)}
              </a>
            ) : (
              <>
                <p>
                  {created.reader.state === 'concealed'
                    ? m.catalogue_create_concealed({}, o)
                    : m.catalogue_create_reader_unavailable({}, o)}
                </p>
                <Button
                  className={actionClassName}
                  disabled={busy}
                  onClick={async () => {
                    if (!lifetime.active() || running.current) return;
                    running.current = true;
                    setBusy(true);
                    try {
                      const reader = await transport.read(created.id);
                      if (!lifetime.active()) return;
                      setCreated({ ...created, reader });
                    } catch {
                      if (!lifetime.active()) return;
                      setCreated({ ...created, reader: { state: 'unavailable' } });
                    } finally {
                      if (!lifetime.active()) return;
                      running.current = false;
                      setBusy(false);
                    }
                  }}
                >
                  {m.catalogue_retry_loading_result({}, o)}
                </Button>
              </>
            )}
          </div>
        </ContentItemFrame>
      </section>
    );

  const issues = failure ? corrections : [];

  return (
    <form
      ref={formRef}
      className="min-w-0 space-y-6"
      aria-busy={busy || admissionPending}
      onSubmit={(event) => {
        event.preventDefault();
        if (!reviewReady && !pending.current) void submit();
      }}
    >
      {transport.eligibility ? (
        <CreateAuthorityStatus
          locale={locale}
          authority={observedAuthority}
          href={`/${locale}/catalogue/album`}
          {...(admissionPending || eligibilityQuery.isPending || eligibilityQuery.isFetching ? { pending: true } : {})}
          onRetry={() => {
            if (admissionEpisode.current) void admissionEpisode.current.promise;
            else void refreshCreateEligibility();
          }}
        />
      ) : null}
      {admissionPending && <p role="status">{m.identity_intake_authority_reading({}, o)}</p>}
      {admissionNotice === 'stale' && <p role="status">{m.catalogue_create_review_stale({}, o)}</p>}
      <div hidden={reviewing} className="min-w-0 space-y-6">
        <fieldset disabled={locked} className="min-w-0">
          <legend className="sr-only">{m.catalogue_create_terms({}, o)}</legend>
          <div className="min-w-0 space-y-4">
            <ContentItemHeading className="sr-only">{m.catalogue_create_terms({}, o)}</ContentItemHeading>
            <div data-content-item-slot="preview" className="flex min-w-0 flex-wrap items-end gap-x-4 gap-y-2">
              {terms.map((term, index) => (
                <fieldset
                  key={term.id}
                  id={`${termsId}-${term.id}`}
                  className={index === 0 ? 'min-w-0 w-full space-y-2' : 'w-full min-w-0 space-y-3 border-t pt-5'}
                >
                  <legend className="sr-only">{term.language || m.catalogue_create_language({}, o)}</legend>
                  <CatalogueNameFields
                    term={term}
                    locale={locale}
                    additional={index > 0}
                    optionalLabel={index === 0 ? m.album_other_names({}, o) : undefined}
                    lookup={index === 0 ? <CatalogueNameLookup locale={locale} name={term.label} /> : null}
                    control={(field) => `${termsId}-${field}-${term.id}`}
                    onChange={(field, value) => updateTerm(term.id, field, value)}
                    feedback={(id) => ({ error: issues.find((entry) => entry.target === id)?.advice })}
                  />
                  {index > 0 && (
                    <CreateSubjectLanguageRemove
                      locale={locale}
                      populated={!!(term.language || term.label || term.description || term.aliases)}
                      rowId={`${termsId}-${term.id}`}
                      focusId={terms[index + 1] ? `${termsId}-language-${terms[index + 1]!.id}` : `${termsId}-add`}
                      disabled={locked}
                      onRemove={() => {
                        if (locked || running.current || pending.current || !metadataCurrent(release)) return false;
                        replaceTerms((previous) => previous.filter((row) => row.id !== term.id));
                        setFailure(undefined);
                        return true;
                      }}
                    />
                  )}
                </fieldset>
              ))}
              <Button
                id={`${termsId}-add`}
                className="ui-control px-0 text-sm underline underline-offset-4"
                type="button"
                variant="link"
                disabled={locked}
                onClick={(event) => {
                  if (!termEditingAdmitted.current() || currentRelease.current !== release) return;
                  const id = nextTermId.current++;
                  replaceTerms((previous) => [
                    ...previous,
                    { id, language: '', label: '', description: '', aliases: '' },
                  ]);
                  focusAddedLanguage(
                    event,
                    `${termsId}-language-${id}`,
                    () =>
                      termEditingAdmitted.current() && currentRelease.current === release && termIds.current.has(id),
                  );
                }}
              >
                {m.catalogue_create_add_language({}, o)}
              </Button>
            </div>
          </div>
        </fieldset>
        <section
          role="group"
          className="min-w-0 space-y-4 [overflow-wrap:anywhere]"
          aria-label={m.album_initial_facts({}, o)}
        >
          <ContentItemHeading className="text-lg font-semibold">{m.album_initial_facts({}, o)}</ContentItemHeading>
          {!rows.length && <p className="text-sm text-muted-foreground">{m.album_initial_help({}, o)}</p>}
          {rows.map((row) => (
            <AlbumInitialField
              key={row.id}
              row={row}
              corrections={issues}
              release={release}
              metadataReady={metadataReady}
              locale={locale}
              search={search}
              disabled={locked}
              change={(update, selected) => {
                if (!editable()) return false;
                const item = currentRows.current.find((item) => item.id === row.id);
                if (!item) return false;
                const statement = update(item.statement);
                if (!statement) return false;
                const before = item.statement.qualifiers ?? [];
                if (failure?.reason === 'invalid') {
                  const id = 'album-row-' + row.id;
                  const changedParts = before.flatMap((part, index) =>
                    statement.qualifiers?.includes(part)
                      ? []
                      : [id + '-qualifier-' + (item.qualifierIds?.[index] ?? index)],
                  );
                  const remaining = corrections.filter(({ target }) => {
                    if (target === id || (target && changedParts.includes(target))) return false;
                    if (target === 'album-citation-' + row.id)
                      return statement.references === item.statement.references;
                    if (target === id + '-value' || target?.startsWith(id + '-fact-'))
                      return statement.value === item.statement.value;
                    return true;
                  });
                  if (remaining.length !== corrections.length) setCorrections(remaining);
                  if (!remaining.length) setFailure(undefined);
                }
                let nextQualifierId = item.nextQualifierId ?? before.length;
                const qualifierIds = (statement.qualifiers ?? []).map((part) => {
                  const at = before.findIndex((old) => old.property.id === part.property.id);
                  return at < 0 ? nextQualifierId++ : (item.qualifierIds?.[at] ?? at);
                });
                // Only retain labels for the exact targets still present in this admitted row.
                const targets = [statement, ...(statement.qualifiers ?? [])].flatMap((part) => {
                  const value = part.value.type === 'value' ? part.value.content : null;
                  if (typeof value !== 'string' || release.properties[part.property.id]?.datatype !== 'wikibase-item')
                    return [];
                  const descriptor = selected?.find((candidate) => candidate.id === value) ?? item.picked?.[value];
                  return descriptor?.id === value ? [[value, descriptor] as const] : [];
                });
                replaceRows(
                  currentRows.current.map((current) =>
                    current === item
                      ? { ...item, picked: Object.fromEntries(targets), statement, qualifierIds, nextQualifierId }
                      : current,
                  ),
                );
                return true;
              }}
              remove={() => {
                if (!editable()) return;
                replaceRows(currentRows.current.filter((item) => item.id !== row.id));
                if (failure?.reason === 'invalid') {
                  const remaining = corrections.filter(
                    ({ target }) =>
                      target !== 'album-citation-' + row.id &&
                      target !== 'album-row-' + row.id &&
                      !target?.startsWith('album-row-' + row.id + '-'),
                  );
                  setCorrections(remaining);
                  if (!remaining.length) setFailure(undefined);
                }
              }}
            />
          ))}
          <fieldset disabled={locked} className="flex min-w-0 flex-wrap items-end gap-3">
            <InitialFieldChoice
              id={`${termsId}-field`}
              fieldLabel={(id) => albumFieldLabel(id, locale)}
              shortcuts={shortcuts}
              groups={[{ properties: featured }, { properties: choices.filter((id) => !featured.includes(id)) }]}
              release={release}
              occupied={rows.map((row) => row.statement.property.id)}
              locale={locale}
              disabled={locked}
              fieldClassName="min-w-0 flex-1"
              labelClassName="sr-only"
              selectClassName="w-full"
              buttonClassName="ui-control"
              add={(property) => {
                if (!editable()) return false;
                const id = crypto.randomUUID();
                replaceRows([
                  ...currentRows.current,
                  {
                    id,
                    statement: {
                      property: { id: property },
                      value: { type: 'value', content: '' },
                      qualifiers: [],
                      references: [],
                      rank: 'normal',
                    },
                  },
                ]);
                return {
                  targetId:
                    property === 'schema:datePublished'
                      ? `album-row-${id}-fact-precision`
                      : property === 'schema:inLanguage'
                        ? `album-row-${id}-fact-value`
                        : `album-row-${id}-value`,
                  current: () => editable() && currentRows.current.some((row) => row.id === id),
                };
              }}
            />
          </fieldset>
        </section>
        <div className="min-w-0 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          {!metadataReady ? (
            <p role="alert">{m.album_missing({}, o)}</p>
          ) : (
            <NativeDisclosure label={m.rw_works_scope({}, o)} className="open:w-full text-sm">
              <p className="max-w-prose">{m.album_grain({}, o)}</p>
              <p className="max-w-prose">{m.album_scope({}, o)}</p>
              <DefinitionGuideLink
                locale={locale}
                address={{ type: albumType, returnTo: '/' + locale + '/catalogue/album' }}
              />
            </NativeDisclosure>
          )}
          <Button
            className="ui-control px-0 text-sm"
            type="button"
            variant="link"
            disabled={busy}
            id={termsId + '-reload'}
            onClick={() => void onReload()}
          >
            {m.correction_reload({}, o)}
          </Button>
        </div>
      </div>
      {failure && (
        <div
          ref={failureRef}
          tabIndex={-1}
          role="alert"
          className="space-y-3 rounded-xl border border-destructive/40 p-4"
        >
          <p>
            {failure.reason === 'invalid'
              ? m.catalogue_create_invalid({}, o)
              : failure.reason === 'conflict'
                ? m.catalogue_create_conflict({}, o)
                : failure.reason === 'denied'
                  ? m.catalogue_create_denied({}, o)
                  : failure.reason === 'signed-out'
                    ? m.catalogue_create_signed_out({}, o)
                    : m.catalogue_create_uncertain({}, o)}
          </p>
          {issues.map((correction, index) => (
            <p key={index}>
              {metadataReady &&
              correction.target &&
              (terms.some((term) =>
                ['language', 'label', 'description', 'aliases'].some(
                  (field) => correction.target === `${termsId}-${field}-${term.id}`,
                ),
              ) ||
                rows.some(
                  (row) =>
                    correction.target === `album-citation-${row.id}` ||
                    correction.target === `album-row-${row.id}` ||
                    correction.target!.startsWith(`album-row-${row.id}-`),
                )) ? (
                <a
                  className="ui-touch-target inline-flex max-w-full items-center font-medium underline underline-offset-4 wrap-anywhere"
                  href={`#${correction.target}`}
                  onClick={(event) => {
                    event.preventDefault();
                    if (!lifetime.active()) return;
                    // Following an invalid-field correction explicitly reviews a new command.
                    if (failure.reason === 'invalid' && !busy && metadataCurrent(release)) {
                      flushSync(() => {
                        pending.current = null;
                        setFailure({ ...failure });
                      });
                    }
                    const target = event.currentTarget.ownerDocument.getElementById(correction.target!);
                    const disclosure = target?.closest('details');
                    if (disclosure) disclosure.open = true;
                    const control = target && albumControl(target);
                    control?.focus({ preventScroll: true });
                    control?.scrollIntoView?.({ block: 'center' });
                  }}
                >
                  {correction.label}
                </a>
              ) : (
                <span>{correction.label}</span>
              )}
              <span className="block text-sm">{correction.advice}</span>
            </p>
          ))}
          {issues.length > 0 && (
            <NativeDisclosure label={m.catalogue_creation_technical_details({}, o)}>
              {issues.map((issue, index) => (
                <code key={index} className="block break-all" dir="ltr">
                  {issue.pointer} ({issue.code})
                </code>
              ))}
            </NativeDisclosure>
          )}
          {pending.current && definiteFailure && (
            <Button
              className={actionClassName}
              type="button"
              variant="outline"
              onClick={() => {
                if (!lifetime.active() || busy || !pending.current) return;
                flushSync(() => {
                  pending.current = null;
                  setFailure(undefined);
                });
                const destination = formRef.current?.ownerDocument.getElementById(
                  metadataCurrent(release) ? termsId + '-label-0' : termsId + '-reload',
                );
                destination?.focus();
              }}
            >
              {m.catalogue_create_review_new({}, o)}
            </Button>
          )}
        </div>
      )}
      {review.status === 'stale' && <p role="status">{m.catalogue_create_review_stale({}, o)}</p>}
      {reviewing && (
        <AlbumCreateReview
          item={
            albumDraft(
              release,
              terms,
              rows.map((row) => row.statement),
            ).item
          }
          rows={rows}
          release={release}
          locale={locale}
          editTerm={(language, field) => {
            const matchingRows = terms.filter((row) => row.language.trim() === language);
            const [term] = matchingRows;
            if (!term || matchingRows.length !== 1 || locked) return undefined;
            return () => editFromReview(`${termsId}-${field}-${term.id}`);
          }}
          onJumpFact={(id) => editFromReview(`album-row-${id}-value`)}
        />
      )}
      {!(pending.current && definiteFailure) && (
        <CreateSubjectActions
          name={reviewReady ? undefined : terms[0]?.label}
          detail={
            reviewing
              ? m.album_create_review_native({}, o)
              : !pending.current
                ? m.rw_catalogue_review_hint({}, o)
                : undefined
          }
        >
          {reviewing && (
            <Button
              type="button"
              className="ui-control-lg"
              variant="outline"
              onClick={() => {
                if (lifetime.active() && !pending.current) {
                  reviewRevision.current++;
                  reviewReturnFocus.current = true;
                  if (admissionEpisode.current) setAdmissionNotice('stale');
                  setReview({ status: 'closed' });
                }
              }}
            >
              {m.character_create_back({}, o)}
            </Button>
          )}
          <Button
            className="ui-control-lg"
            type={reviewReady || pending.current ? 'button' : 'submit'}
            onClick={reviewReady || pending.current ? () => void submit() : undefined}
            size="lg"
            disabled={busy || !enabled || (!pending.current && !metadataReady) || eligibilityBlocksNewCreate}
          >
            {busy
              ? m.catalogue_create_saving({}, o)
              : admissionPending
                ? m.identity_intake_authority_reading({}, o)
                : pending.current
                  ? m.catalogue_create_retry({}, o)
                  : reviewReady
                    ? m.album_create({}, o)
                    : m.album_create_review({}, o)}
          </Button>
        </CreateSubjectActions>
      )}
    </form>
  );
}

function AlbumInitialField({
  row,
  corrections,
  release,
  metadataReady,
  locale,
  search,
  disabled,
  change,
  remove,
}: {
  row: Row;
  corrections: readonly AlbumCorrection[];
  release: Release;
  metadataReady: boolean;
  locale: string;
  search: ScopedTargetSearch;
  disabled: boolean;
  change: (update: StatementEdit, selected?: EntityPickerSubject[]) => boolean;
  remove: () => void;
}) {
  const o = { locale: locale as never };
  const picked = row.picked;
  const statement = row.statement;
  const value = statement.value;
  const chosen = value.type === 'value' && typeof value.content === 'string' ? picked?.[value.content] : undefined;
  const definition = release.properties[statement.property.id];
  const qualifiers = statement.qualifiers ?? [];
  const qualifierIsAdmitted = (current: StatementInput, currentRelease: Release, qualifier: string) => {
    const parent = currentRelease.properties[current.property.id];
    const parts = current.qualifiers ?? [];
    return (
      !!qualifier &&
      !!parent?.qualifiers.includes(qualifier) &&
      !!currentRelease.types[albumType]?.properties.includes(current.property.id) &&
      !!currentRelease.properties[qualifier] &&
      parts.length < 16 &&
      !parts.some((part) => part.property.id === qualifier)
    );
  };
  const role =
    statement.property.id === 'schema:contributor' &&
    definition?.relation?.slotKey === 'wdt:P3831' &&
    release.properties['wdt:P3831']?.datatype === 'wikibase-item'
      ? 'wdt:P3831'
      : undefined;
  const qualifierOptions =
    definition?.qualifiers.filter((id) => id !== role && qualifierIsAdmitted(statement, release, id)) ?? [];
  const [qualifierChoice, setQualifierChoice] = useState('');
  const qualifierAllowed = qualifierOptions.includes(qualifierChoice);
  const qualifierState = useRef({ row, release, metadataReady, disabled, choice: qualifierChoice, qualifierOptions });
  qualifierState.current = { row, release, metadataReady, disabled, choice: qualifierChoice, qualifierOptions };
  const lifetime = useEditorLifetime();
  const section = useRef<HTMLFieldSetElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const qualifierFocus = useRef<{ cancel: () => void } | undefined>(undefined);
  const [confirming, setConfirming] = useState(false);
  const current = useRef({ disabled, remove });
  current.current = { disabled, remove };
  const editable = () => lifetime.active() && !current.current.disabled;
  useLayoutEffect(() => {
    if (qualifierChoice && !qualifierAllowed) setQualifierChoice('');
  }, [qualifierChoice, qualifierAllowed]);
  useLayoutEffect(() => () => qualifierFocus.current?.cancel(), []);
  useLayoutEffect(() => {
    if (!editable()) return;
    if (confirming) cancel.current?.focus();
    else if (restoreFocus.current) {
      trigger.current?.focus();
      restoreFocus.current = false;
    }
  }, [confirming, disabled]);
  const cancelRemoval = () => {
    restoreFocus.current = true;
    setConfirming(false);
  };
  const removeRow = () => {
    if (!editable() || !section.current?.isConnected) return;
    const root = section.current;
    const controls = [
      ...(root
        .closest('form')
        ?.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex="0"], [contenteditable="true"]') ??
        []),
    ];
    const first = controls.findIndex((control) => root.contains(control));
    const last = controls.findLastIndex((control) => root.contains(control));
    const survivor = [...controls.slice(last + 1), ...controls.slice(0, first).reverse()].find(
      (control) =>
        !control.matches(':disabled, [aria-disabled="true"], [type="hidden"]') && !control.closest('[hidden], [inert]'),
    );
    current.current.remove();
    survivor?.focus();
  };
  const hasValue = (value: unknown): boolean => {
    if (typeof value === 'string') return !!value.trim();
    if (value === null || value === undefined) return false;
    if (typeof value === 'object') return Object.values(value).some(hasValue);
    return true;
  };
  const meaningful = (part: StatementInput | NonNullable<StatementInput['qualifiers']>[number]) =>
    part.value.type !== 'value' || hasValue(part.value.content);
  const populated =
    meaningful(statement) ||
    statement.qualifiers?.some(meaningful) ||
    statement.references.some((reference) => reference.parts.some(meaningful));
  const removal = confirming ? (
    <div
      role="group"
      aria-label={m.candidate_confirm_title({ action: m.recipe_remove_field({}, o) }, o)}
      className="space-y-2"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          cancelRemoval();
        }
      }}
    >
      <p>{m.candidate_confirm_title({ action: m.recipe_remove_field({}, o) }, o)}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          ref={cancel}
          className={actionClassName}
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={cancelRemoval}
        >
          {m.candidate_cancel({}, o)}
        </Button>
        <Button className={actionClassName} type="button" variant="destructive" disabled={disabled} onClick={removeRow}>
          {m.recipe_remove_field({}, o)}
        </Button>
      </div>
    </div>
  ) : (
    <Button
      ref={trigger}
      className={actionClassName}
      type="button"
      variant="ghost"
      disabled={disabled}
      onClick={() => {
        if (editable()) populated ? setConfirming(true) : removeRow();
      }}
    >
      {m.recipe_remove_field({}, o)}
    </Button>
  );
  // Retired metadata cannot describe private values as current. Keep the complete assertion
  // inspectable, including qualifiers and citations, until it can be reconciled deliberately.
  if (!metadataReady || !definition || !release.types[albumType]?.properties.includes(statement.property.id))
    return (
      <fieldset
        ref={section}
        id={`album-row-${row.id}`}
        tabIndex={-1}
        disabled={disabled}
        className="min-w-0 space-y-3"
      >
        <legend className="text-lg font-semibold">
          {albumFieldLabel(statement.property.id, locale) ?? statement.property.id}
        </legend>
        {statement.property.id === 'schema:datePublished' && statement.value.type === 'value' && (
          <ReadingDate value={statement.value.content} locale={locale} />
        )}
        {chosen && (
          <p>
            <bdi>{chosen.title}</bdi>
          </p>
        )}
        <p role="status">{metadataReady ? m.correction_stale({}, o) : m.correction_preserved({}, o)}</p>
        <NativeDisclosure label={m.catalogue_creation_technical_details({}, o)}>
          {!definition && <p>{m.guide_missing({}, o)}</p>}
          <pre className="whitespace-pre-wrap break-all text-sm" dir="ltr">
            {JSON.stringify(statement, null, 2)}
          </pre>
        </NativeDisclosure>
        {removal}
      </fieldset>
    );
  const qualifierId = (at: number) => row.qualifierIds?.[at] ?? at;
  const qualifierControlId = (at: number) => `album-row-${row.id}-qualifier-${qualifierId(at)}`;
  const named = (id: string) =>
    albumFieldLabel(id, locale) ??
    creditLabel(id, locale) ??
    pickText(release.properties[id]?.labels ?? {}, locale).text;
  const artist = statement.property.id === 'schema:contributor';
  const Details = artist ? 'details' : 'div';
  const primaryLabel = albumFieldLabel(statement.property.id, locale);
  const fieldId = 'album-row-' + row.id;
  const errors = corrections.flatMap(({ target, advice, label }, index) =>
    target && (target === fieldId || target === fieldId + '-value' || target.startsWith(fieldId + '-fact-'))
      ? [{ id: fieldId + '-notice-' + index, target, label, instruction: advice }]
      : [],
  );
  const heading = primaryLabel ?? <DefinitionMeaning values={definition.labels} locale={locale} />;
  const target = (value: unknown): EntityPickerSubject[] =>
    typeof value === 'string' && value
      ? [
          picked?.[value] ?? {
            id: value,
            title: m.subject_value_unlabelled({}, o),
            types: [],
            typeLabel: '',
            cover: null,
          },
        ]
      : [];
  // Admission happens before either private values or picker descriptors change. Each
  // callback compares only its own part, then patches the latest surviving statement.
  const edit = (update: StatementEdit, items?: EntityPickerSubject[]) => {
    return editable() && !!section.current?.isConnected && change(update, items);
  };
  const deferQualifierFocus = (button: HTMLButtonElement, qualifier: string) => {
    qualifierFocus.current?.cancel();
    const document = button.ownerDocument;
    const view = document.defaultView;
    if (!view) return;
    let active = true;
    let frame = 0;
    const cancel = () => {
      if (!active) return;
      active = false;
      view.cancelAnimationFrame(frame);
      document.removeEventListener('focusin', moved, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', tabbed, true);
      view.removeEventListener('blur', cancel);
      if (qualifierFocus.current?.cancel === cancel) qualifierFocus.current = undefined;
    };
    const moved = (event: FocusEvent) => {
      if (event.target !== button) cancel();
    };
    const tabbed = (event: KeyboardEvent) => {
      if (event.key === 'Tab') cancel();
    };
    qualifierFocus.current = { cancel };
    document.addEventListener('focusin', moved, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', tabbed, true);
    view.addEventListener('blur', cancel);
    frame = view.requestAnimationFrame(() => {
      const state = qualifierState.current;
      const latest = state.row.statement;
      const parent = state.release.properties[latest.property.id];
      const parts = latest.qualifiers ?? [];
      const group = [...(section.current?.querySelectorAll<HTMLElement>('[data-album-qualifier]') ?? [])].find(
        (element) => element.dataset.albumQualifier === qualifier,
      );
      const target = group && firstStatementControl(group);
      const admitted =
        active &&
        state.metadataReady &&
        editable() &&
        state.release.types[albumType]?.properties.includes(latest.property.id) &&
        !!parent?.qualifiers.includes(qualifier) &&
        !!state.release.properties[qualifier] &&
        parts.length <= 16 &&
        parts.filter((part) => part.property.id === qualifier).length === 1 &&
        section.current?.isConnected &&
        button.isConnected &&
        !button.disabled &&
        document.activeElement === button;
      if (!admitted || !target?.isConnected) {
        cancel();
        return;
      }
      cancel();
      target.focus();
    });
  };
  const addQualifier = (button: HTMLButtonElement, keyboard: boolean) => {
    const state = qualifierState.current;
    const qualifier = state.choice;
    if (
      !qualifier ||
      !state.qualifierOptions.includes(qualifier) ||
      !state.metadataReady ||
      !editable() ||
      !section.current?.isConnected
    )
      return;
    const added = edit((latest) => {
      const currentState = qualifierState.current;
      if (
        currentState.choice !== qualifier ||
        !currentState.metadataReady ||
        latest.qualifiers !== currentState.row.statement.qualifiers ||
        !qualifierIsAdmitted(latest, currentState.release, qualifier)
      )
        return undefined;
      return {
        ...latest,
        qualifiers: [
          ...(latest.qualifiers ?? []),
          { property: { id: qualifier }, value: { type: 'value', content: '' } },
        ],
      };
    });
    if (!added) return;
    setQualifierChoice('');
    if (keyboard && button.ownerDocument.activeElement === button) deferQualifierFocus(button, qualifier);
  };
  const editValue = (value: StatementInput['value'], items?: EntityPickerSubject[]) =>
    edit((latest) => (latest.value === statement.value ? { ...latest, value } : undefined), items);
  const targetSearch =
    (property: string): EntityPickerSearch =>
    async (text, signal) =>
      distinguishTargets(
        (await search(text, signal, release.properties[property]?.targets)).filter((item) =>
          albumTarget(release, property, item.types),
        ),
      );
  return (
    <fieldset ref={section} id={`album-row-${row.id}`} tabIndex={-1} disabled={disabled} className="min-w-0">
      <legend className="sr-only">{heading}</legend>
      <ContentItemFrame as="div" className={panelClassName}>
        <ContentItemHeading level={3} className="text-lg font-semibold">
          {heading}
        </ContentItemHeading>
        <div data-content-item-slot="preview" className="min-w-0 space-y-4">
          {!primaryLabel && (
            <p className="text-sm text-muted-foreground">
              <DefinitionMeaning values={definition?.descriptions} locale={locale} />
            </p>
          )}
          {errors.map((error) => (
            <FieldError role="note" id={error.id} key={error.id}>
              {error.instruction}
            </FieldError>
          ))}
          <div id={`album-row-${row.id}-value`} tabIndex={-1}>
            {definition?.datatype === 'wikibase-item' ? (
              <EntityPicker
                label={named(statement.property.id)}
                placeholder={m.classification_search({}, o)}
                search={targetSearch(statement.property.id)}
                src={coverSrc}
                disabled={disabled}
                value={statement.value.type === 'value' ? target(statement.value.content) : []}
                onValueChange={(items) => {
                  editValue({ type: 'value', content: items[0]?.id ?? '' }, items);
                }}
              />
            ) : (
              <ScalarControl
                compactDate={statement.property.id === 'schema:datePublished'}
                languageLabel={
                  statement.property.id === 'schema:inLanguage' ? m.catalogue_file_language({}, o) : undefined
                }
                feedback={{ id: fieldId, address: 'fact', errors }}
                part={statement}
                definition={definition}
                read={{ release, public: { related: {} } }}
                locale={locale}
                onChange={(value) => editValue(value)}
              />
            )}
          </div>
          {chosen && targetPeers(chosen).length > 0 && (
            <ResourceIdentifier value={chosen.id} peers={targetPeers(chosen)} locale={locale} />
          )}
          {definition?.datatype === 'url' && statement.value.type === 'value' && (
            <p
              dir="ltr"
              className="min-w-0 max-w-full whitespace-normal text-sm text-muted-foreground [overflow-wrap:anywhere]"
            >
              {String(statement.value.content)}
            </p>
          )}
          {role && qualifierIsAdmitted(statement, release, role) && (
            <Field id={`album-role-${row.id}`} className="gap-2">
              <FieldTitle>{named(role)}</FieldTitle>
              <EntityPicker
                label={named(role)}
                placeholder={m.classification_search({}, o)}
                search={targetSearch(role)}
                src={coverSrc}
                disabled={disabled}
                value={[]}
                onValueChange={(items) => {
                  const chosen = items[0];
                  if (!chosen) return;
                  edit((latest) => {
                    const state = qualifierState.current;
                    if (
                      !state.metadataReady ||
                      state.release.properties[latest.property.id]?.relation?.slotKey !== role ||
                      !qualifierIsAdmitted(latest, state.release, role)
                    )
                      return undefined;
                    return {
                      ...latest,
                      qualifiers: [
                        ...(latest.qualifiers ?? []),
                        { property: { id: role }, value: { type: 'value', content: chosen.id } },
                      ],
                    };
                  }, items);
                }}
              />
            </Field>
          )}
          {roleFirst(qualifiers).map((part) => {
            const at = qualifiers.indexOf(part);
            const metadata = release.properties[part.property.id];
            const identity = qualifierId(at);
            const editQualifier = (value: typeof part.value, items?: EntityPickerSubject[]) =>
              edit(
                (latest) =>
                  latest.qualifiers?.includes(part)
                    ? {
                        ...latest,
                        qualifiers: latest.qualifiers.map((item) => (item === part ? { ...item, value } : item)),
                      }
                    : undefined,
                items,
              );
            return (
              <div
                key={identity}
                data-album-qualifier={part.property.id}
                className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end"
              >
                <div id={qualifierControlId(at)} tabIndex={-1} className={qualifierClassName}>
                  {metadata?.datatype === 'wikibase-item' ? (
                    <Field className="gap-2">
                      <FieldTitle>{named(part.property.id)}</FieldTitle>
                      <EntityPicker
                        label={named(part.property.id)}
                        search={targetSearch(part.property.id)}
                        src={coverSrc}
                        disabled={disabled}
                        value={part.value.type === 'value' ? target(part.value.content) : []}
                        onValueChange={(items) => editQualifier({ type: 'value', content: items[0]?.id ?? '' }, items)}
                      />
                    </Field>
                  ) : (
                    <QualifierInput
                      definition={
                        metadata
                          ? {
                              id: part.property.id,
                              label: named(part.property.id),
                              datatype: metadata.datatype,
                              targets: metadata.targets ?? [],
                            }
                          : undefined
                      }
                      snak={{ ...part, property: { ...part.property, data_type: metadata?.datatype ?? 'string' } }}
                      index={identity}
                      label={named(part.property.id)}
                      search={targetSearch(part.property.id)}
                      target={target}
                      remember={() => {}}
                      disabled={disabled}
                      onChange={(value) => editQualifier(value)}
                    />
                  )}
                </div>
                <AlbumQualifierRemoval
                  locale={locale}
                  label={named(part.property.id)}
                  populated={meaningful(part)}
                  disabled={disabled}
                  onRemove={() =>
                    edit((latest) =>
                      latest.qualifiers?.includes(part)
                        ? {
                            ...latest,
                            qualifiers: latest.qualifiers.filter((item) => item !== part),
                          }
                        : undefined,
                    )
                  }
                  focusId={
                    qualifiers.length > 1
                      ? qualifierControlId(at + 1 < qualifiers.length ? at + 1 : at - 1)
                      : part.property.id === role
                        ? `album-role-${row.id}`
                        : `album-qualifier-${row.id}`
                  }
                />
              </div>
            );
          })}
          {!!definition?.qualifiers.length && (
            <Details className="space-y-2">
              {artist && (
                <>
                  <summary className="ui-control cursor-pointer text-sm">{m.relation_credit_details({}, o)}</summary>
                  <p className="text-sm text-muted-foreground">
                    <DefinitionMeaning values={definition.labels} locale={locale} /> ·{' '}
                    <DefinitionMeaning values={definition.descriptions} locale={locale} />
                  </p>
                </>
              )}
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end">
                <Field className="min-w-0 basis-full sm:basis-48 sm:flex-1">
                  <FieldLabel className={labelClassName} htmlFor={`album-qualifier-${row.id}`}>
                    {m.relation_qualifier({}, o)}
                  </FieldLabel>
                  <Select
                    value={
                      (qualifierAllowed ? qualifierChoice : '') === '' ? null : qualifierAllowed ? qualifierChoice : ''
                    }
                    disabled={disabled || qualifiers.length >= 16}
                    onValueChange={(nextSelectValue) => {
                      const selected = nextSelectValue ?? '';
                      const state = qualifierState.current;
                      if (!editable() || !state.metadataReady) return;
                      if (!selected) setQualifierChoice('');
                      else if (state.qualifierOptions.includes(selected)) setQualifierChoice(selected);
                    }}
                  >
                    <SelectTrigger className={selectClassName} id={`album-qualifier-${row.id}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value={null}>{m.relation_add_qualifier({}, o)}</SelectItem>
                        {qualifierOptions.map((id) => (
                          <SelectItem key={id} value={id}>
                            {named(id)}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <Button
                  className={actionClassName}
                  type="button"
                  variant="outline"
                  disabled={disabled || !qualifierAllowed}
                  onClick={(event) =>
                    addQualifier(
                      event.currentTarget,
                      event.detail === 0 && event.currentTarget.ownerDocument.activeElement === event.currentTarget,
                    )
                  }
                >
                  {m.relation_add_qualifier({}, o)}
                </Button>
              </div>
            </Details>
          )}
          <Field className="min-w-0">
            <FieldLabel className={labelClassName} htmlFor={`album-citation-${row.id}`}>
              {m.relation_citation({}, o)}
            </FieldLabel>
            <Input
              className={inputClassName}
              id={`album-citation-${row.id}`}
              type="url"
              value={
                statement.references[0]?.parts[0]?.value.type === 'value'
                  ? String(statement.references[0].parts[0].value.content)
                  : ''
              }
              onChange={(event) =>
                edit((latest) =>
                  latest.references === statement.references
                    ? {
                        ...latest,
                        references: event.target.value
                          ? [
                              {
                                parts: [
                                  {
                                    property: { id: 'schema:url' },
                                    value: { type: 'value', content: event.target.value },
                                  },
                                ],
                              },
                            ]
                          : [],
                      }
                    : undefined,
                )
              }
            />
            <p
              dir="ltr"
              className="min-w-0 max-w-full whitespace-normal text-sm text-muted-foreground [overflow-wrap:anywhere]"
            >
              {statement.references[0]?.parts[0]?.value.type === 'value'
                ? String(statement.references[0].parts[0].value.content)
                : ''}
            </p>
          </Field>
          {removal}
        </div>
      </ContentItemFrame>
    </fieldset>
  );
}

/** Each mounted qualifier owns its pending choice; sibling edits cannot redirect it. */
function AlbumQualifierRemoval({
  locale,
  label,
  populated,
  disabled,
  onRemove,
  focusId,
}: {
  locale: string;
  label: string;
  populated: boolean;
  disabled: boolean;
  onRemove: () => void;
  focusId: string;
}) {
  const lifetime = useEditorLifetime();
  const o = { locale: locale as never };
  const action = `${m.relation_remove({}, o)}: ${label}`;
  const [confirming, setConfirming] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const current = useRef({ disabled, onRemove, focusId });
  current.current = { disabled, onRemove, focusId };
  const editable = () => lifetime.active() && !current.current.disabled;
  useLayoutEffect(() => {
    if (!editable()) return;
    if (confirming) cancel.current?.focus();
    else if (restoreFocus.current) {
      trigger.current?.focus();
      restoreFocus.current = false;
    }
  }, [confirming, disabled]);
  const cancelRemoval = () => {
    restoreFocus.current = true;
    setConfirming(false);
  };
  const confirmRemoval = () => {
    if (!editable() || !trigger.current?.isConnected) return;
    const destination = current.current.focusId;
    flushSync(() => current.current.onRemove());
    const target = document.getElementById(destination);
    (
      target?.querySelector<HTMLElement>('input:not(:disabled),select:not(:disabled),button:not(:disabled)') ?? target
    )?.focus();
  };
  return (
    <div className="space-y-2">
      <Button
        ref={trigger}
        className={actionClassName}
        type="button"
        variant="outline"
        aria-label={action}
        disabled={disabled}
        hidden={confirming}
        onClick={() => {
          if (editable()) populated ? setConfirming(true) : confirmRemoval();
        }}
      >
        {m.relation_remove({}, o)}
      </Button>
      {confirming && (
        <div
          role="group"
          aria-label={m.candidate_confirm_title({ action }, o)}
          className="space-y-2"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              cancelRemoval();
            }
          }}
        >
          <p>{m.candidate_confirm_title({ action }, o)}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              ref={cancel}
              className={actionClassName}
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={cancelRemoval}
            >
              {m.candidate_cancel({}, o)}
            </Button>
            <Button
              className={actionClassName}
              type="button"
              variant="destructive"
              aria-label={action}
              disabled={disabled}
              onClick={confirmRemoval}
            >
              {m.relation_remove({}, o)}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
