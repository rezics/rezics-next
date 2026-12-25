import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { pageDocumentReferences, pickText } from '@rezics/composition';
import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { defaultReader } from '../../../subject/reader';
import { CandidateValue } from '../../pages/data';
import { PlainLink, spoilerLevel, linkClass, linkColor } from '../../pages/shared';
import { LanguageTag, SpoilerBlur } from '../../pages/values';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import { OverviewContext } from '../../pages/overview-context';
import { peopleCurrentVisitHref } from '../people-current-visit';
import { loadPersonDefinitions } from './actions';
import {
  personEvidenceFits,
  personCrossSourceIdentity,
  personGroups,
  personScalarFields,
  profileFields,
  type PersonDefinitions,
  type PersonGroup,
  type PersonStatement,
} from './model';
import { PeopleFactField } from '../people-facts/field';
import { FactInspectionEntry, PeopleFacts, ProfileFactDetails, useFactVisit } from '../people-facts/visit';
import { ProfileDetailsLink, ProfilePassage } from '../../pages/showcase-people/presentation';
import { peopleOccupationConcept } from '../people-biography';
import { SubjectDetailContext } from '../../pages/reading-overview';
import { OverviewSection } from '../../pages/overview-section';
import { personReaderAnchor, type ProfileReading } from './contract';
import { personCreditOrigin } from './credit-origin';

export { personReaderAnchor };
const control = cn(buttonVariants({ variant: 'link' }), 'ui-control justify-start px-0 text-start', 'underline');
const options = (locale: string) => ({ locale: locale as never });
const title = (kind: 'biography' | 'occupations' | 'languages', locale: string) =>
  kind === 'biography'
    ? m.people_biography_title({}, options(locale))
    : kind === 'occupations'
      ? m.people_occupations_title({}, options(locale))
      : m.people_languages_title({}, options(locale));

export type { ProfileReading } from './contract';
type Reading = ProfileReading;

/** Every item, including a qualifier or citation, needs its own disclosed summary. */
function Value({ part, reading }: { part: PersonStatement | PersonStatement['qualifiers'][number]; reading: Reading }) {
  const { release, public: read, locale, link: Link = PlainLink } = reading;
  const unavailable = <span>{m.candidate_value_unavailable({}, options(locale))}</span>;
  const documentUnavailable = <span>{m.people_biography_unreadable({}, options(locale))}</span>;
  const definition = release.properties[part.property.id];
  if (!definition || definition.datatype !== part.property.data_type) return unavailable;
  if (
    part.property.data_type === 'document' &&
    part.value.type === 'value' &&
    (!('id' in part) || pageDocumentReferences(read.subject, [part.property.id], locale)[0]?.candidate !== part.id)
  )
    return documentUnavailable;
  if (part.value.type === 'value' && part.property.data_type === 'wikibase-item') {
    const id = part.value.content;
    if (typeof id !== 'string' || !Object.hasOwn(read.related, id)) return unavailable;
    const summary = read.related[id];
    if (!summary || !('labels' in summary)) return unavailable;
    const label = pickText(summary.labels ?? {}, locale);
    if (part.property.id === 'wdt:P106' && !peopleOccupationConcept(definition, summary.type ?? ''))
      return (
        <span lang={label.lang ?? undefined}>{label.text || m.subject_value_unlabelled({}, options(locale))}</span>
      );
    return (
      <Link
        className={cn(linkClass, linkColor, 'hover:underline')}
        href={subjectHref({ id, label: label.text }, locale).href}
      >
        <span lang={label.lang ?? undefined}>{label.text || m.subject_value_unlabelled({}, options(locale))}</span>
      </Link>
    );
  }
  const value = (
    <CandidateValue
      snak={part}
      related={read.related}
      subject={read.subject.id}
      documents={reading.documents}
      locale={locale}
      {...(part.property.data_type === 'document' ? { documentUnavailable } : {})}
      link={Link}
    />
  );
  return part.property.data_type === 'document' && 'id' in part ? (
    <ProfilePassage subject={read.subject.id} statement={part} documents={reading.documents} locale={locale}>
      {value}
    </ProfilePassage>
  ) : (
    value
  );
}

function Evidence({ statement, reading }: { statement: PersonStatement; reading: Reading }) {
  const { locale, release } = reading;
  const o = options(locale);
  const label = (id: string) => pickText(release.properties[id]?.labels ?? {}, locale);
  if (!personEvidenceFits(statement)) return <p role="status">{m.candidate_value_unavailable({}, o)}</p>;
  return (
    <>
      {!!statement.qualifiers.length && (
        <section
          className="min-w-0 space-y-2 border-l-2 border-border pl-3 text-sm leading-6 sm:pl-4"
          aria-label={m.correction_qualifiers({}, o)}
        >
          <h5 className="font-medium">{m.correction_qualifiers({}, o)}</h5>
          <dl className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
            {statement.qualifiers.map((part, index) => (
              <div key={index}>
                <dt lang={label(part.property.id).lang ?? undefined} className="text-sm text-muted-foreground">
                  {label(part.property.id).text || m.candidate_value_unavailable({}, o)}
                </dt>
                <dd>
                  <Value part={part} reading={reading} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {!!statement.references.length && (
        <details className="min-w-0">
          <NativeDisclosureSummary className={control}>{m.correction_references({}, o)}</NativeDisclosureSummary>
          <ol className="mt-2 min-w-0 space-y-3 border-l-2 border-border pl-5 text-sm leading-6 [overflow-wrap:anywhere]">
            {statement.references.map((reference, index) => (
              <li key={index}>
                <dl className="space-y-2">
                  {reference.parts.map((part, index) => (
                    <div key={index}>
                      <dt className="text-sm text-muted-foreground" lang={label(part.property.id).lang ?? undefined}>
                        {label(part.property.id).text || m.candidate_value_unavailable({}, o)}
                      </dt>
                      <dd>
                        <Value part={part} reading={reading} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  );
}

export function ProfileFact({ statement, reading }: { statement: PersonStatement; reading: Reading }) {
  const visit = useFactVisit();
  const o = options(reading.locale);
  if (visit?.stale.has(statement.id)) return <p role="status">{m.people_facts_changed({}, o)}</p>;
  const content = statement.value.type === 'value' ? statement.value.content : undefined;
  const language =
    typeof content === 'object' && content && 'language' in content && typeof content.language === 'string'
      ? content.language
      : undefined;
  const sources = visit?.sources !== false;
  const fact = (
    <div className="min-w-0">
      <div data-fact-text className="min-w-0 max-w-prose space-y-3 text-base leading-7 [overflow-wrap:anywhere]">
        <Value part={statement} reading={reading} />
        {language && (sources || language !== reading.locale) && (
          <div className="text-sm leading-6">
            <LanguageTag lang={language} locale={reading.locale} />
          </div>
        )}
        {sources && <Evidence statement={statement} reading={reading} />}
      </div>
      {sources && (
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-5 text-sm text-muted-foreground">
          <FactInspectionEntry statement={statement} reading={reading} />
        </div>
      )}
    </div>
  );
  return spoilerLevel(statement) > (reading.reader ?? defaultReader).spoilerLevel ? (
    <SpoilerBlur
      key={statement.id}
      resetKey={(reading.reader ?? defaultReader).spoilerLevel}
      label={m.subject_spoiler_show({}, o)}
      hideLabel={m.subject_spoiler_hide({}, o)}
      defer
      onOpenChange={(open) => {
        if (!open) visit?.conceal(statement);
      }}
    >
      {fact}
    </SpoilerBlur>
  ) : (
    fact
  );
}

/** Character traits and Person facts share the existing document, qualifier and citation presentation. */
export function ProfileFields({ fields, reading }: { fields: ReturnType<typeof profileFields>; reading: Reading }) {
  return (
    <div className="grid min-w-0 gap-x-8 gap-y-4 sm:grid-cols-2">
      {fields.map((field) => (
        <div
          key={field.id}
          className={reading.release.properties[field.id]?.datatype === 'document' ? 'col-span-full' : 'min-w-0'}
        >
          <PeopleFactField
            field={field}
            reading={reading}
            singleLabel={
              reading.release.properties[field.id]?.datatype === 'document' && field.id === 'schema:abstract'
            }
          />
        </div>
      ))}
    </div>
  );
}

/** Presentation of one current composition read; no Subject, target or document fetches. */
export function PersonReader(reading: Reading) {
  const groups = personGroups(reading.release, reading.public, reading.locale);
  const fields = [
    ...personScalarFields(reading.release, reading.public),
    ...groups.flatMap((group) => group.fields.filter((field) => field.admitted).map((field) => field.id)),
  ];
  return (
    <PeopleFacts reading={reading} fields={fields}>
      <PersonFacts {...reading} />
    </PeopleFacts>
  );
}

function PersonFacts(reading: Reading) {
  const { public: read, release, locale } = reading;
  const overview = useContext(OverviewContext);
  const lead = useContext(SubjectDetailContext);
  const o = options(locale);
  const groups = personGroups(release, read, locale);
  const label = pickText(read.subject.labels, locale).text;
  const href = subjectHref({ id: read.subject.id, label }, locale).href;
  const page = overview?.subject === read.subject.id && overview.locale === locale ? overview : undefined;
  const realm = page?.context?.population.kind === 'realm' ? page.context.population.id : page?.realm;
  const creditOrigin =
    !lead &&
    personCreditOrigin(page?.currentHref, read.subject.id, locale, page?.context?.id ?? read.subject.context, realm);
  const correction = peopleCurrentVisitHref({
    id: read.subject.id,
    label,
    locale,
    context: page?.context?.id ?? read.subject.context,
    definition: `released:${page?.releaseDigest ?? read.subject.release}`,
    ...(realm ? { realm } : {}),
    ...(page?.cacheReader ? { reader: page.cacheReader } : {}),
    ...(page?.currentHref ? { sourceAddress: page.currentHref } : {}),
  });
  const Link = reading.link ?? PlainLink;
  if (!groups.length) return null;
  const primary = groups
    .map((group) => ({
      ...group,
      fields: group.fields
        .filter((field) => (!lead && group.kind === 'biography') || (field.admitted && field.facts.length > 0))
        .slice(0, lead ? 1 : undefined),
    }))
    .filter((group) => (!lead && group.kind === 'biography') || group.fields.length > 0);
  const primaryFields = new Set(primary.flatMap((group) => group.fields.map((field) => field.id)));
  const unsupported = groups.flatMap((group) =>
    group.fields.filter((field) => !field.admitted && !primaryFields.has(field.id)),
  );
  const secondary = groups
    .map((group) => ({
      ...group,
      fields: group.fields.filter(
        (field) =>
          field.admitted &&
          !primaryFields.has(field.id) &&
          (!lead ||
            field.facts.length ||
            read.subject.resolution[field.id] === 'suppressed' ||
            read.subject.resolution[field.id] === 'unresolved'),
      ),
    }))
    .filter((group) => group.fields.length > 0);
  const scalars = profileFields(release, read, personScalarFields(release, read), locale);
  const essential = new Set(['schema:birthDate', 'schema:deathDate', ...(!lead ? ['schema:gender'] : [])]);
  const essentialFields = scalars.filter((field) => field.facts.length > 0 && essential.has(field.id));
  const secondaryFields = scalars.filter((field) => field.facts.length > 0 && !essential.has(field.id));
  const renderScalars = (fields: typeof scalars) => (
    <div className="grid min-w-0 grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
      {fields.map((field) => (
        <div key={field.id} className="min-w-0">
          <PeopleFactField field={field} reading={reading} />
        </div>
      ))}
    </div>
  );
  const renderGroup = (group: PersonGroup) => (
    <section
      key={group.kind}
      className="min-w-0 space-y-2 [overflow-wrap:anywhere]"
      data-slot={`person-reader-${group.kind}`}
    >
      <h3
        className={cn(
          'text-sm font-medium text-muted-foreground',
          lead && group.kind === 'biography' && group.fields.some((field) => field.facts.length) && 'sr-only',
        )}
      >
        {title(group.kind, locale)}
      </h3>
      {!group.fields.length && <p role="status">{m.people_biography_unsupported({}, o)}</p>}
      {group.fields.map((field) =>
        field.admitted ? (
          <PeopleFactField key={field.id} field={field} reading={reading} singleLabel={group.fields.length === 1} />
        ) : (
          <section key={field.id} className="min-w-0 space-y-3" data-slot="people-fact-field">
            <h4 className="font-medium">{field.label.text || m.subject_value_unlabelled({}, o)}</h4>
            <p role="status">{m.people_biography_unsupported({}, o)}</p>
          </section>
        ),
      )}
      {group.more && !lead && (
        <Link className={control} href={`${href}/details`}>
          {m.person_reader_more({}, o)}
        </Link>
      )}
    </section>
  );
  const biography = primary.find((group) => group.kind === 'biography');
  const professions = primary.filter((group) => group.kind !== 'biography');
  const identity = personCrossSourceIdentity(read);
  return (
    <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]" data-slot="person-reader-facts">
      {creditOrigin && (
        <a className={cn(control, 'max-md:min-h-11')} href={creditOrigin}>
          {m.rwcreditorigin_return({}, o)}
        </a>
      )}
      {identity === 'conflicting' && (
        <p role="status" className="max-w-prose text-sm text-muted-foreground">
          {m.person_identity_conflicting({}, o)}
        </p>
      )}
      {biography && <div className="min-w-0 max-w-prose">{renderGroup(biography)}</div>}
      {!!(professions.length || essentialFields.length) && (
        <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-x-5 gap-y-3 lg:grid-cols-3">
          {professions.map(renderGroup)}
          {essentialFields.map((field) => (
            <PeopleFactField key={field.id} field={field} reading={reading} />
          ))}
        </div>
      )}
      <ProfileFactDetails reading={reading}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium">
          <ProfileDetailsLink locale={locale} />
          {!lead && (
            <a
              className={cn(linkClass, linkColor, 'ui-touch-target inline-flex items-center hover:underline')}
              href="#connections"
            >
              {m.showcase_people_credits({}, o)}
            </a>
          )}
          {/* This visit already carries the Realm and one return. A second frame-level via is invalid. */}
          <a className={control} href={correction}>
            {m.person_reader_correct({}, o)}
          </a>
        </div>
        {identity === 'unconfirmed' && (
          <p role="status" className="max-w-prose text-sm text-muted-foreground">
            {m.person_identity_unconfirmed({}, o)}
          </p>
        )}
        {secondary.map(renderGroup)}
        {unsupported.length > 0 && (
          <NativeDisclosure label={m.rw_relations_fields({}, o)}>
            <dl className="space-y-2 text-sm">
              {unsupported.map((field) => (
                <div key={field.id}>
                  <dt className="font-medium">{field.label.text || field.id}</dt>
                  <dd className="text-muted-foreground">{m.people_biography_unsupported({}, o)}</dd>
                </div>
              ))}
            </dl>
          </NativeDisclosure>
        )}
        {secondaryFields.length > 0 && (
          <div className="min-w-0 border-t border-border pt-4">{renderScalars(secondaryFields)}</div>
        )}
      </ProfileFactDetails>
    </div>
  );
}

export type PersonDefinitionsLoader = (locale: string) => Promise<PersonDefinitions | null>;
const loadDefinitions: PersonDefinitionsLoader = (locale) => loadPersonDefinitions({ data: locale });

/** Definitions recovery never retains another source's fields or starts per-row reads. */
export function ProfileDefinitions({
  load = loadDefinitions,
  locale,
  release,
  children,
}: {
  load?: PersonDefinitionsLoader | undefined;
  locale: string;
  release?: PersonDefinitions | undefined;
  children: (release: PersonDefinitions) => ReactNode;
}) {
  const [result, setResult] = useState<{ release: PersonDefinitions | null }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (release) return;
    let current = true;
    setResult(undefined);
    void Promise.resolve()
      .then(() => load(locale))
      .then(
        (release) => {
          if (current) setResult({ release });
        },
        () => {
          if (current) setResult({ release: null });
        },
      );
    return () => {
      current = false;
    };
  }, [load, locale, release, attempt]);
  return release || result?.release ? (
    children((release ?? result!.release)!)
  ) : (
    <div className="flex max-w-prose flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <p role="status" className="min-w-0 text-sm leading-6 text-muted-foreground">
        {result ? m.candidate_value_unavailable({}, options(locale)) : m.candidate_loading({}, options(locale))}
      </p>
      <Button
        variant="outline"
        type="button"
        className="ui-control"
        aria-disabled={!result}
        onClick={() => {
          if (result) {
            setResult(undefined);
            setAttempt((value) => value + 1);
          }
        }}
      >
        {m.catalogue_create_retry({}, options(locale))}
      </Button>
    </div>
  );
}

/** A fresh page observation is required after authority, locale or source retirement. */
export function PersonOverview({
  source,
  viewer,
  load = loadDefinitions,
  release,
  ...reading
}: Omit<Reading, 'release'> & {
  source: object;
  viewer: string | null;
  load?: PersonDefinitionsLoader | undefined;
  release?: PersonDefinitions | undefined;
}) {
  const lifetime = useSubjectCommunityReading({
    source,
    reader: viewer,
    spoiler: reading.reader?.spoilerLevel,
    suitability: reading.reader?.suitability,
    descriptor: JSON.stringify([
      reading.public.subject.id,
      reading.public.subject.type,
      reading.public.subject.context,
      reading.locale,
    ]),
  });
  const lead = useContext(SubjectDetailContext);
  const heading = useRef<HTMLHeadingElement>(null);
  const focused = useRef<EventTarget | null>(null);
  useLayoutEffect(() => {
    if (focused.current instanceof Element && !focused.current.isConnected && document.activeElement === document.body)
      heading.current?.focus();
  }, [lifetime.key, lifetime.available]);
  return (
    <OverviewSection
      data-slot="person-reader"
      headingId={personReaderAnchor}
      className={lead ? '[&>[data-slot=subject-section-heading]]:sr-only' : undefined}
      headingProps={{ ref: heading, tabIndex: -1 }}
      title={m.person_reader_title({}, options(reading.locale))}
      onFocusCapture={(event) => {
        focused.current = event.target;
      }}
    >
      {lifetime.available ? (
        <ProfileDefinitions key={lifetime.key} locale={reading.locale} load={load} release={release}>
          {(definitions) => <PersonReader {...reading} release={definitions} />}
        </ProfileDefinitions>
      ) : (
        <p role="status">{m.candidate_value_unavailable({}, options(reading.locale))}</p>
      )}
    </OverviewSection>
  );
}
