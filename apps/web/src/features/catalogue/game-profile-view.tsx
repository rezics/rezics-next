import { readWithin } from '../../kernel/read-deadline';
import { searchReadTimeout } from '../../search/search-read-timeout';
import { IdentifierDetail } from '../../resource-identifier';
import { ArrowLeft } from 'lucide-react';
import { AnchoredDisclosure } from '../anchored-disclosure';
import { FactRows } from '../pages/fact-rows';
import { CurrentFacts, CurrentFactRow, CurrentAssertion } from './current-facts';
import { AssertionName, StatementChoice } from './assertion-reading';
import { WorkIdentity, workLink } from './work-identity';
import { WorkSections, workSectionTarget } from './work-sections';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ProfileTask, UnfilledFields } from './specialist-profile';
import { specialistPage } from './specialist-layout';
import { candidateContext } from '../pages/visit-host-port';
import { gameClassificationReturnHref, gameVisitSearch, type GameCurrentVisit } from './game-current-visit';
import type { GameClassificationLocator } from './game-current-visit-descriptor';
import { gameClassificationReturnStorageKey } from './game-current-visit-descriptor';
import { GameVisitNotice } from './game-current-visit-view';
import { CatalogueCurrentReading, catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { pickText } from '@rezics/composition';
import type { EntityPickerSearch } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import type { CandidateTransport } from '../../subject/candidates';
import { relationFields, type RelationTransport } from '../../subject/relation-candidates';
import { ViewHeading } from '../pages/view-heading';
import { CreateSubjectForm } from './create-subject-form';
import type { CreatedReader, CreateResult } from './create-subject';
import type { CreateAuthority } from './identity-intake';
import { useDraftTargetReading } from './draft-target-reading';
import { StatementReadingProvider } from './statement-reading';
import { GameCreateReview } from './game-create-review';
import { gameAdmitCreatedReader, type GameCreateRow } from './game-create-review-model';
import { PublicationEditorEntry } from './publication-editor-entry';
import { AuthoredFieldEntry } from './authored-field-entry';
import { SubjectFacts } from './subject-facts-view';
import type { FactsTransport } from './subject-facts';
import { RelationEditor } from './relation-editor';
import { DefinitionGuideLink } from './definition-guide-view';
import { EditorFailure } from './statement-editor-view';
import { creationStatement } from './statement-editor';
import type { GameGenre } from '../../subject/game-genre';
import { gameCreatePath, type GameCreation } from './game-create-path';
import { GameGenreChoice, visualNovelRow } from './game-genre-choice';
import { gameCreationAddress } from './game-creation-address';
import { GameClassifications, GameInitialFacts, gameGroupLabel } from './game-profile-fields';
import {
  gameDefinitions,
  gameDraft,
  gameFields,
  gameTarget,
  gameGroups,
  type GameCommand,
  type GameItem,
  type GameRead,
} from './game-profile';
import { AuthoringDepartureBoundary } from '../../threads/authoring-departure';
import { GameDraftDeparture } from './game-classification-departure';

const gameActionClass =
  'ui-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(max-width:639px)_and_(pointer:coarse)]:h-auto';
const gameReturnClass =
  'inline-flex min-w-0 max-w-full items-center whitespace-normal break-words [overflow-wrap:anywhere] underline';
export type GameProfileTransport = {
  load: () => Promise<GameRead>;
  genre: (signal: AbortSignal) => Promise<GameGenre | null>;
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
  return (
    <GameProfileEditor
      {...props}
      address={JSON.stringify([props.address, props.visit, props.reader, props.creation])}
    />
  );
}
type ReadyGame = Extract<GameRead, { ok: true }> & {
  public: NonNullable<Extract<GameRead, { ok: true }>['public']>;
};

function GameProfileLive({
  id,
  creation = 'game',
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
  creation?: GameCreation | undefined;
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
  const readGenre = !id && session === 'signed-in';
  const lookup = useQuery({
    queryKey: ['game-creation-genre', locale, lifetime.generation],
    queryFn: ({ signal }) => readWithin(transport.genre, signal, searchReadTimeout),
    networkMode: 'always',
    enabled: readGenre,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  useLoadingFeedback(!!id && query.isFetching && !query.isPending);
  const [readingRevision, setReadingRevision] = useState(0);
  const readingRevisionRef = useRef(0);
  const [drafts, setDrafts] = useState<Record<string, GameCreateRow[]>>({});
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
  const targets = useDraftTargetReading(recovery, locale);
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
  const awaitingGenre = creation === 'visual-novel' && readGenre && lookup.isPending && !!read?.ok;
  if (!read || !read.ok || creationPending || awaitingGenre)
    return (
      <article className="mx-auto min-w-0 w-full max-w-4xl space-y-5 [overflow-wrap:anywhere]">
        <ViewHeading label={m.game_profile_title({}, o)} headingClassName="font-sans" />
        {query.isPending || query.isFetching || creationPending || awaitingGenre ? (
          <p role="status">{m.catalogue_create_loading({}, o)}</p>
        ) : (
          <>
            <div ref={creationFailure} tabIndex={-1}>
              <EditorFailure reason={read && !read.ok ? read.reason : 'unavailable'} locale={locale} />
            </div>
          </>
        )}
        {!query.isPending && !awaitingGenre && (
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
  if (!id) {
    const entry = `/${locale}${gameCreatePath(creation)}`;
    const supportsGenre =
      gameFields(release, 'schema:VideoGame').includes('schema:genre') &&
      gameTarget(release, 'schema:genre', 'skos:Concept');
    const genre = supportsGenre ? lookup.data : null;
    const related = genre ? { [genre.id]: { type: 'skos:Concept', labels: genre.labels } } : {};
    // Seed once, after both reads. Removal, replacement and a later retry always keep the contributor's draft.
    if (creation === 'visual-novel' && readGenre && !Object.hasOwn(drafts, 'schema:VideoGame')) {
      setDrafts({ ...drafts, 'schema:VideoGame': genre ? [visualNovelRow(genre, release, 'visual-novel')] : [] });
    }
    return (
      <div ref={creationResult} className="space-y-6">
        <CreateSubjectForm
          initialType={creation === 'release' ? 'wd:Q20631656' : 'schema:VideoGame'}
          locale={locale}
          session={session}
          onNavigate={onNavigate}
          profile={{
            title: m.game_profile_title({}, o),
            scope: 'game',
            reviewRevision: read.digest,
            intro: m.game_profile_grain({}, o),
            href: entry,
            beforeTerms: {
              dirty: false,
              render: (_, invalidate, type, canEdit) =>
                type === 'schema:VideoGame' &&
                readGenre &&
                (supportsGenre || creation === 'visual-novel') && (
                  <GameGenreChoice
                    locale={locale}
                    release={release}
                    genre={genre}
                    pending={lookup.isFetching || (!supportsGenre && query.isFetching)}
                    retry={() => {
                      if (!supportsGenre) void query.refetch({ cancelRefetch: false });
                      void lookup.refetch({ cancelRefetch: false });
                    }}
                    rows={drafts[type] ?? []}
                    canEdit={canEdit}
                    add={(row) => {
                      setDrafts((previous) => ({ ...previous, [type]: [...(previous[type] ?? []), row] }));
                      invalidate();
                    }}
                    jump={jump}
                  />
                ),
            },
            control: (pointer, type) => gameCreationAddress(pointer, drafts[type] ?? [], read.release, locale),
            labelLanguage: (type) => pickText(read.release.types[type]?.labels ?? {}, locale).lang ?? undefined,
            descriptionLanguage: (type) =>
              pickText(read.release.types[type]?.descriptions ?? {}, locale).lang ?? undefined,
            prepare: (initial) =>
              gameDraft(
                read.release,
                initial,
                (drafts[initial.type] ?? []).map((row) => creationStatement(row.statement)),
              ),
            review: ({ item, stale, editTerm }) => (
              <StatementReadingProvider port={targets.reading}>
                <GameCreateReview
                  item={item as GameItem}
                  rows={drafts[item.type] ?? []}
                  related={related}
                  read={read}
                  locale={locale}
                  stale={stale}
                  editTerm={editTerm}
                  onJump={jump}
                />
              </StatementReadingProvider>
            ),
            fields: (type, disabled, editAllowed, invalidate) => (
              <GameInitialFacts
                onPick={targets.pick}
                guideReturn={entry}
                key={type}
                type={type}
                release={read.release}
                locale={locale}
                search={search}
                statements={drafts[type] ?? []}
                related={related}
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
  }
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
  const canonical = subjectHref({ id: subject.id, label: title.text }, locale).href;
  const href = visit?.source ?? canonical;
  const opener = useRef<HTMLButtonElement | null>(null);
  const selectedControl = useRef<HTMLButtonElement | null>(null);
  const closing = useRef<{ button: HTMLButtonElement; keyboard: boolean } | null>(null);
  const inspectionHeading = useRef<HTMLHeadingElement>(null);
  const returnRow = useRef<HTMLDivElement>(null);
  function showInspection(keyboard: boolean) {
    if (keyboard) inspectionHeading.current?.focus({ preventScroll: true });
    (returnRow.current ?? inspectionHeading.current?.closest('section'))?.scrollIntoView?.({ block: 'start' });
  }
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
    ? subject.statements[selected.property]?.find(
        (statement) => statement.id === selected.statement && statement.property.id === selected.property,
      )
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
    const returning = closing.current;
    closing.current = null;
    if (returning && visible && !selectedStatement && returning.button.isConnected) {
      if (returning.keyboard) returning.button.focus({ preventScroll: true });
      returning.button.scrollIntoView?.({ block: 'center' });
    }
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
    if (mode === 'keyboard' && button.ownerDocument.activeElement !== button) return;
    showInspection(mode === 'keyboard');
  }, [selectedStatement, visible]);
  const fields = useMemo(
    () => relationFields(read.release, subject.type, locale),
    [read.release, subject.type, locale],
  );
  const guestReturnTo = session === 'signed-out' ? canonical + '/game' : undefined;
  const reloadFields = (
    <Button
      className={workLink}
      type="button"
      variant="link"
      size="sm"
      disabled={refreshing}
      aria-busy={refreshing}
      onClick={(event) => lifetime.active() && void refresh(event)}
    >
      {m.game_profile_refresh({}, o)}
    </Button>
  );
  return (
    <article ref={focusResult} className={specialistPage}>
      {visible && (
        <>
          <WorkIdentity
            summary={read.public?.summary}
            subject={subject}
            release={read.release}
            locale={locale}
            href={canonical}
            name={m.game_profile_title({}, o)}
            heading="h1"
            actions={reloadFields}
            help={
              <>
                <p>{m.specialist_identity_scope({}, o)}</p>
                <p>{m.game_profile_grain({}, o)}</p>
                <div className="flex flex-wrap gap-2">
                  {session === 'signed-in' && (
                    <>
                      {read.release.types[subject.type]!.properties.some(
                        (id) => read.release.properties[id]?.datatype === 'document',
                      ) && <AuthoredFieldEntry id={subject.id} title={title.text} locale={locale} />}
                      {subject.type !== 'wd:Q20631656' && <PublicationEditorEntry work={subject.id} locale={locale} />}
                    </>
                  )}
                  <DefinitionGuideLink
                    locale={locale}
                    address={{ type: subject.type, returnTo: `${canonical}/game` }}
                  />
                </div>
              </>
            }
          >
            {(session === 'signed-in' || guestReturnTo) && (
              <WorkSections
                compact
                locale={locale}
                title={title.text}
                sections={[
                  { id: 'game-edit', label: m.game_profile_title({}, o) },
                  { id: 'game-current', label: m.candidate_current({}, o) },
                ]}
              />
            )}
          </WorkIdentity>
          {visit?.source && (
            <div
              ref={returnRow}
              className={workSectionTarget + ' relative flex flex-wrap items-center gap-x-4 gap-y-1 text-sm'}
            >
              <a className={workLink} href={selectedReturnHref} onClick={correctionReturn}>
                <ArrowLeft className="me-1 size-4 rtl:rotate-180" aria-hidden />
                {m.game_visit_return({}, o)}
              </a>
              <AnchoredDisclosure label={m.provider_scope_context({}, o)} className="text-muted-foreground">
                <dl className="space-y-2 py-2">
                  <IdentifierDetail label={m.context_title({}, o)} value={visit.context} locale={locale} />
                  {visit.realm && (
                    <IdentifierDetail label={m.realm_resource_label({}, o)} value={visit.realm} locale={locale} />
                  )}
                </dl>
              </AnchoredDisclosure>
            </div>
          )}

          <p role={refreshing ? 'status' : undefined} className="sr-only">
            {refreshing ? m.game_profile_refreshing({}, o) : m.game_profile_current({}, o)}
          </p>
        </>
      )}
      {visible && selected && selectedStatement ? (
        <section
          key={`${projection.current.revision}:${read.public.subject.id}:${read.public.subject.context}:${read.digest}:${selected.property}:${selected.statement}`}
          className={workSectionTarget + ' space-y-2 border-s-2 border-primary ps-4'}
          id="game-current-assertion"
          aria-label={m.game_visit_inspection_title({}, o)}
          data-game-inspected-assertion={selected.statement}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h2
              ref={inspectionHeading}
              tabIndex={-1}
              className="min-w-0 text-base font-medium focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              <AssertionName read={read.public} release={read.release} locale={locale} statement={selectedStatement} />
            </h2>
            <Button
              className={gameActionClass}
              type="button"
              variant="outline"
              onClick={(event) => {
                const button = selectedControl.current;
                if (button?.dataset.gameInspectAssertion === selected.statement)
                  closing.current = { button, keyboard: event.detail === 0 };
                opener.current = null;
                setInspection({ owner: read.public, selection: null, closed: true });
                onCloseInspection();
              }}
            >
              {m.game_visit_close_inspection({}, o)}
            </Button>
          </div>
          <CurrentAssertion
            inspect
            statement={selectedStatement}
            read={read.public}
            release={read.release}
            locale={locale}
          />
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
      {session !== 'signed-in' && !guestReturnTo ? (
        visible &&
        (session === 'unavailable' ? (
          <div role="alert" className="space-y-3">
            <p>{m.catalogue_create_unavailable({}, o)}</p>
            <Button
              className={gameActionClass}
              onClick={() => void client.invalidateQueries({ queryKey: ['session'] })}
            >
              {m.erasure_retry_session({}, o)}
            </Button>
          </div>
        ) : (
          <div role="status" className="flex min-w-0 flex-wrap items-center gap-3 text-sm">
            {m.catalogue_create_loading({}, o)}
          </div>
        ))
      ) : (
        <div id="game-edit" tabIndex={-1} className={workSectionTarget + ' border-b border-border'} hidden={!visible}>
          <ProfileTask task="facts" guestReturnTo={guestReturnTo} visible={visible} label={m.game_profile_facts({}, o)}>
            <SubjectFacts
              embedded
              initial={{ ...read, source: null }}
              locale={locale}
              transport={transport.facts}
              review={transport.review}
            />
          </ProfileTask>
          {!!groups.classification.length && (
            <ProfileTask
              task="classification"
              guestReturnTo={guestReturnTo}
              visible={visible}
              label={m.game_profile_classification({}, o)}
            >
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
            <ProfileTask
              task="relations"
              guestReturnTo={guestReturnTo}
              visible={visible}
              label={m.game_profile_relations({}, o)}
            >
              <RelationEditor
                embedded
                id={subject.id}
                locale={locale}
                autoOpen={visible}
                search={search}
                transport={transport.relations}
                navigation={(state) => <GameDraftDeparture {...state} />}
              />
            </ProfileTask>
          )}
        </div>
      )}
      {visible && (
        <CurrentFacts
          locale={locale}
          headingId="game-current"
          hasValues={Object.values(groups)
            .flat()
            .some((id) => subject.statements[id]?.length)}
        >
          {Object.entries(groups)
            .map(([group, ids]) => ({ group, ids: ids.filter((id) => subject.statements[id]?.length) }))
            .filter(({ ids }) => ids.length)
            .map(({ group, ids }) => (
              <section key={group} className="min-w-0">
                <h3 className="border-b border-border pb-2 text-sm font-semibold text-muted-foreground">
                  {gameGroupLabel(group, locale)}
                </h3>
                <FactRows>
                  {ids.map((property) => (
                    <CurrentFactRow
                      key={property}
                      read={read.public}
                      release={read.release}
                      locale={locale}
                      property={property}
                      selected={selected?.property === property ? selected.statement : undefined}
                      action={
                        group !== 'classification'
                          ? undefined
                          : (statement, number, field) => {
                              const active = selected?.property === property && selectedStatement?.id === statement.id;
                              return (
                                <Button
                                  className={gameActionClass + ' w-full justify-start whitespace-normal'}
                                  type="button"
                                  variant={active ? 'default' : 'outline'}
                                  size="sm"
                                  aria-label={[
                                    m.game_visit_inspect_assertion({ property: field }, o),
                                    number && m.graph_explore_statement_number({ number: String(number) }, o),
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                  data-game-inspect-assertion={statement.id}
                                  ref={active ? selectedControl : undefined}
                                  aria-expanded={active}
                                  aria-controls={active ? 'game-current-assertion' : undefined}
                                  onClick={(event) => {
                                    opener.current = event.currentTarget;
                                    if (active) {
                                      showInspection(event.detail === 0);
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
                                  {number ? (
                                    <StatementChoice locale={locale} number={number} selected={active} />
                                  ) : (
                                    m.game_visit_inspect({}, o)
                                  )}
                                </Button>
                              );
                            }
                      }
                    />
                  ))}
                </FactRows>
              </section>
            ))}
          <UnfilledFields locale={locale} fields={unfilled} />
          <p className="text-sm text-muted-foreground">{m.game_profile_support({}, o)}</p>
        </CurrentFacts>
      )}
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
  if (
    !statements.some(
      (statement) => statement.id === selection.statement && statement.property.id === selection.property,
    )
  )
    return { kind: 'removed' };
  return { kind: 'current', selection };
}
