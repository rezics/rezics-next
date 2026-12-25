import { profileFieldTarget } from './correction-field-address';
import { ResourceDetails } from '../../resource-details';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { CatalogueCurrentReading, catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ContentItemFrame, ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import { candidateContext } from '../../subject/candidates';
import type { CandidateTransport } from '../../subject/candidate-review';
import { ViewHeading, ViewHeadingActions } from '../pages/view-heading';
import { definitionText } from './definition-guide';
import { EditorFailure } from './statement-editor-view';
import { SubjectFacts } from './subject-facts-view';
import type { FactsTransport } from './subject-facts';
import type { CreateResult } from './create-subject';
import type { EntityPickerSearch } from '@rezics/ui/entity-picker';
import { peopleBiographyGroups, peopleScalarFields, type PeopleRead, type PeopleTransport } from './people-profile';
import type { PeopleCurrentVisitOrigin } from './people-current-visit';
import { PeopleCreate } from './people-create';
import { WorkIdentity, workLink } from './work-identity';
import { WorkSections } from './work-sections';
import { DefinitionGuideLink } from './definition-guide-view';
import { correctionProposalAvailability } from './statement-editor';
import { profileTarget } from './profile-sections';
import { groupTitle, PeopleBiographyGroups } from './people-biography/groups';
import {
  beginCreditTargetReturn,
  cancelCreditTargetCreation,
  creditIdentityTypes,
  discardCreditTargetHandoff,
  readCreditTargetHandoff,
  recordCreatedCreditIdentity,
  type CreditIdentityType,
  type CreditTargetHandoff,
  type CreatedCreditIdentity,
} from './credit-target-handoff';

type Current = Extract<PeopleRead, { ok: true }>;
type Created = Extract<CreateResult, { ok: true }>;
type Session = 'unknown' | 'signed-in' | 'signed-out' | 'unavailable';
type CorrectionReloadIntent = { opener: HTMLButtonElement; scope: string; completed: boolean };

const peopleActionTarget = 'ui-control';
const creditTarget = 'min-h-11 min-w-11 md:pointer-fine:min-h-8';
const creditActionTarget = `h-auto ${creditTarget} max-w-full whitespace-normal [overflow-wrap:anywhere]`;
const peopleLinkTarget =
  'inline-flex max-w-full items-center whitespace-normal [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function admittedCreditProfileTypes(read: Current, handoff: CreditTargetHandoff) {
  const property = read.release.properties[handoff.propertyId];
  const targets = property?.targets ?? [];
  if (
    property?.relation?.group !== 'credit' ||
    JSON.stringify([...targets].sort()) !== JSON.stringify([...handoff.targets].sort())
  )
    return [];
  return read.profiles.filter(
    (profile) =>
      creditIdentityTypes.includes(profile.id as CreditIdentityType) &&
      handoff.admittedTypes.includes(profile.id as CreditIdentityType) &&
      targets.includes(profile.id),
  );
}

function createdIdentity(result: Created): CreatedCreditIdentity | undefined {
  const identity = result.reader.state === 'ready' ? result.reader.identity : undefined;
  if (!identity || !creditIdentityTypes.includes(identity.type as CreditIdentityType)) return undefined;
  return identity as CreatedCreditIdentity;
}

const peopleProfileSurface = 'mx-auto w-full min-w-0 max-w-4xl px-4 py-5 [overflow-wrap:anywhere] sm:px-6 sm:py-8';

function ProfileIntro({
  read,
  locale,
  returnHref,
  correction,
}: {
  read: Current;
  locale: string;
  returnHref?: string;
  correction?: boolean;
}) {
  const o = { locale: locale as never };
  const subject = read.public?.subject;
  const profile = read.profiles.find((entry) => entry.id === subject?.type);
  const work = read.work?.subject;
  const workTitle = definitionText(work?.labels, locale);
  return (
    <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
      {!subject && <p>{m.people_profile_intro({}, o)}</p>}
      {subject && !correction && (
        <>
          <a
            className={peopleLinkTarget + ' min-h-10 underline underline-offset-4'}
            href={
              returnHref ??
              subjectHref({ id: subject.id, label: definitionText(subject.labels, locale).text }, locale).href +
                (subject.type === 'schema:Person' ? '#person-biography' : '')
            }
          >
            {returnHref
              ? m.people_current_visit_return({}, o)
              : subject.type === 'schema:Person'
                ? m.person_reader_return({}, o)
                : m.candidate_view_public({}, o)}
          </a>
          <details className="min-w-0">
            <NativeDisclosureSummary className="min-h-10 cursor-pointer content-center font-medium focus-visible:outline-2 focus-visible:outline-ring">
              {m.people_profile_review_terms({}, o)}
            </NativeDisclosureSummary>
            <dl className="grid min-w-0 gap-4 py-3 sm:grid-cols-2">
              {[
                ...new Set([
                  ...Object.keys(subject.labels),
                  ...Object.keys(subject.descriptions),
                  ...Object.keys(subject.aliases),
                ]),
              ].map((language) => (
                <div key={language} className="min-w-0 space-y-1">
                  <dt className="text-muted-foreground">{language}</dt>
                  {subject.labels[language] && (
                    <dd lang={language} dir="auto" className="font-medium">
                      {subject.labels[language]}
                    </dd>
                  )}
                  {subject.descriptions[language] && (
                    <dd lang={language} dir="auto">
                      {subject.descriptions[language]}
                    </dd>
                  )}
                  {!!subject.aliases[language]?.length && (
                    <dd lang={language} dir="auto">
                      {subject.aliases[language]!.join(' · ')}
                    </dd>
                  )}
                </div>
              ))}
            </dl>
            {profile && <p lang={profile.descriptionLang ?? undefined}>{profile.description}</p>}
            <p className="my-2 text-muted-foreground">{m.people_profile_terms({}, o)}</p>
          </details>
        </>
      )}
      {!correction && (
        <p className="max-w-prose leading-6 text-muted-foreground">{m.people_profile_disclosure({}, o)}</p>
      )}
      {work && (
        <section className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
          <h2 className="font-semibold">{m.people_profile_credit({}, o)}</h2>
          <ContentItemFrame
            as="div"
            data-slot="profile-work-reference"
            className="flex min-w-0 flex-col gap-2 py-3 sm:py-4"
          >
            <ContentItemHeading level={3} className="min-w-0 text-lg leading-snug font-semibold md:text-xl">
              <ContentItemTitleLink
                stretch={false}
                lang={workTitle.lang ?? undefined}
                className={`${peopleLinkTarget} ${creditTarget} underline underline-offset-4`}
                href={subjectHref({ id: work.id, label: workTitle.text }, locale).href}
              >
                {workTitle.text || m.subject_value_unlabelled({}, o)}
              </ContentItemTitleLink>
            </ContentItemHeading>
            <p>{m.people_profile_credit_help({}, o)}</p>
            {read.credits.length ? (
              <a
                className={buttonVariants({ variant: 'outline', className: creditActionTarget + ' self-start' })}
                href={`${subjectHref({ id: work.id, label: workTitle.text }, locale).href}/relation-edit`}
              >
                {m.relation_title({}, o)}
              </a>
            ) : (
              <p role="status">{m.people_profile_no_credit({}, o)}</p>
            )}
            <ResourceDetails
              label={m.profile_work_reference_details({}, o)}
              locale={locale}
              triggerLabel={`${m.people_profile_credit({}, o)} · ${m.profile_work_reference_details({}, o)}`}
            >
              <dl className="grid min-w-0 gap-2 py-2">
                <div className="min-w-0">
                  <dt className="text-muted-foreground">{m.profile_work_reference_subject({}, o)}</dt>
                  <dd className="min-w-0">
                    <code
                      tabIndex={0}
                      className="block max-w-full select-text whitespace-normal [overflow-wrap:anywhere]"
                    >
                      {work.id}
                    </code>
                  </dd>
                </div>
              </dl>
            </ResourceDetails>
          </ContentItemFrame>
        </section>
      )}
    </div>
  );
}

function CurrentVisitReturn({ locale, returnHref }: { locale: string; returnHref?: string }) {
  return returnHref ? (
    <a className={peopleLinkTarget + ' underline'} href={returnHref}>
      {m.people_current_visit_return({}, { locale: locale as never })}
    </a>
  ) : null;
}

/** One guided surface composed from the existing creation, multi-field and exact native review controls. */
export const PeopleProfileEditor = catalogueEditor(PeopleProfileEditorLive);

function PeopleProfileEditorLive({
  id,
  work,
  locale,
  session,
  transport,
  propose,
  review,
  relations,
  onNavigate,
  search,
  creditHandoffToken,
  currentVisit,
  returnHref,
  returnAfterSignIn,
  handoffReader = '',
  handoffReaderLive = () => false,
}: {
  id?: string;
  work?: string;
  locale: string;
  session: Session;
  transport: PeopleTransport;
  propose: FactsTransport['propose'];
  review: (property: string, session?: string) => CandidateTransport;
  search?: EntityPickerSearch;
  relations?: ReactNode;
  onNavigate: (href: string) => void;
  currentVisit?: PeopleCurrentVisitOrigin;
  returnHref?: string;
  returnAfterSignIn?: string;
  creditHandoffToken?: string;
  handoffReader?: string;
  handoffReaderLive?: () => boolean;
}) {
  const lifetime = useEditorLifetime();
  const o = { locale: locale as never };
  const sectionId = useId();
  const currentVisitKey = currentVisit ? JSON.stringify(currentVisit) : '';
  const client = useQueryClient();
  const [creditHandoff, setCreditHandoff] = useState<CreditTargetHandoff>();
  const returningToCreditDraft = useRef(false);
  useEffect(() => {
    if (!creditHandoffToken) {
      setCreditHandoff(undefined);
      return;
    }
    returningToCreditDraft.current = false;
    const handoff = readCreditTargetHandoff(creditHandoffToken);
    if (
      !handoff ||
      handoff.phase !== 'creating' ||
      handoff.workId !== work ||
      handoff.reader !== handoffReader ||
      handoff.context !== candidateContext ||
      !handoffReaderLive()
    ) {
      discardCreditTargetHandoff(creditHandoffToken);
      setCreditHandoff(undefined);
      return;
    }
    setCreditHandoff(handoff);
    return () => {
      if (!returningToCreditDraft.current) discardCreditTargetHandoff(creditHandoffToken);
    };
  }, [creditHandoffToken, handoffReader, handoffReaderLive, work]);
  const correctionHeader = useRef<HTMLDivElement>(null);
  const retryHeading = useRef<HTMLHeadingElement>(null);
  function focusCurrentHeading() {
    const heading = correctionHeader.current?.querySelector('h1') ?? retryHeading.current;
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus();
  }
  const retryButton = useRef<HTMLButtonElement>(null);
  const correctionRetryButton = useRef<HTMLButtonElement>(null);
  const nextRetryOrigin = useRef(0);
  const retryInFlight = useRef(false);
  const [retryOrigin, setRetryOrigin] = useState(0);
  const [retryCompleted, setRetryCompleted] = useState(0);
  const correctionIntent = useRef<CorrectionReloadIntent | undefined>(undefined);
  const correctionScope = JSON.stringify([
    id ?? null,
    work ?? null,
    locale,
    session,
    ...(currentVisit ? [currentVisitKey] : []),
    lifetime.generation,
  ]);
  const correctionScopeRef = useRef(correctionScope);
  const order = useRef<{ scope: string; scalarFirst: boolean } | undefined>(undefined);
  if (correctionScopeRef.current !== correctionScope) {
    correctionScopeRef.current = correctionScope;
    correctionIntent.current = undefined;
  }
  // Retained metadata supports private holders; only an admitted query supplies public authority.
  const retained = useRef<Current | undefined>(undefined);
  function matching(next: PeopleRead): PeopleRead {
    const expectedWork = work ?? retained.current?.work?.subject.id;
    if (id && next.ok) {
      const subject = next.public?.subject;
      const originalType = retained.current?.public?.subject.type;
      if (
        !subject ||
        subject.id !== id ||
        subject.context !== candidateContext ||
        (originalType !== undefined && subject.type !== originalType) ||
        !['schema:Person', 'schema:Organization'].includes(subject.type) ||
        !next.release.types[subject.type] ||
        !next.profiles.some((profile) => profile.id === subject.type) ||
        ((work !== undefined || retained.current !== undefined) && next.work?.subject.id !== expectedWork)
      )
        return { ok: false, reason: 'stale' };
    }
    const anchored = work !== undefined || retained.current !== undefined;
    if (!id && next.ok && (next.public || (anchored && next.work?.subject.id !== expectedWork)))
      return { ok: false, reason: 'stale' };
    return next;
  }
  function recordCreditHandoffCreated(result: Created) {
    const handoff = creditHandoff;
    if (!handoff || !lifetime.active() || !handoffReaderLive()) return;
    const next = recordCreatedCreditIdentity(
      handoff.token,
      handoff.workId,
      handoff.reader,
      result.id,
      createdIdentity(result),
    );
    if (!next) {
      discardCreditTargetHandoff(handoff.token);
      setCreditHandoff(undefined);
      return;
    }
    setCreditHandoff(next);
  }
  function returnToCreditDraft(identity?: CreatedCreditIdentity) {
    const handoff = creditHandoff;
    const workSubject = retained.current?.work?.subject;
    if (
      !handoff ||
      !workSubject ||
      workSubject.id !== handoff.workId ||
      handoff.reader !== handoffReader ||
      (identity && (handoff.identity?.id !== identity.id || !handoff.admittedTypes.includes(identity.type))) ||
      !lifetime.active() ||
      !handoffReaderLive() ||
      !(identity ? beginCreditTargetReturn : cancelCreditTargetCreation)(handoff.token, handoff.workId, handoffReader)
    ) {
      if (handoff) discardCreditTargetHandoff(handoff.token);
      setCreditHandoff(undefined);
      return;
    }
    returningToCreditDraft.current = true;
    const workLabel = definitionText(workSubject.labels, locale).text;
    const href = `${subjectHref({ id: workSubject.id, label: workLabel }, locale).href}/relation-edit?creditHandoff=${encodeURIComponent(handoff.token)}`;
    onNavigate(href);
  }
  const query = useQuery({
    queryKey: [
      ...['people-profile', id ?? 'new', work ?? '', locale],
      ...(currentVisit ? [currentVisitKey] : []),
      lifetime.generation,
    ],
    queryFn: async () => matching(await transport.load()),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: Infinity,
    gcTime: 0,
  });
  const observed = query.data && matching(query.data);
  const [refreshing, setRefreshing] = useState(false);
  const refreshingNow = useRef(false);
  // Commit the pause before I/O so nested holders retire callbacks even for an immediate read.
  useEffect(() => {
    if (!refreshing) return;
    void query.refetch({ cancelRefetch: false }).finally(() => {
      if (!lifetime.active()) {
        correctionIntent.current = undefined;
        return;
      }
      const intent = correctionIntent.current;
      if (intent?.scope === correctionScopeRef.current) intent.completed = true;
      else correctionIntent.current = undefined;
      refreshingNow.current = false;
      setRefreshing(false);
    });
  }, [refreshing]);
  useEffect(() => {
    const cancel = (event: Event) => {
      const intent = correctionIntent.current;
      if (!intent) return;
      if (event.type === 'pointerdown') {
        correctionIntent.current = undefined;
        return;
      }
      if (event.target !== intent.opener && event.target !== document.body && event.target !== document.documentElement)
        correctionIntent.current = undefined;
    };
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('focusin', cancel, true);
    return () => {
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('focusin', cancel, true);
    };
  }, []);
  function reloadCorrection(event: MouseEvent<HTMLButtonElement>) {
    if (!lifetime.active() || refreshingNow.current || query.isFetching) return;
    correctionIntent.current =
      event.detail === 0 && event.currentTarget === document.activeElement && event.currentTarget.isConnected
        ? { opener: event.currentTarget, scope: correctionScopeRef.current, completed: false }
        : undefined;
    refreshingNow.current = true;
    setRefreshing(true);
  }
  const read = query.isError || (id && (query.isFetching || refreshing)) ? undefined : observed;
  const current = !!read?.ok && !query.isFetching;
  if (current && read?.ok) retained.current = read;
  const retryPending = retryOrigin !== 0 && (retryCompleted !== retryOrigin || query.isFetching);
  function retryInitialRead() {
    if (!lifetime.active() || retryInFlight.current || query.isFetching) return;
    const origin = ++nextRetryOrigin.current;
    retryInFlight.current = true;
    setRetryOrigin(origin);
    void query.refetch().finally(() => {
      if (!lifetime.active()) return;
      retryInFlight.current = false;
      setRetryCompleted(origin);
    });
  }
  useEffect(() => {
    if (!retryOrigin || retryCompleted !== retryOrigin || query.isFetching || !lifetime.active()) return;
    if (read?.ok) focusCurrentHeading();
    else retryButton.current?.focus();
    setRetryOrigin((currentOrigin) => (currentOrigin === retryOrigin ? 0 : currentOrigin));
  }, [lifetime, query.dataUpdatedAt, query.errorUpdatedAt, query.isFetching, read?.ok, retryCompleted, retryOrigin]);
  useEffect(() => {
    const intent = correctionIntent.current;
    if (!intent) return;
    if (!lifetime.active() || intent.scope !== correctionScopeRef.current) {
      correctionIntent.current = undefined;
      return;
    }
    if (!intent.completed || refreshing || query.isFetching) return;
    const active = document.activeElement;
    if (intent.opener.isConnected && active === intent.opener) {
      correctionIntent.current = undefined;
      return;
    }
    if (active && active !== document.body && active !== document.documentElement) {
      correctionIntent.current = undefined;
      return;
    }
    correctionIntent.current = undefined;
    if (current && read?.ok) focusCurrentHeading();
    else correctionRetryButton.current?.focus();
  }, [correctionScope, current, lifetime, query.isFetching, read?.ok, refreshing]);
  const guest = session === 'signed-out';
  if (id && (session === 'signed-in' || (guest && current)) && retained.current?.public) {
    const snapshot = retained.current;
    const visible = current;
    const subject = snapshot.public!.subject;
    const title = definitionText(subject.labels, locale);
    const publicHref =
      subjectHref({ id, label: title.text }, locale).href +
      (subject.type === 'schema:Person' ? '#person-biography' : '');
    const profile = snapshot.profiles.find((entry) => entry.id === subject.type);
    const groups = peopleBiographyGroups(snapshot.release, subject.type, locale);
    const availability = correctionProposalAvailability(snapshot.actions);
    const factsRead = {
      ok: true as const,
      public: snapshot.public!,
      release: snapshot.release,
      source: null,
      ...(!guest && snapshot.actions ? { actions: snapshot.actions } : {}),
    };
    // Keep the first reading order during refresh so biography drafts stay mounted.
    if (order.current?.scope !== correctionScope) {
      order.current = {
        scope: correctionScope,
        scalarFirst:
          guest ||
          peopleScalarFields(snapshot.release, subject.type, locale).some(
            (property) => subject.statements[property]?.length,
          ),
      };
    }
    const scalarFirst = order.current.scalarFirst;
    const factsJump = { id: sectionId + '-facts', label: m.facts_title({}, o) };
    const factsTransport: FactsTransport = {
      propose,
      read: async () => {
        const next = matching(await transport.load());
        if (!next.ok) return next;
        if (!next.public) return { ok: false, reason: 'unavailable' };
        return {
          ok: true,
          public: next.public,
          release: next.release,
          source: null,
          ...(!guest && next.actions ? { actions: next.actions } : {}),
        };
      },
    };
    const biographies = !guest && (
      <PeopleBiographyGroups
        read={factsRead}
        locale={locale}
        {...(returnHref ? { returnHref } : {})}
        {...(search ? { search } : {})}
        transport={factsTransport}
        review={review}
      />
    );
    return (
      <div className={peopleProfileSurface}>
        {!visible && (
          <article className="mx-auto w-full min-w-0 max-w-4xl space-y-4 p-4 sm:p-6">
            <ViewHeadingActions label={m.people_profile_title({}, o)} headingClassName="font-sans" />
            {query.isFetching || refreshing ? (
              <p role="status">{m.catalogue_create_loading({}, o)}</p>
            ) : (
              <EditorFailure reason={observed && !observed.ok ? observed.reason : 'unavailable'} locale={locale} />
            )}
            <CurrentVisitReturn locale={locale} {...(returnHref ? { returnHref } : {})} />
            <Button
              ref={correctionRetryButton}
              type="button"
              variant="outline"
              className={peopleActionTarget}
              aria-disabled={query.isFetching || refreshing}
              onClick={reloadCorrection}
            >
              {m.candidate_reload({}, o)}
            </Button>
          </article>
        )}
        <CatalogueCurrentReading
          visible={visible}
          ready={visible}
          revision={`${query.dataUpdatedAt}:${query.errorUpdatedAt}`}
        >
          {visible && (
            <>
              <div ref={correctionHeader} className="space-y-2 pb-2">
                <WorkIdentity
                  summary={snapshot.public?.summary}
                  heading="h1"
                  actions={
                    !guest && (
                      <div data-slot="profile-sections">
                        <WorkSections
                          compact
                          title={m.people_profile_title({}, o)}
                          locale={locale}
                          sections={[
                            ...(scalarFirst ? [factsJump] : []),
                            ...groups.map(({ kind }) => ({
                              id: `people-group-${kind}`,
                              label: groupTitle(kind, locale),
                            })),
                            ...(subject.type === 'schema:Organization'
                              ? [{ id: 'people-group-history', label: m.producer_history_title({}, o) }]
                              : []),
                            ...(!scalarFirst ? [factsJump] : []),
                            ...(relations ? [{ id: sectionId + '-relations', label: m.relation_title({}, o) }] : []),
                          ]}
                        />
                      </div>
                    )
                  }
                  subject={subject}
                  release={snapshot.release}
                  locale={locale}
                  name={m.people_profile_title({}, o)}
                  href={publicHref}
                  help={
                    <>
                      <p>{m.people_profile_disclosure({}, o)}</p>
                      <p>{m.facts_intro({}, o)}</p>
                      <p>{m.people_profile_terms({}, o)}</p>
                      {profile && <p lang={profile.descriptionLang ?? undefined}>{profile.description}</p>}
                    </>
                  }
                >
                  <DefinitionGuideLink
                    locale={locale}
                    address={{
                      type: subject.type,
                      returnTo: subjectHref({ id, label: title.text }, locale).href + '/people',
                    }}
                  />
                  {returnHref && returnHref !== publicHref && (
                    <a className={workLink} href={returnHref}>
                      {m.people_current_visit_return({}, o)}
                    </a>
                  )}
                </WorkIdentity>
                <p className="text-sm text-muted-foreground">{m.correction_global({}, o)}</p>
                {snapshot.work && <ProfileIntro correction read={snapshot} locale={locale} />}
              </div>
            </>
          )}
          {!scalarFirst && biographies}
          <section
            hidden={!visible}
            id={sectionId + '-facts'}
            tabIndex={-1}
            className={profileTarget + ' space-y-3 [&>article]:px-0 [&>article]:pt-0'}
          >
            {visible && (
              <>
                <h2 className="sr-only">{m.facts_title({}, o)}</h2>
                {!guest && availability !== 'allowed' && (
                  <p role="status">
                    {availability === 'denied' ? m.correction_denied({}, o) : m.correction_actions_unavailable({}, o)}
                  </p>
                )}
              </>
            )}
            <SubjectFacts
              key={guest ? 'public' : 'member'}
              guestTarget={
                guest
                  ? profileFieldTarget(
                      returnAfterSignIn ?? subjectHref({ id, label: title.text }, locale).href + '/people',
                    )
                  : undefined
              }
              embedded
              locale={locale}
              initial={factsRead}
              profile={{
                title: m.people_profile_title({}, o),
                intro: m.facts_intro({}, o),
                empty: m.facts_empty({}, o),
                path: 'people',
                properties: (current) => peopleScalarFields(current.release, current.public.subject.type, locale),
              }}
              transport={factsTransport}
              onReload={reloadCorrection}
              review={review}
            />
          </section>
          {scalarFirst && biographies}
          {!guest && relations && (
            <section
              id={sectionId + '-relations'}
              tabIndex={-1}
              className={profileTarget + ' border-t border-border pt-5'}
            >
              {relations}
            </section>
          )}
        </CatalogueCurrentReading>
      </div>
    );
  }
  if (!id && retained.current)
    return (
      <PeopleCreate
        read={retained.current}
        current={current}
        recovering={query.isFetching}
        recovery={
          query.isFetching ? (
            <p role="status">{m.catalogue_create_loading({}, o)}</p>
          ) : (
            <EditorFailure reason={read && !read.ok ? read.reason : 'unavailable'} locale={locale} />
          )
        }
        refresh={async () => {
          const next = await query.refetch();
          if (!lifetime.active()) return { ok: false, reason: 'denied' };
          return next.isError || next.isFetching || !next.data
            ? { ok: false, reason: 'unavailable' }
            : matching(next.data);
        }}
        work={work ?? retained.current.work?.subject.id}
        locale={locale}
        session={session}
        transport={transport}
        onNavigate={onNavigate}
        {...(creditHandoff ? { handoff: creditHandoff } : {})}
        onCreated={recordCreditHandoffCreated}
        onReturnToCreditDraft={returnToCreditDraft}
        returningToCreditDraft={() => returningToCreditDraft.current}
        headingRef={retryHeading}
        intro={
          creditHandoff && retained.current.work ? (
            <div className="space-y-1">
              <p className="font-medium">
                {definitionText(retained.current.work.subject.labels, locale).text} ·{' '}
                {creditHandoff.roleLabel ||
                  (creditHandoff.propertyId === 'schema:contributor'
                    ? m.relation_credit_artist({}, o)
                    : definitionText(retained.current.release.properties[creditHandoff.propertyId]?.labels, locale)
                        .text)}
              </p>
              <p className="text-sm text-muted-foreground">{m.people_profile_review_credit({}, o)}</p>
            </div>
          ) : (
            <ProfileIntro read={retained.current} locale={locale} {...(returnHref ? { returnHref } : {})} />
          )
        }
        admittedProfiles={
          creditHandoff ? admittedCreditProfileTypes(retained.current, creditHandoff) : retained.current.profiles
        }
      />
    );
  if (!read?.ok)
    return (
      <article className="mx-auto w-full min-w-0 max-w-4xl space-y-4 p-4 sm:p-6 [overflow-wrap:anywhere]">
        <ViewHeadingActions label={m.people_profile_title({}, o)} headingClassName="font-sans" />
        {query.isPending || retryPending ? (
          <p role="status">{m.catalogue_create_loading({}, o)}</p>
        ) : (
          <EditorFailure reason={read && !read.ok ? read.reason : 'unavailable'} locale={locale} />
        )}
        <CurrentVisitReturn locale={locale} {...(returnHref ? { returnHref } : {})} />
        {!query.isPending && (
          <Button
            ref={retryButton}
            type="button"
            variant="outline"
            className={peopleActionTarget}
            aria-disabled={retryPending}
            onClick={retryInitialRead}
          >
            {m.catalogue_create_retry({}, o)}
          </Button>
        )}
      </article>
    );
  if (session !== 'signed-in')
    return (
      <article className="mx-auto w-full min-w-0 max-w-4xl space-y-4 p-4 sm:p-6 [overflow-wrap:anywhere]">
        <ViewHeading
          label={m.people_profile_title({}, o)}
          headingClassName="font-sans"
          headingRef={retryHeading}
          headingTabIndex={-1}
        />
        {read.public && (
          <p
            className="text-xl font-medium"
            lang={definitionText(read.public.subject.labels, locale).lang ?? undefined}
          >
            {definitionText(read.public.subject.labels, locale).text || m.subject_value_unlabelled({}, o)}
          </p>
        )}
        <ProfileIntro read={read} locale={locale} {...(returnHref ? { returnHref } : {})} />
        {(!guest || !id) && (
          <p role="status">
            {session === 'signed-out'
              ? m.catalogue_create_signed_out({}, o)
              : session === 'unavailable'
                ? m.catalogue_create_unavailable({}, o)
                : m.catalogue_create_loading({}, o)}
          </p>
        )}
        {session === 'unavailable' && (
          <Button
            type="button"
            variant="outline"
            className={peopleActionTarget}
            onClick={() => void client.invalidateQueries({ queryKey: ['session'] })}
          >
            {m.erasure_retry_session({}, o)}
          </Button>
        )}
        {session === 'signed-out' && !id && (
          <a
            className={peopleLinkTarget + ' underline'}
            href={`/auth/sign-in?return_to=${encodeURIComponent(
              `/${locale}/catalogue/people${work ? `?work=${encodeURIComponent(work)}` : ''}`,
            )}`}
          >
            {m.account_sign_in({}, o)}
          </a>
        )}
      </article>
    );
  return <EditorFailure reason="unavailable" locale={locale} />;
}
