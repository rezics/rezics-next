import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import {
  ProfileTask,
  SpecialistSignIn,
  UnfilledFields,
  specialistHeading,
  specialistLink,
  specialistPage,
  specialistRow,
  specialistTitle,
} from './specialist-profile';
import { StatementReferenceGroups } from './statement-reference-groups';
import { candidateContext } from '../pages/visit-host-port';
import { gameClassificationReturnHref, gameVisitSearch, type GameCurrentVisit } from './game-current-visit';
import type { GameClassificationLocator } from './game-current-visit-descriptor';
import { gameClassificationReturnStorageKey } from './game-current-visit-descriptor';
import { GameVisitNotice } from './game-current-visit-view';
import { GameClassificationAssertion } from './game-classification-view';
import { CatalogueCurrentReading, catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { pickText } from '@rezics/composition';
import type { EntityPickerSearch } from '@rezics/ui/entity-picker';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { CorrectionIdentityDetails } from './correction-identity-details';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import type { CandidateTransport } from '../../subject/candidate-review';
import { relationFields, type RelationTransport } from '../../subject/relation-candidates';
import { ViewHeading } from '../pages/view-heading';
import { SpoilerGate } from '../pages/values';
import { spoilerLevel } from '../pages/shared';
import { CandidateValue } from '../pages/data';
import { CreateSubjectForm } from './create-subject-form';
import type { CreatedReader, CreateResult } from './create-subject';
import type { CreateAuthority } from './identity-intake';
import { GameCreateReview } from './game-create-review';
import { gameAdmitCreatedReader } from './game-create-review-model';
import { SubjectTermsEntry } from './subject-terms-entry';
import { PublicationEditorEntry } from './publication-editor-entry';
import { AuthoredFieldEntry } from './authored-field-entry';
import { SubjectFacts } from './subject-facts-view';
import type { FactsTransport } from './subject-facts';
import { RelationEditor } from './relation-editor';
import { DefinitionGuideLink } from './definition-guide-view';
import { EditorFailure } from './statement-editor-view';
import { statementInput, type StatementInput } from './statement-editor';
import { gameCreationAddress } from './game-creation-address';
import { GameClassifications, GameInitialFacts, gameGroupLabel } from './game-profile-fields';
import {
  gameDefinitions,
  gameDraft,
  gameGroups,
  gameUuid,
  type GameCommand,
  type GameItem,
  type GameRead,
} from './game-profile';
import { AuthoringDepartureBoundary } from '../../threads/authoring-departure';
import { GameDraftDeparture } from './game-classification-departure';

const gameActionClass =
  'min-h-7 max-w-full whitespace-normal break-words [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(max-width:639px)_and_(pointer:coarse)]:h-auto';
const gameReturnClass =
  'inline-flex min-w-0 max-w-full items-center whitespace-normal break-words [overflow-wrap:anywhere] underline';
const gameSummaryActionsClass =
  'flex min-w-0 max-w-full flex-wrap items-start gap-2 [overflow-wrap:anywhere] [&>a]:h-auto [&>a]:min-h-7 [&>a]:max-w-full [&>a]:whitespace-normal [&>a]:[overflow-wrap:anywhere]';

export type GameProfileTransport = {
  load: () => Promise<GameRead>;
  create: (command: GameCommand) => Promise<CreateResult>;
  eligibility?: () => Promise<CreateAuthority>;
  read: (id: string) => Promise<CreatedReader>;
  facts: FactsTransport;
  classifications: FactsTransport;
  relations: RelationTransport;
  review: (property: string, session?: string) => CandidateTransport;
  classificationReview: (property: string, session?: string) => CandidateTransport;
};
const GameProfileEditor = catalogueEditor(GameProfileLive);
export function GameProfile(props: Parameters<typeof GameProfileLive>[0]) {
  return <GameProfileEditor {...props} address={JSON.stringify([props.address, props.visit, props.reader])} />;
}
type ReadyGame = Extract<GameRead, { ok: true }> & {
  public: NonNullable<Extract<GameRead, { ok: true }>['public']>;
};

function GameProfileLive({
  id,
  locale,
  session,
  transport,
  search,
  onNavigate,
  visit,
  address,
  reader,
}: {
  id?: string;
  visit?: GameCurrentVisit | undefined;
  address?: string | undefined;
  reader?: string | null | undefined;
  locale: string;
  session: 'unknown' | 'signed-in' | 'signed-out' | 'unavailable';
  transport: GameProfileTransport;
  search: EntityPickerSearch;
  onNavigate: (href: string) => void;
}) {
  const lifetime = useEditorLifetime();
  const [closedSelection, setClosedSelection] = useState('');
  const selectionKey = visit?.selection
    ? JSON.stringify([
        visit.source,
        visit.context,
        visit.realm,
        visit.type,
        visit.release,
        visit.reader,
        visit.selection,
      ])
    : '';
  const inspectionVisit =
    visit && selectionKey && closedSelection === selectionKey
      ? {
          context: visit.context,
          ...(visit.realm !== undefined ? { realm: visit.realm } : {}),
          ...(visit.source !== undefined ? { source: visit.source } : {}),
          ...(visit.type !== undefined ? { type: visit.type } : {}),
          ...(visit.release !== undefined ? { release: visit.release } : {}),
          ...(visit.reader !== undefined ? { reader: visit.reader } : {}),
        }
      : visit;
  const query = useQuery({
    queryKey: ['game-profile', id ?? 'new', locale, address, visit ? gameVisitSearch(visit) : '', lifetime.generation],
    queryFn: transport.load,
    retry: false,
  });
  useLoadingFeedback(!!id && query.isFetching && !query.isPending);
  const [readingRevision, setReadingRevision] = useState(0);
  const readingRevisionRef = useRef(0);
  const [drafts, setDrafts] = useState<Record<string, { key: string; statement: StatementInput }[]>>({});
  const [createdId, setCreatedId] = useState<string>();
  const [observed, setObserved] = useState(query.data);
  const [lastReading, setLastReading] = useState<Extract<GameRead, { ok: true }> | undefined>(
    query.data?.ok && (!id || query.data.public) ? query.data : undefined,
  );
  // Retain one admitted reading within this editor lifetime, only across transient failures.
  // Retiring responses clear it synchronously, so a later outage cannot revive concealed content.
  if (observed !== query.data) {
    setObserved(query.data);
    setLastReading(
      query.data?.ok && (!id || query.data.public)
        ? query.data
        : query.data && !query.data.ok && query.data.reason === 'unavailable'
          ? lastReading
          : undefined,
    );
  }
  const refreshFailed = query.isError || (!!query.data && !query.data.ok && query.data.reason === 'unavailable');
  const read = refreshFailed ? lastReading : query.data;
  const creationUnavailable = useRef(false);
  creationUnavailable.current = !id && (!read || !read.ok);
  const creationResult = useRef<HTMLDivElement>(null);
  const creationFailure = useRef<HTMLDivElement>(null);
  const existingResult = useRef<HTMLElement>(null);
  const existingFailure = useRef<HTMLDivElement>(null);
  const [, setFocusSettlement] = useState(0);
  // Reuse the editor's retirement boundary; session observations also retire local retry intent.
  const recovery = useMemo(() => ({ pending: false, dispose: () => {} }), [lifetime.generation, id, locale, session]);
  const currentRecovery = useRef(recovery);
  currentRecovery.current = recovery;
  const [creationAttempt, setCreationAttempt] = useState<{ owner: typeof recovery; pending: boolean }>();
  const creationPending = creationAttempt?.owner === recovery && creationAttempt.pending;
  const focusIntent = useRef<{ owner: typeof recovery; opener: HTMLButtonElement; complete: boolean } | undefined>(
    undefined,
  );
  useLayoutEffect(() => () => recovery.dispose(), [recovery]);
  useLayoutEffect(() => {
    const intent = focusIntent.current;
    if (!intent?.complete || creationPending || query.isFetching) return;
    const document = intent.opener.ownerDocument;
    const current = intent.owner === recovery && lifetime.active();
    recovery.dispose();
    if (!current || (document.activeElement !== intent.opener && document.activeElement !== document.body)) return;
    let openerVisible = intent.opener.isConnected && !intent.opener.disabled;
    for (let node: HTMLElement | null = intent.opener; openerVisible && node; node = node.parentElement) {
      const style = document.defaultView?.getComputedStyle(node);
      if (
        node.hidden ||
        node.hasAttribute('inert') ||
        node.getAttribute('aria-hidden') === 'true' ||
        style?.display === 'none' ||
        style?.visibility === 'hidden' ||
        style?.visibility === 'collapse'
      )
        openerVisible = false;
    }
    // A surviving failure-shell opener retains its ordinary focus.
    if (openerVisible) {
      if (document.activeElement !== intent.opener) intent.opener.focus();
      return;
    }
    const target = id
      ? ((existingResult.current?.querySelector('h1') as HTMLElement | null) ?? existingFailure.current)
      : (creationResult.current?.querySelector('h1') ?? creationFailure.current);
    if (target) {
      target.tabIndex = -1;
      target.focus();
    }
  });
  const captureRecoveryFocusIntent = (event: MouseEvent<HTMLButtonElement>) => {
    recovery.dispose();
    const opener = event.currentTarget;
    const document = opener.ownerDocument;
    if (event.detail !== 0 || document.activeElement !== opener) return;
    const intent = { owner: recovery, opener, complete: false };
    focusIntent.current = intent;
    const cancel = () => recovery.dispose();
    const moved = (event: FocusEvent) => {
      if (event.target !== opener && event.target !== document.body) cancel();
    };
    const tabbed = (event: KeyboardEvent) => {
      if (event.key === 'Tab') cancel();
    };
    document.addEventListener('focusin', moved, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', tabbed, true);
    document.defaultView?.addEventListener('blur', cancel);
    recovery.dispose = () => {
      if (focusIntent.current === intent) focusIntent.current = undefined;
      document.removeEventListener('focusin', moved, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', tabbed, true);
      document.defaultView?.removeEventListener('blur', cancel);
    };
  };
  const refreshExisting = (expectedRevision: number, event: MouseEvent<HTMLButtonElement>): Promise<void> => {
    if (!lifetime.active() || readingRevisionRef.current !== expectedRevision) return Promise.resolve();
    captureRecoveryFocusIntent(event);
    const nextRevision = expectedRevision + 1;
    readingRevisionRef.current = nextRevision;
    setReadingRevision(nextRevision);
    return query.refetch({ cancelRefetch: false }).then(() => {
      if (!lifetime.active() || currentRecovery.current !== recovery) return;
      if (focusIntent.current?.owner === recovery) {
        focusIntent.current.complete = true;
        setFocusSettlement((current) => current + 1);
      }
    });
  };
  const retryCreation = (event: MouseEvent<HTMLButtonElement>) => {
    if (
      !lifetime.active() ||
      currentRecovery.current !== recovery ||
      !creationUnavailable.current ||
      recovery.pending ||
      query.isFetching
    )
      return;
    captureRecoveryFocusIntent(event);
    recovery.pending = true;
    setCreationAttempt({ owner: recovery, pending: true });
    // Match existing explicit readers: coalesce, never cancel and replace an in-flight read.
    void query.refetch({ cancelRefetch: false }).then(() => {
      if (!lifetime.active() || currentRecovery.current !== recovery) return;
      recovery.pending = false;
      if (focusIntent.current?.owner === recovery) focusIntent.current.complete = true;
      setCreationAttempt({ owner: recovery, pending: false });
    });
  };
  const o = { locale: locale as never };
  const admitted =
    !query.isError &&
    !query.isFetching &&
    query.data?.ok &&
    query.data.public &&
    query.data.public.subject.id === id &&
    query.data.public.subject.context === (visit?.context ?? candidateContext) &&
    (!visit?.type || query.data.public.subject.type === visit.type)
      ? { ...query.data, public: query.data.public }
      : undefined;
  const privateReading = useRef<ReadyGame>(undefined);
  const supported = (visit?.context ?? candidateContext) === candidateContext;
  if (admitted && supported) privateReading.current = admitted;
  if (id && admitted && !supported) {
    const title = pickText(admitted.public.subject.labels, locale).text;
    return (
      <GameVisitNotice
        locale={locale}
        visit={visit}
        globalHref={`${subjectHref({ id, label: title }, locale).href}/game`}
      />
    );
  }
  // Existing-subject recovery retains private holders, never display authority.
  if (id)
    return (
      <CatalogueCurrentReading visible={!!admitted} ready={!!admitted} revision={`${id}:${readingRevision}`}>
        {!admitted && (
          <article className={specialistPage}>
            <ViewHeading label={m.game_profile_title({}, o)} headingClassName="font-sans" />
            {query.isPending ? (
              <p role="status">{m.catalogue_create_loading({}, o)}</p>
            ) : (
              <>
                {refreshFailed && <p role="status">{m.game_profile_refresh_failed({}, o)}</p>}
                <div ref={existingFailure} tabIndex={-1}>
                  <EditorFailure
                    reason={
                      query.isError
                        ? 'unavailable'
                        : query.data?.ok
                          ? query.data.public
                            ? 'stale'
                            : 'denied'
                          : (query.data?.reason ?? 'unavailable')
                    }
                    locale={locale}
                  />
                </div>
                <Button
                  className={gameActionClass}
                  disabled={query.isFetching}
                  onClick={(event) => void refreshExisting(readingRevision, event)}
                >
                  {m.game_profile_refresh({}, o)}
                </Button>
                {visit?.source && (
                  <a className={gameReturnClass} href={visit.source}>
                    {m.game_visit_return({}, o)}
                  </a>
                )}
              </>
            )}
          </article>
        )}
        {privateReading.current && (
          <AuthoringDepartureBoundary>
            <GameCorrection
              key={JSON.stringify([
                privateReading.current.public.subject.id,
                privateReading.current.public.subject.context,
                privateReading.current.digest,
                privateReading.current.public.subject.type,
                locale,
                session,
                reader,
              ])}
              read={privateReading.current}
              visit={inspectionVisit}
              onCloseInspection={() => setClosedSelection(selectionKey)}
              reader={reader ?? null}
              visible={!!admitted}
              locale={locale}
              session={session}
              transport={transport}
              search={search}
              refresh={(event) => refreshExisting(readingRevision, event)}
              reread={() => query.refetch().then(() => undefined)}
              focusResult={existingResult}
              refreshing={query.isFetching}
            />
          </AuthoringDepartureBoundary>
        )}
      </CatalogueCurrentReading>
    );
  if (!read || !read.ok || creationPending)
    return (
      <article className="mx-auto min-w-0 w-full max-w-4xl space-y-5 [overflow-wrap:anywhere]">
        <ViewHeading label={m.game_profile_title({}, o)} headingClassName="font-sans" />
        {query.isPending || query.isFetching || creationPending ? (
          <p role="status">{m.catalogue_create_loading({}, o)}</p>
        ) : (
          <>
            <div ref={creationFailure} tabIndex={-1}>
              <EditorFailure reason={read && !read.ok ? read.reason : 'unavailable'} locale={locale} />
            </div>
          </>
        )}
        {!query.isPending && (
          <Button className={gameActionClass} disabled={query.isFetching || creationPending} onClick={retryCreation}>
            {m.correction_reload({}, o)}
          </Button>
        )}
      </article>
    );
  const release = read.release;
  function jump(id: string) {
    const target = document.getElementById(id);
    if (!target) return;
    for (let parent = target.parentElement; parent; parent = parent.parentElement)
      if (parent.tagName === 'DETAILS') (parent as HTMLDetailsElement).open = true;
    const focus = target.matches('input, select, textarea, button')
      ? target
      : target.querySelector<HTMLElement>(
          'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])',
        );
    if (focus) focus.focus();
    else {
      target.setAttribute('tabindex', '-1');
      target.focus();
    }
  }
  function admitReader(id: string, reader: CreatedReader): CreatedReader {
    return gameAdmitCreatedReader(reader, id, release);
  }
  if (!id)
    return (
      <div ref={creationResult} className="space-y-6">
        <p className="mx-auto max-w-3xl text-sm text-muted-foreground">{m.game_profile_grain({}, o)}</p>
        {createdId && (
          <p role="status" className="mx-auto max-w-3xl">
            {m.game_profile_created_id({}, o)} <code className="break-all">{createdId}</code>
          </p>
        )}
        <CreateSubjectForm
          locale={locale}
          session={session}
          onCreated={(result) => setCreatedId(result.id)}
          onNavigate={onNavigate}
          profile={{
            title: m.game_profile_title({}, o),
            scope: 'game',
            href: `/${locale}/catalogue/game`,
            control: (pointer, type) => gameCreationAddress(pointer, drafts[type] ?? [], read.release, locale),
            labelLanguage: (type) => pickText(read.release.types[type]?.labels ?? {}, locale).lang ?? undefined,
            descriptionLanguage: (type) =>
              pickText(read.release.types[type]?.descriptions ?? {}, locale).lang ?? undefined,
            prepare: (initial) =>
              gameDraft(
                read.release,
                initial,
                (drafts[initial.type] ?? []).map((row) => row.statement),
              ),
            review: ({ item, stale, editTerm }) => (
              <GameCreateReview
                item={item as GameItem}
                rows={drafts[item.type] ?? []}
                read={read}
                locale={locale}
                stale={stale}
                editTerm={editTerm}
                onJump={jump}
              />
            ),
            fields: (type, disabled, editAllowed, invalidate) => (
              <GameInitialFacts
                key={type}
                type={type}
                release={read.release}
                locale={locale}
                search={search}
                statements={drafts[type] ?? []}
                disabled={disabled}
                editAllowed={editAllowed}
                enableReuse
                change={(rows) => {
                  setDrafts((previous) => ({ ...previous, [type]: rows }));
                  invalidate?.();
                }}
              />
            ),
          }}
          transport={{
            ...(transport.eligibility ? { eligibility: transport.eligibility } : {}),
            definitions: async (refresh) => {
              const refreshed = refresh ? await query.refetch() : undefined;
              const current = refreshed ? (refreshed.isError ? undefined : refreshed.data) : read;
              if (!lifetime.active()) return { ok: false as const, reason: 'denied' as const };
              return current?.ok ? { ok: true, types: gameDefinitions(current.release, locale) } : { ok: false };
            },
            submit: async (command) => {
              // The common form seals the augmented native ItemInput and its key before the first request.
              const item = command.item as GameCommand['item'];
              const result = await transport.create({ item, key: command.key });
              if (!result.ok) return result;
              return { ...result, reader: admitReader(result.id, result.reader) };
            },
            read: async (id) => admitReader(id, await transport.read(id)),
          }}
        />
      </div>
    );
  return null;
}
function GameCorrection({
  read,
  visit,
  onCloseInspection,
  reader,
  locale,
  session,
  transport,
  search,
  refresh,
  reread,
  focusResult,
  refreshing,
  visible,
}: {
  refresh: (event: MouseEvent<HTMLButtonElement>) => Promise<void>;
  reread: () => Promise<void>;
  focusResult: { current: HTMLElement | null };
  refreshing: boolean;
  visible: boolean;
  read: ReadyGame;
  visit?: GameCurrentVisit | undefined;
  onCloseInspection: () => void;
  reader: string | null;
  locale: string;
  session: string;
  transport: GameProfileTransport;
  search: EntityPickerSearch;
}) {
  const lifetime = useEditorLifetime();
  const client = useQueryClient();
  const o = { locale: locale as never };
  const subject = read.public.subject;
  const title = pickText(subject.labels, locale);
  const type = pickText(read.release.types[subject.type]!.labels, locale);
  const canonical = subjectHref({ id: subject.id, label: title.text }, locale).href;
  const href = visit?.source ?? canonical;
  const opener = useRef<HTMLButtonElement | null>(null);
  const inspectionHeading = useRef<HTMLHeadingElement>(null);
  const opening = useRef<'pointer' | 'keyboard' | undefined>(undefined);
  const incoming = resolveGameSelection(read, visit, reader, locale);
  const incomingSelection = incoming?.kind === 'current' ? incoming.selection : undefined;
  const projection = useRef({ public: read.public, revision: 0 });
  if (projection.current.public !== read.public)
    projection.current = { public: read.public, revision: projection.current.revision + 1 };
  const [inspection, setInspection] = useState<{
    owner: ReadyGame['public'];
    selection: GameClassificationLocator | null;
    closed: boolean;
  }>(() => ({ owner: read.public, selection: incomingSelection ?? null, closed: false }));
  if (inspection.owner !== read.public)
    setInspection({
      owner: read.public,
      selection: inspection.closed ? null : (incomingSelection ?? null),
      closed: inspection.closed,
    });
  const selected = inspection.owner === read.public ? inspection.selection : (incomingSelection ?? null);
  const selectedStatement = selected
    ? subject.statements[selected.property]?.find((statement) => statement.id === selected.statement)
    : undefined;
  const correctionReturn = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!visit?.source) return;
    const link = event.currentTarget;
    const sameTab = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (!sameTab) return;
    const focus = event.detail === 0 && link.ownerDocument.activeElement === link ? 'keyboard' : 'none';
    if (!selected) {
      link.ownerDocument.defaultView?.sessionStorage.removeItem(gameClassificationReturnStorageKey);
      return;
    }
    const target = gameClassificationReturnHref({
      visit,
      holder: subject.id,
      type: subject.type,
      locale,
      release: read.digest,
      reader,
      selection: selected,
      focus,
    });
    if (!target) {
      link.ownerDocument.defaultView?.sessionStorage.removeItem(gameClassificationReturnStorageKey);
      return;
    }
    link.ownerDocument.defaultView?.sessionStorage.setItem(gameClassificationReturnStorageKey, target);
    link.href = target;
  };
  const selectedReturnHref =
    selected && visit?.source
      ? (gameClassificationReturnHref({
          visit,
          holder: subject.id,
          type: subject.type,
          locale,
          release: read.digest,
          reader,
          selection: selected,
          focus: 'none',
        }) ?? href)
      : href;
  const groups = gameGroups(read.release, subject.type);
  const unfilled = Object.values(groups)
    .flat()
    .flatMap((id) =>
      subject.statements[id]?.length ? [] : [{ id, ...pickText(read.release.properties[id]!.labels, locale) }],
    );
  useLayoutEffect(() => {
    const button = opener.current;
    const mode = opening.current;
    opening.current = undefined;
    if (
      !mode ||
      !visible ||
      !selectedStatement ||
      !button?.isConnected ||
      button.dataset.gameInspectAssertion !== selectedStatement.id
    )
      return;
    if (mode === 'pointer') inspectionHeading.current?.scrollIntoView?.({ block: 'nearest' });
    else if (button.ownerDocument.activeElement === button) inspectionHeading.current?.focus();
  }, [selectedStatement, visible]);
  const fields = useMemo(
    () => relationFields(read.release, subject.type, locale),
    [read.release, subject.type, locale],
  );
  const relationRead = useMemo(
    () => ({
      ok: true as const,
      public: read.public,
      fields,
      page: null,
      names: Object.fromEntries(Object.entries(read.release.properties).map(([id, field]) => [id, field.labels])),
    }),
    [read.public, read.release, fields],
  );
  return (
    <article ref={focusResult} className={specialistPage}>
      {visible && (
        <header className="min-w-0 space-y-3">
          <ViewHeading label={m.game_profile_title({}, o)} headingClassName={specialistHeading} />
          <h2 className={specialistTitle}>
            <a className={specialistLink} lang={title.lang ?? undefined} href={href}>
              {title.text || m.subject_value_unlabelled({}, o)}
            </a>
          </h2>
          <p className="text-sm font-medium [overflow-wrap:anywhere]" lang={type.lang ?? undefined}>
            {type.text || m.guide_missing({}, o)}
          </p>
          <p className="text-sm">{m.specialist_identity_scope({}, o)}</p>
          <p className="max-w-prose text-sm text-muted-foreground">{m.game_profile_grain({}, o)}</p>
          {visit?.source && (
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <a className={gameReturnClass} href={selectedReturnHref} onClick={correctionReturn}>
                {m.game_visit_return({}, o)}
              </a>
              <p className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">
                {m.game_visit_context({ context: visit.context }, o)}
                {visit.realm ? ` · ${m.game_visit_realm({ realm: visit.realm }, o)}` : ''}
              </p>
            </div>
          )}
          <nav className={gameSummaryActionsClass} aria-label={m.facts_other_editors({}, o)}>
            <a className={`${buttonVariants({ variant: 'outline' })} ${gameActionClass}`} href={canonical}>
              {m.candidate_view_public({}, o)}
            </a>
            {session === 'signed-in' && (
              <>
                <SubjectTermsEntry id={subject.id} label={title.text} locale={locale} />
                {read.release.types[subject.type]!.properties.some(
                  (id) => read.release.properties[id]?.datatype === 'document',
                ) && <AuthoredFieldEntry id={subject.id} title={title.text} locale={locale} />}
                {subject.type !== 'wd:Q20631656' && <PublicationEditorEntry work={subject.id} locale={locale} />}
              </>
            )}
            <DefinitionGuideLink locale={locale} address={{ type: subject.type, returnTo: `${canonical}/game` }} />
            <Button
              className={gameActionClass}
              type="button"
              variant="outline"
              disabled={refreshing}
              aria-busy={refreshing}
              onClick={(event) => lifetime.active() && void refresh(event)}
            >
              {m.game_profile_refresh({}, o)}
            </Button>
          </nav>
          <p role={refreshing ? 'status' : undefined} className="sr-only">
            {refreshing ? m.game_profile_refreshing({}, o) : m.game_profile_current({}, o)}
          </p>
        </header>
      )}
      {visible && selected && selectedStatement ? (
        <section
          key={`${projection.current.revision}:${read.public.subject.id}:${read.public.subject.context}:${read.digest}:${selected.property}:${selected.statement}`}
          className="min-w-0 space-y-3 border-s-2 border-primary ps-4"
          aria-labelledby="game-current-assertion-heading"
          data-game-inspected-assertion={selected.statement}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2
              ref={inspectionHeading}
              tabIndex={-1}
              id="game-current-assertion-heading"
              className="font-sans text-xl font-semibold"
            >
              {m.game_visit_inspection_title({}, o)}
            </h2>
            <Button
              className={gameActionClass}
              type="button"
              variant="outline"
              onClick={(event) => {
                const trigger = opener.current;
                if (
                  event.detail === 0 &&
                  trigger?.isConnected &&
                  trigger.dataset.gameInspectAssertion === selected.statement
                )
                  trigger.focus();
                opener.current = null;
                setInspection({ owner: read.public, selection: null, closed: true });
                onCloseInspection();
              }}
            >
              {m.game_visit_close_inspection({}, o)}
            </Button>
          </div>
          {spoilerLevel(selectedStatement) > 0 ? (
            <SpoilerGate unmountOnHide label={m.thread_reveal_spoiler({}, o)} hideLabel={m.subject_spoiler_hide({}, o)}>
              <GameClassificationAssertion
                statement={statementInput(selectedStatement)}
                rank={selectedStatement.rank}
                read={{ ...read, source: null }}
                locale={locale}
                missing={m.facts_no_value({}, o)}
              />
            </SpoilerGate>
          ) : (
            <GameClassificationAssertion
              statement={statementInput(selectedStatement)}
              rank={selectedStatement.rank}
              read={{ ...read, source: null }}
              locale={locale}
              missing={m.facts_no_value({}, o)}
            />
          )}
        </section>
      ) : null}
      {visible && !selected && visit?.selection && incoming && incoming.kind !== 'current' ? (
        <p role="status">
          {incoming.kind === 'unsupported'
            ? m.game_visit_selection_unsupported({}, o)
            : incoming.kind === 'unknown'
              ? m.game_visit_selection_unknown({}, o)
              : incoming.kind === 'removed'
                ? m.game_visit_selection_removed({}, o)
                : incoming.kind === 'no-value'
                  ? m.game_visit_selection_no_value({}, o)
                  : m.game_visit_selection_changed({}, o)}
        </p>
      ) : null}
      {session !== 'signed-in' ? (
        visible &&
        (session === 'unavailable' ? (
          <div role="alert" className="space-y-3">
            <p>{m.catalogue_create_unavailable({}, o)}</p>
            <Button
              className={gameActionClass}
              onClick={() => void client.invalidateQueries({ queryKey: ['session'] })}
            >
              {m.catalogue_create_retry({}, o)}
            </Button>
          </div>
        ) : (
          <div role="status" className="flex min-w-0 flex-wrap items-center gap-3 text-sm">
            {session === 'signed-out' ? m.relation_sign_in({}, o) : m.catalogue_create_loading({}, o)}
            {session === 'signed-out' && <SpecialistSignIn locale={locale} />}
          </div>
        ))
      ) : (
        <div className="min-w-0 border-b border-border" hidden={!visible}>
          <ProfileTask visible={visible} label={m.game_profile_facts({}, o)}>
            <SubjectFacts
              embedded
              initial={{ ...read, source: null }}
              locale={locale}
              transport={transport.facts}
              review={transport.review}
            />
          </ProfileTask>
          {!!groups.classification.length && (
            <ProfileTask visible={visible} label={m.game_profile_classification({}, o)}>
              <GameClassifications
                read={read}
                locale={locale}
                search={search}
                transport={transport.classifications}
                review={transport.classificationReview}
                reread={reread}
              />
            </ProfileTask>
          )}
          {!!fields.length && (
            <ProfileTask visible={visible} label={m.game_profile_relations({}, o)}>
              <RelationEditor
                embedded
                id={subject.id}
                locale={locale}
                initial={relationRead}
                search={search}
                transport={transport.relations}
                navigation={(state) => <GameDraftDeparture {...state} />}
              />
            </ProfileTask>
          )}
        </div>
      )}
      {visible && (
        <div className="min-w-0 space-y-4">
          <h2 className="text-xl font-semibold">{m.candidate_current({}, o)}</h2>
          {Object.entries(groups)
            .map(([group, ids]) => ({ group, ids: ids.filter((id) => subject.statements[id]?.length) }))
            .filter(({ ids }) => ids.length)
            .map(({ group, ids }) => (
              <section key={group} className="min-w-0">
                <h3 className="border-b border-border pb-2 text-sm font-semibold text-muted-foreground">
                  {gameGroupLabel(group, locale)}
                </h3>
                <dl className="min-w-0 divide-y divide-border">
                  {ids.map((property) => {
                    const label = pickText(read.release.properties[property]!.labels, locale);
                    return (
                      <div key={property} className={specialistRow}>
                        <dt className="text-sm font-medium" lang={label.lang ?? undefined}>
                          {label.text}
                        </dt>
                        <dd className="min-w-0 space-y-3 break-words">
                          <ol className="space-y-3">
                            {(subject.statements[property] ?? []).map((statement) =>
                              group === 'classification' ? (
                                <li key={statement.id} className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
                                  {spoilerLevel(statement) === 0 && (
                                    <CandidateValue snak={statement} related={read.public.related} locale={locale} />
                                  )}
                                  <Button
                                    className={gameActionClass}
                                    type="button"
                                    variant="outline"
                                    aria-label={m.game_visit_inspect_assertion({ property: label.text || property }, o)}
                                    data-game-inspect-assertion={statement.id}
                                    aria-expanded={selectedStatement?.id === statement.id}
                                    onClick={(event) => {
                                      opener.current = event.currentTarget;
                                      if (selectedStatement?.id === statement.id) {
                                        inspectionHeading.current?.focus();
                                        return;
                                      }
                                      opening.current = event.detail === 0 ? 'keyboard' : 'pointer';
                                      setInspection({
                                        owner: read.public,
                                        selection: { holder: subject.id, property, statement: statement.id },
                                        closed: false,
                                      });
                                    }}
                                  >
                                    {m.game_visit_inspect({}, o)}
                                  </Button>
                                </li>
                              ) : (
                                <GameStatement key={statement.id} statement={statement} read={read} locale={locale} />
                              ),
                            )}
                          </ol>
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </section>
            ))}
          <UnfilledFields locale={locale} fields={unfilled} />
          <p className="text-sm text-muted-foreground">{m.game_profile_support({}, o)}</p>
        </div>
      )}
      {visible && <CorrectionIdentityDetails subject={subject} locale={locale} />}
    </article>
  );
}

type GameSelectionResult =
  | { kind: 'current'; selection: GameClassificationLocator }
  | { kind: 'changed' | 'removed' | 'unsupported' | 'unknown' | 'no-value' };

/** Match only the exact occurrence in this newly admitted projection. */
function resolveGameSelection(
  read: ReadyGame,
  visit: GameCurrentVisit | undefined,
  reader: string | null,
  locale: string,
): GameSelectionResult | undefined {
  const selection = visit?.selection;
  if (!selection) return;
  const subject = read.public.subject;
  if (
    !visit?.source ||
    selection.holder.toLowerCase() !== subject.id.toLowerCase() ||
    visit.context !== subject.context ||
    visit.type !== subject.type ||
    visit.release !== read.digest ||
    visit.reader !== reader ||
    new URL(visit.source, 'https://rezics.invalid').pathname.split('/')[1] !== locale
  )
    return { kind: 'changed' };
  if (!read.release.properties[selection.property]) return { kind: 'unknown' };
  if (!gameGroups(read.release, subject.type).classification.includes(selection.property))
    return { kind: 'unsupported' };
  const statements = subject.statements[selection.property] ?? [];
  if (!statements.length) return { kind: 'no-value' };
  if (!statements.some((statement) => statement.id === selection.statement)) return { kind: 'removed' };
  return { kind: 'current', selection };
}

/** Keep the assertion, qualifier meaning and each individually labelled citation together. */
function GameStatement({
  statement,
  read,
  locale,
}: {
  statement: ReadyGame['public']['subject']['statements'][string][number];
  read: ReadyGame;
  locale: string;
}) {
  const o = { locale: locale as never };
  const target =
    statement.value.type === 'value' &&
    typeof statement.value.content === 'string' &&
    gameUuid.test(statement.value.content)
      ? statement.value.content
      : undefined;
  const rank =
    statement.rank === 'preferred'
      ? m.candidate_rank_preferred({}, o)
      : statement.rank === 'deprecated'
        ? m.changes_rank_deprecated({}, o)
        : m.candidate_rank_normal({}, o);
  const content = (
    <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
      <CandidateValue snak={statement} related={read.public.related} locale={locale} />
      {target && pickText(read.public.related[target]?.labels ?? {}, locale).text && (
        <p className="text-sm text-muted-foreground">{m.game_classification_target({ id: target }, o)}</p>
      )}
      <p className="text-sm">
        {m.candidate_rank({}, o)}: {rank}
      </p>
      <dl className="space-y-2 text-sm">
        {statement.qualifiers.map((part, index) => (
          <GamePart key={index} part={part} read={read} locale={locale} />
        ))}
      </dl>
      <StatementReferenceGroups
        references={statement.references}
        locale={locale}
        label={(id) => pickText(read.release.properties[id]?.labels ?? read.public.related[id]?.labels ?? {}, locale)}
        value={(part) => <CandidateValue snak={part} related={read.public.related} locale={locale} />}
      />
    </div>
  );
  return (
    <li>
      {spoilerLevel(statement) > 0 ? (
        <SpoilerGate label={m.thread_reveal_spoiler({}, o)} hideLabel={m.subject_spoiler_hide({}, o)} unmountOnHide>
          {content}
        </SpoilerGate>
      ) : (
        content
      )}
    </li>
  );
}

function GamePart({
  part,
  read,
  locale,
}: {
  part: ReadyGame['public']['subject']['statements'][string][number]['qualifiers'][number];
  read: ReadyGame;
  locale: string;
}) {
  const label = pickText(
    read.release.properties[part.property.id]?.labels ?? read.public.related[part.property.id]?.labels ?? {},
    locale,
  );
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-muted-foreground" lang={label.lang ?? undefined}>
        {label.text || <code>{part.property.id}</code>}
      </dt>
      <dd className="min-w-0">
        <CandidateValue snak={part} related={read.public.related} locale={locale} />
      </dd>
    </div>
  );
}
