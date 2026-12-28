import { mapPicker } from '../../search/picker-suggestions';
import { CorrectionEntry } from './correction-entry';
import { CorrectionContext } from './correction-context';
import { IdentifierDetail } from '../../resource-identifier';
import { ResourceDetails } from '../../resource-details';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { StatementReferenceGroups } from './statement-reference-groups';
import { catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ContentItemFrame } from '@rezics/ui/content-item';
import { EntityPicker, type EntityPickerSearch } from '@rezics/ui/entity-picker';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { coverSrc } from '../../media/cover-src';
import { pageText } from '../pages/reading-values';
import { spoilerLevel } from '../pages/shared';
import { SpoilerBlur } from '../pages/values';
import { defaultReader } from '../../subject/reader';
import { ViewHeadingActions } from '../pages/view-heading';
import { candidateContext } from '../pages/visit-host-port';
import type { CandidateTransport } from '../../subject/candidates';
import type { RelationTransport } from '../../subject/relation-candidates';
import { SubjectFacts } from './subject-facts-view';
import type { FactsTransport } from './subject-facts';
import { EditorFailure, PartValue } from './statement-editor-view';
import { WorkIdentity, workLink } from './work-identity';
import { WorkSections } from './work-sections';
import { catalogueEntries } from './catalogue-entry';
import { RelationEditor } from './relation-editor';
import { FictionalReferenceDetails, FictionalWorkReference } from './fictional-work-reference';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../threads/authoring-departure';
import { CatalogueCurrentReading } from './editor-lifetime';
import type { CreateResult } from './create-subject';
import { CharacterProfileCreate } from './character-profile-create';
import { profileTarget } from './profile-sections';
import { DefinitionGuideLink } from './definition-guide-view';
import { correctionProposalAvailability } from './statement-editor';
import { CharacterClassifications, classificationFields } from './character-profile-classification';
import { CharacterRelationshipsEntry } from './character-relationships/entry';
import { DefinitionMeaning } from './definition-meaning';
import { characterPublicReturnHref, globalCharacterCorrectionHref } from './character-correction-visit';
import {
  characterFacts,
  characterGroups,
  characterRelations,
  characterType,
  characterWorkDefinitions,
  filterCharacterWorks,
  characterWorkFields,
  isCurrentCharacterRead,
  type CharacterAddress,
  type CharacterRead,
  type CharacterTransport,
} from './character-profile';

export type CharacterProfileProps = CharacterAddress & {
  locale: string;
  label?: string;
  session: string;
  transport: CharacterTransport;
  search: EntityPickerSearch;
  facts: (id: string) => FactsTransport;
  review: (id: string, property: string, session?: string) => CandidateTransport;
  relations: (id: string) => RelationTransport;
  classificationHandoffToken?: string;
  returnAfterSignIn?: string;
  via?: string | undefined;
  handoffReader?: string;
  handoffReaderLive?: () => boolean;
};

export const CharacterProfile = catalogueEditor(CharacterProfileLive);

function CharacterProfileLive({
  id: initialId,
  work: initialWork,
  context,
  realm,
  label: initialLabel,
  locale,
  session,
  transport,
  search,
  facts,
  review,
  relations,
  classificationHandoffToken,
  returnAfterSignIn,
  via,
  handoffReader,
  handoffReaderLive,
}: CharacterProfileProps) {
  const lifetime = useEditorLifetime();
  const sectionId = useId();
  const o = { locale: locale as never };
  const createActionClass = 'ui-control';
  const identityActionsClass =
    'flex min-w-0 max-w-full flex-wrap items-start gap-2 [&>a]:h-auto [&>a]:min-h-7 [&>a]:max-w-full [&>a]:whitespace-normal [&>a]:[overflow-wrap:anywhere]';
  const [id, setId] = useState(initialId);
  const [work, setWork] = useState(initialWork);
  const [created, setCreated] = useState<Extract<CreateResult, { ok: true }>>();
  const [reading, setReading] = useState(false);
  const [reloadPending, setReloadPending] = useState(false);
  const reloadInFlight = useRef(false);
  const reloadButton = useRef<HTMLButtonElement>(null);
  const reloadResult = useRef<HTMLDivElement>(null);
  const reloadFailure = useRef<HTMLDivElement>(null);
  const keyboardReloadActivation = useRef(false);
  const reloadFocusIntent = useRef<{
    id: typeof initialId;
    work: typeof initialWork;
    context: typeof context;
    realm: typeof realm;
    locale: string;
    session: string;
    generation: typeof lifetime.generation;
  } | null>(null);
  const mounted = useRef(false);
  const query = useQuery({
    queryKey: [...['character-profile', id, work, context, realm, locale], lifetime.generation],
    queryFn: () => transport.load({ id, work, context, realm }),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const retained = useRef<Extract<CharacterRead, { ok: true }> | undefined>(undefined);
  const result = query.data;
  const currentRead = isCurrentCharacterRead(result, query, { id, work, context, realm });
  if (currentRead) retained.current = result;
  const reloadContext = { id, work, context, realm, locale, session, generation: lifetime.generation };
  const currentReloadContext = useRef(reloadContext);
  currentReloadContext.current = reloadContext;
  useLayoutEffect(() => {
    mounted.current = true;
    const cancelFocusIntent = () => {
      keyboardReloadActivation.current = false;
      reloadFocusIntent.current = null;
    };
    const cancelOnFocusMovement = (event: FocusEvent) => {
      if (event.target !== reloadButton.current) cancelFocusIntent();
    };
    document.addEventListener('pointerdown', cancelFocusIntent, true);
    document.addEventListener('focusin', cancelOnFocusMovement, true);
    return () => {
      mounted.current = false;
      cancelFocusIntent();
      document.removeEventListener('pointerdown', cancelFocusIntent, true);
      document.removeEventListener('focusin', cancelOnFocusMovement, true);
    };
  }, []);
  useLayoutEffect(() => {
    keyboardReloadActivation.current = false;
    reloadFocusIntent.current = null;
  }, [id, work, context, realm, locale, session, lifetime.generation]);
  const reload = async (keyboard: boolean) => {
    if (reloadInFlight.current || query.isFetching || !lifetime.active()) return;
    reloadInFlight.current = true;
    setReloadPending(true);
    reloadFocusIntent.current =
      keyboard && document.activeElement === reloadButton.current ? currentReloadContext.current : null;
    try {
      await query.refetch();
    } catch {
      // The query state renders the current failure.
    } finally {
      reloadInFlight.current = false;
      if (!mounted.current) return;
      setReloadPending(false);
    }
  };
  useLayoutEffect(() => {
    // Reload moves between the admitted identity and the recovery header.
    if (reloadPending || query.isFetching || reloadInFlight.current) return;
    const intent = reloadFocusIntent.current;
    reloadFocusIntent.current = null;
    const current = currentReloadContext.current;
    if (
      !intent ||
      intent.id !== current.id ||
      intent.work !== current.work ||
      intent.context !== current.context ||
      intent.realm !== current.realm ||
      intent.locale !== current.locale ||
      intent.session !== current.session ||
      intent.generation !== current.generation ||
      !lifetime.active()
    )
      return;
    const button = reloadButton.current;
    if (button?.isConnected && !button.disabled) {
      button.focus();
    } else {
      const result = reloadResult.current;
      const outcome = result && !result.hidden ? result : reloadFailure.current;
      if (outcome?.isConnected && !outcome.closest('[hidden]')) outcome.focus();
    }
  }, [reloadPending, query.isFetching, lifetime]);
  const current = retained.current;
  const character = current?.character;
  const label = pageText(character?.subject.labels, locale);
  const correctionLabel = (currentRead && character ? label.text : '') || initialLabel || '';
  const globalHref = id
    ? globalCharacterCorrectionHref({
        id,
        label: correctionLabel,
        locale,
        ...(work ? { work } : {}),
        ...(classificationHandoffToken ? { classificationHandoff: classificationHandoffToken } : {}),
      })
    : undefined;
  const publicHref =
    currentRead && character
      ? characterPublicReturnHref({
          id: character.subject.id,
          via: initialId === character.subject.id ? via : undefined,
          label: correctionLabel,
          locale,
          context: current.context,
          ...(current.realm ? { realm: current.realm } : {}),
        })
      : undefined;
  const returnHref =
    publicHref ??
    (id && id === initialId && !query.isFetching && (query.data || query.isError)
      ? characterPublicReturnHref({
          id,
          label: initialLabel ?? '',
          locale,
          via,
          ...(realm ? { realm } : {}),
          ...(context ? { context } : {}),
        })
      : undefined);
  const globalMutation = currentRead && current?.context === candidateContext && !realm;
  const groups = current ? characterGroups(current.release) : undefined;
  const canCorrect = session === 'signed-in' && globalMutation;
  const classifications = current && groups ? classificationFields(current.release, characterType, groups.traits) : [];
  const advice = correctionProposalAvailability(current?.actions);
  const groupLabels = {
    identity: m.character_identity({}, o),
    traits: m.character_traits({}, o),
    measurements: m.character_measurements({}, o),
    identifiers: m.character_identifiers({}, o),
  };
  const reloadFields = (
    <Button
      ref={reloadButton}
      className="ui-control-sm"
      size="sm"
      variant="ghost"
      aria-busy={reloadPending}
      aria-disabled={reloadPending || query.isFetching}
      onKeyDown={(event) => {
        if (!reloadInFlight.current && (event.key === 'Enter' || event.key === ' '))
          keyboardReloadActivation.current = true;
      }}
      onBlur={() => {
        keyboardReloadActivation.current = false;
        if (!reloadInFlight.current) reloadFocusIntent.current = null;
      }}
      onClick={(event) => {
        const keyboard = keyboardReloadActivation.current || event.detail === 0;
        keyboardReloadActivation.current = false;
        void reload(keyboard);
      }}
    >
      {m.correction_reload({}, o)}
    </Button>
  );
  const editing = !!(canCorrect && character && publicHref);
  const guest = session === 'signed-out' && globalMutation;
  const description = pageText(character?.subject.descriptions, locale);
  const relationships = editing
    ? catalogueEntries.characterRelationships({ id: character.subject.id, label: label.text, locale, work })
    : undefined;
  const authored =
    editing &&
    current.release.types[characterType]!.properties.includes('schema:abstract') &&
    current.release.properties['schema:abstract']?.datatype === 'document'
      ? catalogueEntries.authored({ id: character.subject.id, title: label.text, locale })
      : undefined;
  return (
    <article className="mx-auto w-full min-w-0 max-w-4xl space-y-4 px-4 py-5 [overflow-wrap:anywhere] sm:px-6 sm:py-8">
      {(editing || guest) && character && current && publicHref ? (
        <WorkIdentity
          summary={character?.summary}
          heading="h1"
          actions={reloadFields}
          subject={character.subject}
          release={current.release}
          locale={locale}
          name={m.character_title({}, o)}
          href={publicHref}
          help={
            <>
              <DefinitionMeaning values={current.release.types[characterType]!.descriptions} locale={locale} />
              <p>{m.character_terms_help({}, o)}</p>
            </>
          }
        >
          {relationships && (
            <a className={workLink} href={relationships.href}>
              {relationships.label}
            </a>
          )}
          {authored && (
            <a className={workLink} href={authored.href}>
              {authored.label}
            </a>
          )}
        </WorkIdentity>
      ) : (
        <>
          {currentRead && character && (
            <p className="text-sm font-medium text-muted-foreground">{m.character_title({}, o)}</p>
          )}
          <ViewHeadingActions
            label={
              currentRead && character ? label.text || m.subject_value_unlabelled({}, o) : m.character_title({}, o)
            }
            headingClassName="text-2xl sm:text-3xl"
            actions={
              returnHref && (
                <a href={returnHref} className={buttonVariants({ className: 'ui-control', variant: 'outline' })}>
                  {m.candidate_view_public({}, o)}
                </a>
              )
            }
          />
          {reloadFields}
        </>
      )}
      {currentRead && character ? (
        globalMutation ? (
          <p className="max-w-prose text-sm leading-6 text-muted-foreground">{m.correction_global({}, o)}</p>
        ) : (
          <CorrectionContext locale={locale} context={current.context} realm={realm} />
        )
      ) : !id ? (
        <p className="text-muted-foreground">{m.character_intro({}, o)}</p>
      ) : null}
      {currentRead && character && !globalMutation && (
        <div role="status" className="min-w-0 max-w-prose space-y-3 border-s-2 border-border ps-4 leading-7">
          <p>{m.character_visit_unsupported({}, o)}</p>
          {globalHref && (
            <div className={identityActionsClass}>
              <a className={buttonVariants({ className: 'ui-control', variant: 'outline' })} href={globalHref}>
                {m.character_visit_global({}, o)}
              </a>
            </div>
          )}
        </div>
      )}
      {query.data && !query.data.ok && query.data.selection === 'unsupported' && (
        <div role="status" className="min-w-0 max-w-prose space-y-3 border-s-2 border-border ps-4 leading-7">
          <p>{m.character_visit_unsupported({}, o)}</p>
          {globalHref && (
            <div className={identityActionsClass}>
              <a className={buttonVariants({ className: 'ui-control', variant: 'outline' })} href={globalHref}>
                {m.character_visit_global({}, o)}
              </a>
            </div>
          )}
        </div>
      )}
      {((query.isFetching && !currentRead) || reloadPending) && <p role="status">{m.candidate_loading({}, o)}</p>}
      {(query.isError ||
        (query.data && !query.data.ok && query.data.selection !== 'unsupported') ||
        (query.isSuccess && !query.isFetching && query.data?.ok && !currentRead)) && (
        <div ref={reloadFailure} tabIndex={-1}>
          <EditorFailure locale={locale} reason={query.data && !query.data.ok ? query.data.reason : 'unavailable'} />
        </div>
      )}
      {session === 'unavailable' ? (
        <EditorFailure reason="unavailable" locale={locale} />
      ) : (
        session !== 'signed-in' &&
        (!id || session !== 'signed-out') &&
        (character || created || !transport.eligibility) && (
          <p role="status">
            {session === 'signed-out' ? m.catalogue_create_signed_out({}, o) : m.candidate_loading({}, o)}
          </p>
        )
      )}
      {guest && globalHref && character && (
        <CorrectionEntry returnTo={returnAfterSignIn ?? globalHref} label={m.facts_title({}, o)} />
      )}
      {!id && session === 'signed-out' && returnAfterSignIn && (
        <a
          className={buttonVariants({ variant: 'outline', className: createActionClass })}
          href={`/auth/sign-in?return_to=${encodeURIComponent(returnAfterSignIn)}`}
        >
          {m.account_sign_in({}, o)}
        </a>
      )}
      {current && (
        <div ref={reloadResult} hidden={!currentRead} tabIndex={-1} className="relative space-y-4">
          {currentRead && character && (
            <WorkSections
              compact
              title={m.character_title({}, o)}
              locale={locale}
              sections={[
                { id: sectionId + '-identity', label: m.character_identity({}, o) },
                { id: sectionId + '-credits', label: m.character_credits({}, o) },
                ...(canCorrect ? [{ id: sectionId + '-facts', label: m.facts_title({}, o) }] : []),
                ...(canCorrect && classifications.length
                  ? [{ id: sectionId + '-traits', label: m.character_traits({}, o) }]
                  : []),
              ]}
            />
          )}
          <section id={sectionId + '-identity'} tabIndex={-1} className={profileTarget + ' space-y-3'}>
            <h2 className="text-xl font-semibold tracking-tight">{m.character_identity({}, o)}</h2>
            {editing && description.text && (
              <p lang={description.lang} dir="auto">
                {description.text}
              </p>
            )}
            {!character && (
              <>
                <p lang={pageText(current.release.types[characterType]!.labels, locale).lang}>
                  {pageText(current.release.types[characterType]!.labels, locale).text}
                </p>
                <p className="text-sm text-muted-foreground">
                  <DefinitionMeaning values={current.release.types[characterType]!.descriptions} locale={locale} />
                </p>
              </>
            )}
            {character ? (
              currentRead &&
              !canCorrect && (
                <>
                  {Object.entries(character.subject.descriptions).map(([language, text]) => (
                    <p key={language} lang={language} dir="auto" className="max-w-prose leading-7">
                      {text}
                    </p>
                  ))}
                  <details className="min-w-0">
                    <NativeDisclosureSummary className="min-h-10 cursor-pointer content-center text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
                      {m.character_create_review_terms({}, o)}
                    </NativeDisclosureSummary>
                    <dl className="grid min-w-0 gap-3 py-3 sm:grid-cols-2">
                      {[
                        ...new Set([
                          ...Object.keys(character.subject.labels),
                          ...Object.keys(character.subject.aliases),
                        ]),
                      ].map((language) => (
                        <div key={language} className="min-w-0">
                          <dt className="text-sm text-muted-foreground">{language}</dt>
                          <dd lang={language} dir="auto">
                            {character.subject.labels[language]}
                          </dd>
                          {character.subject.aliases[language]?.map((alias, index) => (
                            <dd key={index} lang={language} dir="auto" className="text-sm">
                              {alias}
                            </dd>
                          ))}
                        </div>
                      ))}
                    </dl>
                    <p className="max-w-prose text-sm leading-6 text-muted-foreground">
                      <DefinitionMeaning values={current.release.types[characterType]!.descriptions} locale={locale} />
                    </p>
                    {globalMutation && (
                      <dl className="text-sm">
                        <IdentifierDetail label={m.context_title({}, o)} value={current.context} locale={locale} />
                      </dl>
                    )}
                  </details>
                  {globalMutation && (
                    <CharacterRelationshipsEntry
                      id={character.subject.id}
                      label={label.text}
                      locale={locale}
                      {...(work ? { work } : {})}
                    />
                  )}
                </>
              )
            ) : created ? (
              <ContentItemFrame
                as="div"
                data-slot="character-created"
                className="min-w-0 space-y-3 py-3 [overflow-wrap:anywhere]"
              >
                <p role="status">{m.character_created({}, o)}</p>
                <ResourceDetails label={m.catalogue_creation_technical_details({}, o)} locale={locale}>
                  <dl className="min-w-0">
                    <IdentifierDetail
                      label={m.specialist_identity_subject_id({}, o)}
                      value={created.id}
                      locale={locale}
                    />
                  </dl>
                </ResourceDetails>
                {created.reader.state === 'ready' ? (
                  <div className="flex flex-wrap gap-2">
                    <a className={buttonVariants({ className: createActionClass })} href={created.reader.href}>
                      {m.candidate_view_public({}, o)}
                    </a>
                    <a
                      className={buttonVariants({ variant: 'outline', className: createActionClass })}
                      href={`${created.reader.href}/character${work ? `?work=${encodeURIComponent(work)}` : ''}`}
                    >
                      {m.character_correct({}, o)}
                    </a>
                  </div>
                ) : (
                  <>
                    <p>
                      {created.reader.state === 'concealed'
                        ? m.catalogue_create_concealed({}, o)
                        : m.catalogue_create_reader_unavailable({}, o)}
                    </p>
                    <Button
                      className={createActionClass}
                      disabled={reading}
                      onClick={async () => {
                        if (!lifetime.active()) return;
                        if (reading) return;
                        setReading(true);
                        try {
                          const reader = await transport.read(created.id);
                          if (!lifetime.active()) return;
                          setCreated({ ...created, reader });
                        } catch {
                          if (!lifetime.active()) return;
                          setCreated({ ...created, reader: { state: 'unavailable' } });
                        } finally {
                          if (!lifetime.active()) return;
                          setReading(false);
                        }
                      }}
                    >
                      {m.catalogue_retry_loading_result({}, o)}
                    </Button>
                  </>
                )}
              </ContentItemFrame>
            ) : (
              <AuthoringDepartureBoundary>
                <CharacterSelection key={id ?? 'creation'} onSelect={setId}>
                  {(select) => (
                    <div hidden={session !== 'signed-in' && !transport.eligibility}>
                      <EntityPicker
                        label={m.character_choose_existing({}, o)}
                        value={[]}
                        src={coverSrc}
                        search={mapPicker(search, (items) =>
                          items.filter((entry) => entry.types.includes(characterType)),
                        )}
                        onValueChange={(items) => {
                          const destination = items[0]?.id;
                          if (destination) select(destination);
                        }}
                      />
                      <CatalogueCurrentReading
                        visible={currentRead}
                        ready={currentRead && (session === 'signed-in' || !!transport.eligibility)}
                        revision={`${query.dataUpdatedAt}`}
                      >
                        <CharacterProfileCreate
                          release={current.release}
                          locale={locale}
                          session={session}
                          href={`/${locale}/catalogue/character${work ? `?work=${encodeURIComponent(work)}` : ''}`}
                          search={search}
                          transport={transport}
                          onCreated={setCreated}
                          onRefreshDefinitions={async () => {
                            // Refresh creation metadata independently of the public current-reading query.
                            // Its failure must leave the entered private draft available for correction.
                            const next = await transport.load({});
                            if (!isCurrentCharacterRead(next, { isSuccess: true, isFetching: false }, {}))
                              throw new Error('Character creation definitions unavailable');
                            return next.release;
                          }}
                        />
                      </CatalogueCurrentReading>
                    </div>
                  )}
                </CharacterSelection>
              </AuthoringDepartureBoundary>
            )}
            <FictionalReferenceDetails type={characterType} locale={locale} />
          </section>
          {character && groups && (
            <>
              {currentRead &&
                Object.entries(groups).map(([group, properties]) => {
                  const selected = properties.filter((id) => character.subject.statements[id]?.length);
                  if (!selected.length) return null;
                  return (
                    <section key={group} className="space-y-2">
                      {group !== 'identity' && (
                        <h2 className="text-base font-semibold">{groupLabels[group as keyof typeof groupLabels]}</h2>
                      )}
                      <dl className="divide-y divide-border">
                        {selected.map((property) => (
                          <div
                            key={property}
                            className="grid min-w-0 gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] sm:gap-5"
                          >
                            <dt
                              className="font-medium"
                              lang={pageText(current.release.properties[property]!.labels, locale).lang}
                            >
                              {pageText(current.release.properties[property]!.labels, locale).text}
                              {canCorrect && advice === 'allowed' && classifications.includes(property) && (
                                <Button
                                  className="ui-control-sm ms-2 max-w-full whitespace-normal md:ms-0"
                                  variant="link"
                                  type="button"
                                  size="sm"
                                  onClick={() => {
                                    const traits = reloadResult.current?.ownerDocument.getElementById(
                                      sectionId + '-traits',
                                    );
                                    const field = [
                                      ...(traits?.querySelectorAll<HTMLElement>('[data-classification-property]') ??
                                        []),
                                    ].find((item) => item.dataset.classificationProperty === property);
                                    if (!field || field.closest('[hidden],[inert]')) return;
                                    field.focus({ preventScroll: true });
                                    field.scrollIntoView({ block: 'start' });
                                  }}
                                >
                                  {m.facts_review_open_field({}, o)}
                                </Button>
                              )}
                            </dt>
                            <dd className="space-y-3">
                              {character.subject.statements[property]?.map((statement) => {
                                const content = (
                                  <div key={statement.id} className="space-y-2">
                                    <PartValue
                                      part={statement}
                                      read={{ release: current.release, public: character }}
                                      locale={locale}
                                    />
                                    {statement.qualifiers.map((part, index) => (
                                      <p key={index} className="text-sm">
                                        <span
                                          lang={
                                            pageText(current.release.properties[part.property.id]?.labels, locale).lang
                                          }
                                        >
                                          {pageText(current.release.properties[part.property.id]?.labels, locale).text}
                                        </span>
                                        :{' '}
                                        <PartValue
                                          part={part}
                                          read={{ release: current.release, public: character }}
                                          locale={locale}
                                        />
                                      </p>
                                    ))}
                                    <StatementReferenceGroups
                                      references={statement.references}
                                      locale={locale}
                                      label={(id) => pageText(current.release.properties[id]?.labels, locale)}
                                      value={(part) => (
                                        <PartValue
                                          part={part}
                                          read={{ release: current.release, public: character }}
                                          locale={locale}
                                        />
                                      )}
                                    />
                                  </div>
                                );
                                return spoilerLevel(statement) > defaultReader.spoilerLevel ? (
                                  <SpoilerBlur
                                    key={`${character.subject.context}:${character.subject.revision}:${statement.id}`}
                                    label={m.subject_spoiler_show({}, o)}
                                    hideLabel={m.subject_spoiler_hide({}, o)}
                                  >
                                    {content}
                                  </SpoilerBlur>
                                ) : (
                                  content
                                );
                              })}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  );
                })}
              {currentRead &&
                Object.values(groups)
                  .flat()
                  .some((property) => !character.subject.statements[property]?.length) && (
                  <details className="min-w-0 text-sm">
                    <NativeDisclosureSummary className="min-h-10 cursor-pointer content-center text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">
                      {m.facts_no_value({}, o)}
                    </NativeDisclosureSummary>
                    <ul className="grid gap-2 py-3 sm:grid-cols-2">
                      {Object.values(groups)
                        .flat()
                        .filter((property) => !character.subject.statements[property]?.length)
                        .map((property) => {
                          const name = pageText(current.release.properties[property]!.labels, locale);
                          return (
                            <li key={property} lang={name.lang}>
                              {name.text}
                            </li>
                          );
                        })}
                    </ul>
                  </details>
                )}
              <div
                hidden={!canCorrect}
                id={sectionId + '-facts'}
                tabIndex={-1}
                className={profileTarget + ' space-y-3 border-t border-border pt-5 [&>article]:px-0'}
              >
                <h2 className="text-xl font-semibold tracking-tight">{m.facts_title({}, o)}</h2>
                <p className="max-w-prose text-sm leading-6 text-muted-foreground">{m.facts_intro({}, o)}</p>
                {canCorrect && publicHref && (
                  <DefinitionGuideLink
                    locale={locale}
                    address={{ type: characterType, returnTo: publicHref.split('?', 1)[0] + '/edit' }}
                  />
                )}
                {advice !== 'allowed' && (
                  <p role="status">
                    {advice === 'denied' ? m.correction_denied({}, o) : m.correction_actions_unavailable({}, o)}
                  </p>
                )}
                <CatalogueCurrentReading
                  visible={canCorrect}
                  ready={canCorrect}
                  revision={`${id}:${query.dataUpdatedAt}:${query.fetchStatus}`}
                >
                  <SubjectFacts
                    embedded
                    key={character.subject.id}
                    initial={characterFacts(current)}
                    locale={locale}
                    transport={facts(character.subject.id)}
                    review={(property, token) => review(character.subject.id, property, token)}
                  />
                </CatalogueCurrentReading>
              </div>
              <div
                hidden={!canCorrect}
                id={sectionId + '-traits'}
                tabIndex={-1}
                className={profileTarget + ' space-y-4'}
              >
                <CatalogueCurrentReading
                  visible={canCorrect}
                  ready={canCorrect}
                  revision={`${id}:${work ?? ''}:${context ?? ''}:${realm ?? ''}:${query.dataUpdatedAt}:${query.fetchStatus}`}
                >
                  <AuthoringDepartureBoundary>
                    <CharacterClassifications
                      key={character.subject.id}
                      changedSetReview
                      requireProfileAdvice
                      properties={classifications}
                      read={{
                        ok: true,
                        release: current.release,
                        public: character,
                        source: null,
                        ...(current.actions ? { actions: current.actions } : {}),
                      }}
                      locale={locale}
                      search={search}
                      transport={facts(character.subject.id)}
                      review={(field, token) => review(character.subject.id, field, token)}
                      {...(classificationHandoffToken ? { handoffToken: classificationHandoffToken } : {})}
                      {...(handoffReader ? { handoffReader } : {})}
                      {...(handoffReaderLive ? { handoffReaderLive } : {})}
                    />
                  </AuthoringDepartureBoundary>
                </CatalogueCurrentReading>
              </div>
            </>
          )}
          <AuthoringDepartureBoundary>
            <CharacterSelection key={work ?? 'work-picker'} onSelect={setWork}>
              {(select) => (
                <section
                  id={sectionId + '-credits'}
                  tabIndex={-1}
                  className={profileTarget + ' space-y-4 border-t border-border pt-5'}
                >
                  <h2 className="text-xl font-semibold">{m.character_credits({}, o)}</h2>
                  <p>{m.character_work_help({}, o)}</p>
                  {current.work ? (
                    <>
                      {currentRead && (
                        <FictionalWorkReference
                          subject={current.work.subject}
                          locale={locale}
                          onChooseAnother={session === 'signed-in' ? () => select(undefined) : undefined}
                        />
                      )}
                      {character && (
                        <div hidden={session !== 'signed-in'}>
                          <RelationEditor
                            key={current.work.subject.id}
                            id={current.work.subject.id}
                            locale={locale}
                            search={search}
                            transport={{
                              ...relations(current.work.subject.id),
                              read: async (...args) =>
                                characterRelations(
                                  await relations(current.work!.subject.id).read(...args),
                                  characterWorkDefinitions(current.workDescriptor!),
                                ),
                            }}
                          />
                        </div>
                      )}
                      {created && !character && current.workDescriptor && (
                        <div hidden={session !== 'signed-in'} data-slot="character-associate" className="space-y-3">
                          <h3 className="text-lg font-semibold">{m.character_associate_title({}, o)}</h3>
                          <p className="text-sm text-muted-foreground">{m.character_associate_intro({}, o)}</p>
                          <RelationEditor
                            key={`${current.work.subject.id}:${created.id}`}
                            id={current.work.subject.id}
                            locale={locale}
                            search={search}
                            initialProperty={
                              characterWorkFields(
                                characterWorkDefinitions(current.workDescriptor),
                                current.workDescriptor.typeId,
                              ).find((id) => id === 'schema:character') ??
                              characterWorkFields(
                                characterWorkDefinitions(current.workDescriptor),
                                current.workDescriptor.typeId,
                              )[0]
                            }
                            initialTarget={{
                              id: created.id,
                              title: created.id,
                              types: [characterType],
                            }}
                            transport={{
                              ...relations(current.work.subject.id),
                              read: async (...args) =>
                                characterRelations(
                                  await relations(current.work!.subject.id).read(...args),
                                  characterWorkDefinitions(current.workDescriptor!),
                                ),
                            }}
                          />
                        </div>
                      )}
                    </>
                  ) : (
                    <EntityPicker
                      label={m.character_choose_work({}, o)}
                      value={[]}
                      src={coverSrc}
                      search={mapPicker(search, (items, signal) =>
                        filterCharacterWorks(
                          items,
                          transport.workType ?? (async () => ({ ok: false, reason: 'unavailable' })),
                          signal,
                        ),
                      )}
                      onValueChange={(items) => {
                        const destination = items[0]?.id;
                        if (destination) select(destination);
                      }}
                    />
                  )}
                </section>
              )}
            </CharacterSelection>
          </AuthoringDepartureBoundary>
        </div>
      )}
    </article>
  );
}

/** Each local selector includes only the holder it replaces in the existing departure decision. */
const CharacterSelection = catalogueEditor(function CharacterSelection({
  onSelect,
  children,
}: {
  onSelect: (destination: string | undefined) => void;
  children: (select: (destination: string | undefined) => void) => ReactNode;
}) {
  const lifetime = useEditorLifetime();
  const { requestNavigation } = useAuthoringDeparture(false, false, 'character-selection');
  return children((destination) => {
    if (!lifetime.active()) return;
    requestNavigation(() => {
      if (!lifetime.active()) return;
      onSelect(destination);
      // Retire descendants immediately, before the selected reading replaces their mounted workspace.
      lifetime.retire();
    });
  });
});
