import { ArrowLeft } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import {
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { CoverCard } from '@rezics/ui/cover-card';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import type { SubjectRead } from '@rezics/client';
import { releaseDigest, type Release } from '@rezics/definitions';
import { PAGE_GLOBAL_CONTEXT, pickText } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import { fieldLabel, pageText, PlainLink, spoilerLevel, type PageLink, type Related, type Stmt } from '../pages/shared';
import { coverSrc } from '../../media/cover-src';
import { SubjectListPreview } from '../pages/subject-list-preview';
import { OverviewSection, OverviewSectionCount } from '../pages/overview-section';
import { FactRow, FactRows, FactValue } from '../pages/fact-rows';
import { AssertionName, AssertionReading, currentFieldLabel, statementNumber } from './assertion-reading';
import { CorrectionContext } from './correction-context';
import { ScreenProfileEntry } from './screen-profile-entry';
import { catalogueEntries } from './catalogue-entry';
import { isScreenType } from './contract/media-types';
import { screenReaderVisit, type ScreenReaderVisit } from './screen-profile';
import { screenGroupLabel } from './screen-profile-fields';
import type { ScreenGroup } from './screen-profile';
import { browserObservation } from '../../session';
import { ScreenReadingApplicationContext, useScreenReadingApplication } from './screen-reading-application';
import type { ScreenPageValueProps } from './screen-reading-port';
import { loadScreenProfileFactsForReader, loadScreenProfileForReader } from './screen-episode-reader/actions';
import {
  screenEpisodeCursorIntent,
  screenEpisodeReadingAddress,
  screenEpisodeReturn,
  screenParentWindow,
  type ScreenEpisodeOrigin,
} from './screen-episode-reader/navigation';
import { CataloguePartEditor } from './catalogue-part-editor';
import { ScreenPartEntry } from './work-parts-entry';
import { ScreenEpisodeList } from './screen-episode-reader/view';
import { ScreenParentNavigation, useEpisodePages } from './screen-episode-reader/nearby';
import { screenParent } from './screen-episode-reader/parent';
import type { ScreenEpisodeRead, ScreenProfileReaderLoad } from './screen-episode-reader/read';
import { useScreenEpisodeVisit, type ScreenEpisodeVisit } from './screen-episode-reader/visit/owner';
import { ProfileBoundNotes, ProfileSourceList } from './music-reader-view';
import type { ProfileBound } from '../pages/page-model';
import type { ProfileField, ProfileReaderState } from './music-reader';
import {
  screenCurrentEntryId,
  screenCurrentInspectionId,
  screenCurrentReturnValue,
  screenCurrentSourceAddress,
  screenCurrentVisitAvailable,
  type ScreenCurrentOccurrence,
  type ScreenCurrentReturn,
  type ScreenCurrentVisit,
} from './screen-current-visit';

import { projectSubjectGallery } from './subject-gallery/model';
import { galleryCopy } from './subject-gallery/copy';
import { galleryItemHref, SubjectGallery } from './subject-gallery/view';
import { sumCounts } from '../count';
import { CAST_PROPERTIES } from '../../subject/cast';
import { relationPreviewCount } from '../pages/subject-relations-preview';
import { defaultReader } from '../../subject/reader';
import { workQuantity } from '../pages/work-quantity';
import { useWorkPublicationStatements } from '../pages/overview-context';
import { ScreenFactRows } from './screen-overview-presentation';

const castPreviewLimit = 6;
const castProperties = new Set<string>(CAST_PROPERTIES);
const creditPreviewLimit = 3;
const principalRoles = ['wdt:P58', 'schema:productionCompany', 'schema:musicBy', 'schema:producer'];
const detailPreviewLimit = 6;
const detailProperties = [
  'schema:isPartOf',
  'schema:episodeNumber',
  'schema:duration',
  'schema:numberOfEpisodes',
  'schema:datePublished',
  'schema:startDate',
  'schema:endDate',
  'schema:inLanguage',
  'wdt:P7937',
  'schema:url',
];
const creditRoleProperties = new Set(['wdt:P1932', 'wdt:P3831', 'wdt:P453', 'wdt:P518', 'schema:inLanguage']);

type ScreenOverviewDestinations = {
  creditsHref?: string | undefined;
  detailsHref?: string | undefined;
  galleryHref?: string | undefined;
  charactersHref?: string | undefined;
  characterPreview?: ReactNode;
  sourcesHref?: string | undefined;
  afterEpisodes?: ReactNode;
};

const actionClass = 'ui-control';

function options(locale: string) {
  return { locale: locale as never };
}

function screenStateCopy(state: ProfileReaderState, locale: string) {
  const o = options(locale);
  if (state === 'loading') return m.candidate_loading({}, o);
  if (state === 'denied') return m.screen_reader_denied({}, o);
  if (state === 'stale') return m.screen_reader_stale({}, o);
  if (state === 'empty') return m.screen_reader_empty({}, o);
  return m.screen_reader_unavailable({}, o);
}

function titles(id: string, locale: string) {
  return ['dates', 'amounts', 'credits', 'parts', 'classification', 'text', 'authored'].includes(id)
    ? screenGroupLabel(id as ScreenGroup, locale)
    : id;
}

function statementOf(read: SubjectRead, occurrence: ScreenCurrentOccurrence): Stmt | undefined {
  if (occurrence.holder !== read.subject.id) return undefined;
  const statements = read.subject.statements[occurrence.property];
  return Array.isArray(statements)
    ? (statements.find(
        (statement) => statement.id === occurrence.statement && statement.property.id === occurrence.property,
      ) as Stmt | undefined)
    : undefined;
}

function ScreenPart({
  part,
  read,
  locale,
  link,
}: {
  part: ScreenPageValueProps['snak'];
  read: SubjectRead;
  locale: string;
  link?: PageLink | undefined;
}) {
  const { PageValue } = useScreenReadingApplication();
  if (part.property.data_type === 'wikibase-item' && part.value.type === 'value') {
    const target = part.value.content;
    if (typeof target !== 'string' || !Object.hasOwn(read.related, target) || !read.related[target])
      return <span>{m.subject_relation_unavailable({}, options(locale))}</span>;
  }
  return (
    <PageValue
      snak={part}
      related={read.related}
      subject={read.subject.id}
      documents={'documents' in read ? read.documents : undefined}
      locale={locale}
      {...(link ? { link } : {})}
    />
  );
}

function ScreenOccurrence({
  statement,
  property,
  read,
  release,
  locale,
  readerSpoilerLevel,
  visit,
  selected = false,
  inline = false,
  suitability = 'blur',
  link,
  identity,
}: {
  statement: Stmt;
  property: string;
  read: SubjectRead;
  release: Release;
  locale: string;
  readerSpoilerLevel: number;
  visit?: ScreenCurrentVisit;
  selected?: boolean;
  inline?: boolean;
  suitability?: 'blur' | 'show';
  link?: PageLink | undefined;
  identity: string;
}) {
  const { SpoilerBlur, subjectHref } = useScreenReadingApplication();
  const o = options(locale);
  const number = visit ? statementNumber(read, statement) : undefined;
  const target = statement.value.type === 'value' ? statement.value.content : undefined;
  const person: Related[string] | undefined =
    inline && typeof target === 'string' && Object.hasOwn(read.related, target) ? read.related[target] : undefined;
  const name = pageText(person?.labels, locale);
  const roles = inline
    ? statement.qualifiers.filter(
        (part) =>
          creditRoleProperties.has(part.property.id) &&
          !(
            part.property.id === 'wdt:P1932' &&
            part.value.type === 'value' &&
            typeof part.value.content === 'string' &&
            part.value.content.trim().normalize() === name.text.trim().normalize()
          ) &&
          release.properties[property]?.qualifiers?.includes(part.property.id) &&
          (part.property.data_type !== 'wikibase-item' ||
            (typeof part.value.content === 'string' && Object.hasOwn(read.related, part.value.content))),
      )
    : [];
  const roleList = roles.length ? (
    <ul role="list" className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
      {roles.map((part, index) => (
        <li key={index} className="min-w-0 max-w-full wrap-anywhere">
          <ScreenPart part={part} read={read} locale={locale} link={link} />
        </li>
      ))}
    </ul>
  ) : null;
  const performerId =
    castProperties.has(property) && typeof target === 'string' && person && name.text
      ? (person.redirect ?? target)
      : undefined;
  const content =
    inline && !visit ? (
      <div className="min-w-0 space-y-1 wrap-anywhere">
        {performerId && person ? (
          <CoverCard
            title={name.text}
            {...(name.lang ? { titleLang: name.lang } : {})}
            href={subjectHref({ id: performerId, label: name.text }, locale).href}
            link={link ?? PlainLink}
            density="small"
            creditAvatar="person"
            cover={{
              subject: { id: performerId, title: name.text, types: person.types ?? (person.type ? [person.type] : []) },
              cover: person.cover ?? null,
              src: coverSrc,
              suitability,
              labels: {
                reveal: m.subject_cover_reveal({}, o),
                withheld: m.subject_cover_withheld({}, o),
                credit: m.subject_cover_credit({}, o),
                via: m.subject_cover_via({}, o),
              },
            }}
            essentialCredit={<>{roleList}</>}
          />
        ) : (
          <>
            {workQuantity(statement, locale) || <ScreenPart part={statement} read={read} locale={locale} link={link} />}
            {roleList}
          </>
        )}
      </div>
    ) : (
      <AssertionReading
        statement={statement}
        read={read}
        release={release}
        locale={locale}
        number={number}
        selected={selected}
        value={(part) => <ScreenPart part={part} read={read} locale={locale} link={link} />}
        action={
          visit && (
            <ScreenProfileEntry
              id={read.subject.id}
              label={pickText(read.subject.labels, locale).text}
              locale={locale}
              inspect={currentFieldLabel(read, release, property, locale).text}
              inspectNumber={number}
              selected={selected}
              quiet={inline}
              visit={{ ...visit, occurrence: { holder: read.subject.id, property, statement: statement.id } }}
            />
          )
        }
      />
    );
  return spoilerLevel(statement) > readerSpoilerLevel ? (
    <SpoilerBlur
      key={`${identity}:${statement.id}`}
      allowRehide={!inline || !!visit}
      resetKey={readerSpoilerLevel}
      label={m.subject_spoiler_show({}, o)}
      hideLabel={m.subject_spoiler_hide({}, o)}
      defer
    >
      {content}
    </SpoilerBlur>
  ) : (
    content
  );
}

function ScreenCurrentEvidence({
  publicRead,
  release,
  inspection,
  locale,
  readerSpoilerLevel,
}: {
  publicRead: SubjectRead;
  release: Release;
  inspection: ScreenCurrentOccurrence;
  locale: string;
  readerSpoilerLevel: number;
}) {
  const occurrence = statementOf(publicRead, inspection);
  if (!occurrence || spoilerLevel(occurrence) > readerSpoilerLevel)
    return <p role="status">{m.screen_visit_occurrence_missing({}, options(locale))}</p>;
  return (
    <section
      data-slot="screen-current-evidence"
      data-screen-current-evidence="selected"
      id={screenCurrentInspectionId(occurrence.id)}
      tabIndex={-1}
      className="min-w-0 scroll-mt-24 space-y-2 border-s-2 border-primary ps-4 wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
    >
      <ContentItemHeading level={3} className="text-base font-medium">
        <AssertionName read={publicRead} release={release} locale={locale} statement={occurrence} />
      </ContentItemHeading>
      <AssertionReading
        inspect
        statement={occurrence}
        read={publicRead}
        release={release}
        locale={locale}
        value={(part) => <ScreenPart part={part} read={publicRead} locale={locale} />}
      />
    </section>
  );
}

type ScreenFieldReading = { field: ProfileField; statements: Stmt[] };

function screenFieldReading(publicRead: SubjectRead, field: ProfileField): ScreenFieldReading {
  return {
    field,
    statements: field.values.flatMap((value) => {
      const statement = statementOf(publicRead, {
        holder: publicRead.subject.id,
        property: field.property,
        statement: value.id,
      });
      return statement ? [statement] : [];
    }),
  };
}

/** Keep exact correction links available without putting an inspector beside every public credit. */
function ScreenFactSources({
  fields,
  locale,
  subject,
  render,
  children,
}: {
  fields: ScreenFieldReading[];
  locale: string;
  subject: string;
  render: (field: ProfileField, statement: Stmt) => ReactNode;
  children: ReactNode;
}) {
  const [property, setProperty] = useState<string>();
  const selected = fields.find(({ field }) => field.property === property) ?? fields[0];
  const o = options(locale);
  return (
    <details className="min-w-0 text-sm">
      <NativeDisclosureSummary
        id={screenCurrentEntryId(subject)}
        className="cursor-pointer text-muted-foreground underline-offset-4 hover:underline"
      >
        {m.sources_selected({}, o)}
      </NativeDisclosureSummary>
      <div className="min-w-0 space-y-3 py-3">
        {selected && (
          <>
            <ChoiceField
              className="sm:max-w-sm"
              aria-label={m.sources_by_fact({}, o)}
              value={selected.field.property}
              onValueChange={setProperty}
              items={fields.map(({ field }) => ({
                value: field.property,
                lang: field.label.lang ?? undefined,
                label: fieldLabel({ text: field.label.text, lang: field.label.lang ?? undefined }, locale).text,
              }))}
            />
            <ul role="list" className="grid min-w-0 gap-3">
              {selected.statements.map((statement) => (
                <li key={statement.id}>{render(selected.field, statement)}</li>
              ))}
            </ul>
          </>
        )}
        {children}
      </div>
    </details>
  );
}

function ScreenGalleryPreview({
  read,
  release,
  locale,
  spoilerLevel,
  suitability,
  href,
  link,
}: {
  read: SubjectRead;
  release: Release;
  locale: string;
  spoilerLevel: number;
  suitability: 'blur' | 'show';
  href?: string | undefined;
  link: PageLink;
}) {
  const props = {
    subject: read.subject,
    related: read.related,
    definitions: release,
    locale,
    reader: { ...defaultReader, spoilerLevel: spoilerLevel as typeof defaultReader.spoilerLevel, suitability },
  };
  const entries = projectSubjectGallery(props);
  if (!entries.length) return null;
  const messages = galleryCopy(locale);
  return (
    <SubjectGallery
      {...props}
      messages={messages}
      previewSelectedImage
      section={(id, gallery) => (
        <OverviewSection
          data-slot="screen-gallery-preview"
          headingId="screen-gallery-preview-title"
          title={messages.label}
          count={<OverviewSectionCount count={{ value: entries.length, relation: 'exact' }} locale={locale} />}
          href={href ? galleryItemHref(href, id) : undefined}
          link={link}
        >
          {gallery}
        </OverviewSection>
      )}
    />
  );
}

export function ScreenProfileReader({
  locale,
  compact = false,
  contentsHref,
  creditsHref,
  detailsHref,
  galleryHref,
  charactersHref,
  characterPreview,
  sourcesHref,
  afterEpisodes,
  release,
  public: publicRead,
  bounds,
  reason,
  loading,
  onRetry,
  link = PlainLink,
  episodeRead,
  nearby,
  sequenceScope,
  paging,
  episodeLoading = false,
  onEpisodeRetry,
  episodeOrigin,
  readerSpoilerLevel = 0,
  suitability = 'blur',
  episodeVisitKey,
  episodeVisit,
  currentVisit,
  inspection,
  unsupportedCorrection = false,
  globalHref,
  returnHref,
  visitIdentity = '',
  returnNotice = false,
}: {
  locale: string;
  compact?: boolean;
  contentsHref?: string | undefined;
  release?: Release;
  public?: SubjectRead | null;
  bounds?: readonly ProfileBound[];
  reason?: Exclude<ProfileReaderState, 'ready' | 'empty'>;
  loading?: boolean;
  onRetry?: () => void;
  link?: PageLink;
  episodeRead?: ScreenEpisodeRead;
  nearby?: ScreenProfileReaderLoad['nearby'];
  sequenceScope?: string;
  paging?: ReturnType<typeof useEpisodePages>;
  episodeLoading?: boolean;
  onEpisodeRetry?: () => void;
  episodeOrigin?: ScreenEpisodeOrigin;
  readerSpoilerLevel?: number;
  suitability?: 'blur' | 'show';
  episodeVisitKey?: string;
  episodeVisit?: ScreenEpisodeVisit;
  currentVisit?: ScreenCurrentVisit;
  inspection?: ScreenCurrentOccurrence;
  unsupportedCorrection?: boolean;
  globalHref?: string | undefined;
  returnHref?: string | undefined;
  visitIdentity?: string;
  returnNotice?: boolean;
} & ScreenOverviewDestinations) {
  const Link = link;
  const publication = useWorkPublicationStatements(publicRead?.subject);
  const creditHref = useContext(ScreenReadingApplicationContext)?.creditHref;
  const visit: ScreenReaderVisit = screenReaderVisit({
    locale,
    ...(publicRead !== undefined ? { public: publicRead } : {}),
    ...(release ? { release } : {}),
    ...(bounds ? { bounds } : {}),
    ...(reason ? { reason } : {}),
    ...(loading ? { loading } : {}),
    ...(publicRead?.subject.type ? { type: publicRead.subject.type } : {}),
  });
  const o = options(locale);
  if (publicRead && !isScreenType(publicRead.subject.type) && visit.state === 'invalid') return null;
  const groups = publicRead
    ? visit.groups.map(({ id, fields }) => ({
        id,
        fields: fields.map((field) => screenFieldReading(publicRead, field)),
      }))
    : [];
  const fields = groups.flatMap((group) => group.fields);
  const credits = groups.find(({ id }) => id === 'credits')?.fields ?? [];
  const castFields = credits.filter(({ field }) => castProperties.has(field.property));
  const castCount = publicRead
    ? sumCounts(castFields.map(({ field }) => relationPreviewCount(publicRead.subject, field.property)))
    : undefined;
  const cast = castFields.flatMap(({ field, statements }) =>
    statements.flatMap((statement) => {
      const target = statement.value.content;
      if (
        !publicRead ||
        statement.rank === 'deprecated' ||
        statement.value.type !== 'value' ||
        typeof target !== 'string' ||
        !Object.hasOwn(publicRead.related, target) ||
        !pageText(publicRead.related[target]?.labels, locale).text
      )
        return [];
      return [{ field, statement }];
    }),
  );
  // The routed header already identifies the directors. Keep them in standalone readings.
  const crew = credits
    .filter(({ field }) => !castProperties.has(field.property))
    .map(({ field, statements }) =>
      !creditsHref || field.property !== 'schema:director'
        ? { field, statements }
        : {
            field,
            statements: statements.filter(
              (statement) =>
                statement.value.type !== 'value' ||
                statement.property.data_type !== 'wikibase-item' ||
                spoilerLevel(statement) > readerSpoilerLevel,
            ),
          },
    );
  const creditOrder = [
    ...principalRoles.flatMap((role) => crew.filter(({ field }) => field.property === role)),
    ...crew.filter(({ field }) => !principalRoles.includes(field.property)),
  ];
  const metadata = detailProperties.flatMap((property) => fields.filter(({ field }) => field.property === property));

  function occurrence(field: ProfileField, statement: Stmt, inline = false, evidence = false) {
    if (!publicRead || !release) return null;
    return (
      <ScreenOccurrence
        key={statement.id}
        statement={statement}
        property={field.property}
        read={publicRead}
        release={release}
        locale={locale}
        readerSpoilerLevel={readerSpoilerLevel}
        suitability={suitability}
        {...((!compact || evidence) && currentVisit ? { visit: currentVisit } : {})}
        selected={
          inspection?.holder === publicRead.subject.id &&
          inspection.property === field.property &&
          inspection.statement === statement.id
        }
        identity={visitIdentity}
        inline={inline}
        link={link}
      />
    );
  }

  function factRows(fields: ScreenFieldReading[]) {
    return fields.flatMap(({ field, statements }) => {
      const group = release?.properties[field.property]?.relation?.group;
      const creditsDestination =
        creditsHref && principalRoles.includes(field.property) && creditHref
          ? creditHref(creditsHref, field.property)
          : creditsHref;
      const href = group === 'appearance' ? charactersHref : group === 'credit' ? creditsDestination : undefined;
      const values = statements.filter((statement) => {
        if (statement.rank === 'deprecated' || publication?.has(statement.id)) return false;
        const { content } = statement.value;
        return (
          statement.property.data_type !== 'wikibase-item' ||
          statement.value.type !== 'value' ||
          (publicRead &&
            typeof content === 'string' &&
            Object.hasOwn(publicRead.related, content) &&
            !!pageText(publicRead.related[content]?.labels, locale).text)
        );
      });
      if (!values.length || field.label.text === field.property) return [];
      return [
        {
          field,
          href,
          value: (
            <ul role="list" className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
              {values.slice(0, href ? creditPreviewLimit : undefined).map((statement) => (
                <li key={statement.id} className="min-w-0 max-w-full">
                  {occurrence(field, statement, true)}
                </li>
              ))}
            </ul>
          ),
        },
      ];
    });
  }

  const castRoles = castFields.filter(
    ({ field }) =>
      field.label.text &&
      field.label.text !== field.property &&
      cast.some((entry) => entry.field === field && spoilerLevel(entry.statement) <= readerSpoilerLevel),
  );
  const realm = new URLSearchParams(episodeOrigin?.searchStr).get('realm') ?? undefined;
  const partIdentity =
    compact && publicRead
      ? {
          id: publicRead.subject.id,
          type: publicRead.subject.type,
          label: pickText(publicRead.subject.labels, locale).text,
          context: publicRead.subject.context,
          realm,
          locale,
        }
      : undefined;
  const from =
    episodeVisit?.returnHref && episodeVisit.returnMembershipId
      ? { href: episodeVisit.returnHref, membershipId: episodeVisit.returnMembershipId }
      : undefined;
  const parentWindow = episodeOrigin && screenParentWindow(episodeOrigin, locale, from);
  const parent =
    compact && episodeOrigin && publicRead && release && (!from || parentWindow)
      ? screenParent(publicRead, release, locale, parentWindow)
      : undefined;
  const back =
    (visit.type === 'schema:TVSeason' || visit.type === 'schema:Episode') && episodeVisit && from ? (
      <span
        className="min-w-0"
        onClickCapture={(event) =>
          episodeVisit.onReturnNavigate(from.href, from.membershipId, event as unknown as MouseEvent<HTMLAnchorElement>)
        }
      >
        <Link
          href={from.href}
          className="ui-touch-target inline-flex items-center text-sm font-medium underline-offset-4 hover:underline wrap-anywhere"
        >
          {m.screen_episode_reader_return({}, o)}
        </Link>
      </span>
    ) : null;
  const facts = factRows(
    parent
      ? metadata.map(({ field, statements }) => ({
          field,
          statements: statements.filter(
            (statement) =>
              statement.id !== parent.membershipId &&
              !(
                field.property === 'schema:episodeNumber' &&
                parent.position &&
                statement.value.type === 'value' &&
                statement.value.content === parent.position
              ),
          ),
        }))
      : metadata,
  );
  const principalCredits = factRows(creditOrder);
  const evidenceFields = fields.filter(
    ({ field, statements }) =>
      statements.length > 0 &&
      field.label.text !== field.property &&
      !['rezics:galleryImage', 'rezics:galleryVideo', 'rezics:galleryArtwork'].includes(field.property) &&
      release?.properties[field.property]?.datatype !== 'document',
  );
  function fullGroup(group: (typeof groups)[number]) {
    return (
      <section key={group.id} data-slot={`profile-group-${group.id}`} className="min-w-0 space-y-3">
        <ContentItemHeading level={3} className="text-lg font-semibold">
          {titles(group.id, locale)}
        </ContentItemHeading>
        <FactRows>
          {group.fields.map(({ field, statements }) => {
            const name = fieldLabel({ text: field.label.text, lang: field.label.lang ?? undefined }, locale);
            return (
              <FactRow key={field.property} label={name.text || field.property} labelLang={name.lang}>
                <FactValue className="divide-y divide-border/70">
                  {statements.map((statement) => (
                    <div className="min-w-0 py-2 first:pt-0 last:pb-0" key={statement.id}>
                      {occurrence(field, statement)}
                    </div>
                  ))}
                </FactValue>
              </FactRow>
            );
          })}
        </FactRows>
      </section>
    );
  }

  return (
    <article
      data-slot="screen-profile-reader"
      className={
        unsupportedCorrection
          ? 'mx-auto w-full max-w-4xl min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-8 [overflow-wrap:anywhere]'
          : compact
            ? 'min-w-0 space-y-8 sm:space-y-10'
            : 'min-w-0 space-y-6'
      }
    >
      <header className={compact && !returnHref ? 'contents' : 'min-w-0 space-y-2'}>
        {unsupportedCorrection && publicRead && (
          <h1
            className="min-w-0 text-2xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-3xl"
            lang={pickText(publicRead.subject.labels, locale).lang ?? undefined}
          >
            {pickText(publicRead.subject.labels, locale).text || m.subject_value_unlabelled({}, o)}
          </h1>
        )}
        {visit.grain.text ? (
          <ContentItemHeading
            id="screen-profile-reader-heading"
            tabIndex={-1}
            level={2}
            className={compact ? 'sr-only' : 'text-xl font-semibold'}
          >
            <span lang={visit.grain.lang ?? undefined}>{visit.grain.text}</span>
          </ContentItemHeading>
        ) : null}
        {!compact && visit.description ? (
          <p className="text-muted-foreground" lang={visit.description.lang ?? undefined}>
            {visit.description.text}
          </p>
        ) : null}
        {returnHref ? (
          <a
            className={`${buttonVariants({ variant: 'link' })} ${actionClass} max-w-full px-0 whitespace-normal text-start`}
            href={returnHref}
          >
            <ArrowLeft aria-hidden className="rtl:rotate-180" />
            {m.screen_visit_return({}, o)}
          </a>
        ) : null}
      </header>
      {!compact && unsupportedCorrection && (
        <section className="min-w-0 space-y-3" data-slot="screen-correction-unsupported">
          <p role="status" className="max-w-prose">
            {m.screen_visit_unsupported({}, o)}
          </p>
          {currentVisit && (
            <CorrectionContext
              locale={locale}
              context={currentVisit.context}
              realm={currentVisit.realm}
              source={currentVisit}
            />
          )}
          {globalHref ? (
            <a
              className={`${buttonVariants({ variant: 'outline' })} ${actionClass} max-w-full whitespace-normal`}
              href={globalHref}
            >
              {m.screen_visit_global({}, o)}
            </a>
          ) : null}
        </section>
      )}
      {returnNotice ? (
        <p role="status">{m.screen_visit_occurrence_missing({}, o)}</p>
      ) : publicRead && release && inspection && visit.state === 'ready' ? (
        <ScreenCurrentEvidence
          publicRead={publicRead}
          release={release}
          inspection={inspection}
          locale={locale}
          readerSpoilerLevel={readerSpoilerLevel}
        />
      ) : null}
      {parent && publicRead && episodeOrigin ? (
        <ScreenParentNavigation
          key={JSON.stringify([sequenceScope, parent.id])}
          subject={publicRead.subject}
          discussion={visit.type === 'schema:Episode' && afterEpisodes}
          suitability={suitability}
          parent={parent}
          origin={episodeOrigin}
          returnHref={from?.href}
          back={back}
          nearby={nearby}
          paging={paging}
          pending={episodeLoading}
          retry={onEpisodeRetry}
          locale={locale}
          readerSpoilerLevel={readerSpoilerLevel}
          link={link}
        />
      ) : (
        back
      )}
      {!parent && partIdentity && (visit.type === 'schema:TVSeason' || visit.type === 'schema:Episode') && (
        <CataloguePartEditor {...partIdentity} />
      )}
      {visit.state !== 'ready' && visit.state !== 'empty' && !(nearby && visit.state === 'loading') ? (
        <p role={visit.state === 'loading' ? 'status' : 'alert'}>{screenStateCopy(visit.state, locale)}</p>
      ) : null}
      {!compact && visit.state === 'empty' ? <p role="status">{screenStateCopy('empty', locale)}</p> : null}
      {onRetry && visit.state !== 'ready' && visit.state !== 'loading' && (!compact || visit.state !== 'empty') ? (
        <Button type="button" variant="outline" className={actionClass} onClick={onRetry}>
          {m.catalogue_create_retry({}, o)}
        </Button>
      ) : null}
      {publicRead &&
      (visit.type === 'schema:TVSeries' || visit.type === 'schema:TVSeason') &&
      !visit.unpublished.episodes ? (
        <ScreenEpisodeList
          compact={compact}
          locale={locale}
          contentsHref={contentsHref}
          parentType={visit.type}
          contribution={partIdentity && <ScreenPartEntry {...partIdentity} />}
          {...(release ? { release } : {})}
          {...(episodeRead ? { read: episodeRead } : {})}
          loading={episodeLoading}
          {...(onEpisodeRetry ? { retry: onEpisodeRetry } : {})}
          {...(episodeVisit ? { visit: episodeVisit } : {})}
          origin={episodeOrigin ?? { pathname: '', searchStr: '' }}
          readerSpoilerLevel={readerSpoilerLevel}
          suitability={suitability}
          {...(episodeVisitKey ? { visitKey: episodeVisitKey } : {})}
          link={link}
        />
      ) : null}
      {compact && !parent && visit.type === 'schema:Episode' && afterEpisodes}
      {compact && characterPreview}
      {publicRead && release && visit.state === 'ready' ? (
        <>
          {compact ? (
            <>
              {cast.length > 0 && (
                <OverviewSection
                  data-slot="profile-group-cast"
                  headingId="screen-cast-title"
                  title={m.subject_cast({}, o)}
                  count={<OverviewSectionCount count={castCount} locale={locale} />}
                  href={creditsHref}
                  link={link}
                  action={
                    creditsHref &&
                    creditHref &&
                    castRoles.length > 0 && (
                      <div className="flex min-w-0 flex-wrap gap-x-4">
                        {castRoles.map(({ field }) => (
                          <Link
                            key={field.property}
                            href={creditHref(creditsHref, field.property)}
                            className="ui-touch-target inline-flex items-center text-sm font-medium underline-offset-4 hover:underline wrap-anywhere"
                            lang={field.label.lang ?? undefined}
                          >
                            {fieldLabel({ text: field.label.text, lang: field.label.lang ?? undefined }, locale).text}
                          </Link>
                        ))}
                      </div>
                    )
                  }
                >
                  <SubjectListPreview
                    key={visitIdentity}
                    locale={locale}
                    label={m.subject_cast({}, o)}
                    count={creditsHref ? Math.min(cast.length, castPreviewLimit) : cast.length}
                    limit={castPreviewLimit}
                    fullHref={undefined}
                  >
                    {(visible) => (
                      <ul
                        role="list"
                        data-slot="screen-cast-facts"
                        className="grid min-w-0 gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3"
                      >
                        {cast.slice(0, visible).map(({ field, statement }) => (
                          <li key={statement.id} className="min-w-0">
                            {occurrence(field, statement, true)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </SubjectListPreview>
                </OverviewSection>
              )}
              <ScreenGalleryPreview
                read={publicRead}
                release={release}
                locale={locale}
                spoilerLevel={readerSpoilerLevel}
                suitability={suitability}
                href={galleryHref}
                link={link}
              />
              {principalCredits.length > 0 && (
                <OverviewSection
                  data-slot="profile-group-credits"
                  headingId="screen-credits-title"
                  title={m.subject_credits({}, o)}
                  href={creditsHref}
                  link={link}
                >
                  <ScreenFactRows
                    fields={principalCredits.slice(0, creditsHref ? creditPreviewLimit : undefined)}
                    locale={locale}
                    slot="screen-credits-facts"
                  />
                </OverviewSection>
              )}
              {facts.length > 0 && (
                <OverviewSection
                  data-slot="screen-metadata"
                  headingId="screen-metadata-title"
                  title={m.subject_details({}, o)}
                  href={detailsHref}
                  link={link}
                >
                  <ScreenFactRows
                    fields={facts.slice(0, detailsHref ? detailPreviewLimit : undefined)}
                    locale={locale}
                    slot="screen-metadata-facts"
                  />
                </OverviewSection>
              )}
            </>
          ) : (
            groups.map(fullGroup)
          )}
        </>
      ) : null}
      {compact && visit.type !== 'schema:Episode' && afterEpisodes}
      <footer data-slot="screen-reading-details" className="min-w-0 space-y-3 empty:hidden">
        {parent && partIdentity && <CataloguePartEditor {...partIdentity} />}
        {compact ? (
          publicRead &&
          ((currentVisit && evidenceFields.length > 0) ||
            visit.bounds.length > 0 ||
            (!sourcesHref && visit.sources.length > 0)) ? (
            <ScreenFactSources
              key={visitIdentity}
              fields={currentVisit ? evidenceFields : []}
              locale={locale}
              subject={publicRead.subject.id}
              render={(field, statement) => occurrence(field, statement, true, true)}
            >
              <ProfileBoundNotes
                bounds={visit.bounds.map((bound) => ({
                  ...bound,
                  property:
                    pickText(release?.properties[bound.property]?.labels ?? {}, locale).text ||
                    m.subject_relations({}, o),
                }))}
                locale={locale}
              />
              {!sourcesHref && <ProfileSourceList sources={visit.sources} locale={locale} />}
            </ScreenFactSources>
          ) : null
        ) : (
          <>
            <ProfileBoundNotes bounds={visit.bounds} locale={locale} />
            <ProfileSourceList sources={visit.sources} locale={locale} />
          </>
        )}
      </footer>
      {compact || unsupportedCorrection ? null : visit.correction && currentVisit ? (
        <div className="flex min-w-0 flex-wrap gap-3">
          <ScreenProfileEntry
            id={visit.correction.id}
            label={visit.grain.text}
            locale={locale}
            visit={currentVisit}
            targetId={screenCurrentEntryId(visit.correction.id)}
          />
        </div>
      ) : visit.correction ? (
        <p role="status">{m.release_fidelity_visit_unsupported({}, o)}</p>
      ) : null}
    </article>
  );
}

/** Ordinary Movie/TVSeries overview: composed public facts with the released screen grouping. */
export function ScreenProfileOverview({
  locale,
  currentHref,
  compact = false,
  contentsHref,
  creditsHref,
  detailsHref,
  galleryHref,
  charactersHref,
  characterPreview,
  sourcesHref,
  afterEpisodes,
  public: publicRead,
  bounds,
  link = PlainLink,
  context,
  realm,
  viewerKey,
  readerSpoilerLevel,
  suitability = 'blur',
}: {
  locale: string;
  currentHref?: string | undefined;
  compact?: boolean;
  contentsHref?: string | undefined;
  public: SubjectRead;
  bounds?: readonly ProfileBound[];
  link?: PageLink;
  context?: string;
  realm?: string;
  viewerKey?: string | null;
  readerSpoilerLevel?: number;
  suitability?: 'blur' | 'show';
} & ScreenOverviewDestinations) {
  const location = useLocation();
  const { visitReturn } = useScreenReadingApplication();
  const queryClient = useQueryClient();
  const observationStore = browserObservation(queryClient);
  const observation = useSyncExternalStore(
    observationStore.subscribe,
    observationStore.getSnapshot,
    observationStore.getServerSnapshot,
  );
  const instance = useId();
  // The first setting prepares disclosure; subsequent observations replace the reading.
  const preference = useRef({ value: readerSpoilerLevel, prepared: readerSpoilerLevel !== undefined, revision: 0 });
  if (preference.current.value !== readerSpoilerLevel) {
    if (preference.current.prepared) preference.current.revision += 1;
    preference.current.value = readerSpoilerLevel;
    preference.current.prepared ||= readerSpoilerLevel !== undefined;
  }
  const disclosure = readerSpoilerLevel ?? 0;
  // The router's internal pathname omits the locale, and its hash omits the '#'.
  const address = new URL(currentHref ?? location.publicHref, 'https://rezics.invalid');
  const origin: ScreenEpisodeOrigin = {
    pathname: address.pathname,
    searchStr: address.search,
    hash: address.hash,
  };
  const fullAddress = `${origin.pathname}${origin.searchStr}${origin.hash ?? ''}`;
  const directReturn = screenEpisodeReturn(origin.searchStr, locale, visitReturn);
  const parentWindow =
    publicRead.subject.type === 'schema:Episode' ? screenParentWindow(origin, locale, directReturn) : undefined;
  const cursorIntent = screenEpisodeCursorIntent(origin.searchStr);
  const episodeCursor = cursorIntent.kind === 'cursor' ? cursorIntent.cursor : undefined;
  const realmKey = address.searchParams.get('realm') ?? '';
  const selectedRealm = realm ?? realmKey;
  const reading = screenEpisodeReadingAddress(origin);
  // Moving between native windows reloads the Subject. Keep only the address trail
  // for the same publication revision. A new observation in place still retires it.
  const observed = useRef({ subject: publicRead.subject, reading, episodeCursor, generation: 0 });
  const prior = observed.current;
  if (prior.subject !== publicRead.subject) {
    const sameSeriesPageChange =
      prior.reading === reading &&
      prior.episodeCursor !== episodeCursor &&
      prior.subject.revision === publicRead.subject.revision;
    observed.current = {
      subject: publicRead.subject,
      reading,
      episodeCursor,
      generation: prior.generation + (sameSeriesPageChange ? 0 : 1),
    };
  }
  const routeVisit = useRef({ address: fullAddress, generation: 0 });
  if (routeVisit.current.address !== fullAddress) {
    routeVisit.current = { address: fullAddress, generation: routeVisit.current.generation + 1 };
  }
  const routeGeneration = routeVisit.current.generation;
  const profileSourceKey = JSON.stringify([
    publicRead.subject.id,
    publicRead.subject.type,
    publicRead.subject.context,
    publicRead.subject.release,
    context ?? '',
    reading,
    selectedRealm,
    viewerKey ?? '',
    locale,
    preference.current.revision,
    screenCurrentReturnValue(location.searchStr),
    observation.state,
    observation.state === 'signed-in'
      ? [observation.observation.subject, observation.observation.id]
      : observation.state,
    observed.current.generation,
  ]);
  const pageKey = JSON.stringify([profileSourceKey, fullAddress, routeGeneration]);
  const observationCurrent = () => observationStore.getSnapshot() === observation;
  const sequenceScope = JSON.stringify([
    publicRead.subject.context,
    publicRead.subject.release,
    context,
    selectedRealm,
    address.searchParams.get('board'),
    viewerKey,
    locale,
    observation.state,
    observation.state === 'signed-in' && [observation.observation.subject, observation.observation.id],
  ]);
  const paging = useEpisodePages(sequenceScope, fullAddress, parentWindow);
  const requestedParent = paging.target;
  const query = useQuery({
    queryKey: [
      'screen-profile-reader',
      instance,
      profileSourceKey,
      pageKey,
      cursorIntent.kind,
      episodeCursor ?? '',
      requestedParent?.cursor ?? '',
    ],
    queryFn: async ({ signal }): Promise<ScreenProfileReaderLoad> => {
      if (cursorIntent.kind === 'invalid') {
        const profile = await loadScreenProfileFactsForReader({
          data: { id: publicRead.subject.id, ...(context ? { context } : {}) },
        });
        return { profile, episodes: { ok: false, reason: 'stale' } };
      }
      return loadScreenProfileForReader({
        signal,
        data: {
          id: publicRead.subject.id,
          expectedType: publicRead.subject.type,
          locale,
          ...(context ? { context } : {}),
          ...(episodeCursor !== undefined ? { cursor: episodeCursor } : {}),
          ...(requestedParent ? { parentWindow: requestedParent } : {}),
        },
      });
    },
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const loadedProfile = query.isError ? undefined : query.data?.profile;
  const [retained, setRetained] = useState<{
    source: string;
    profile: NonNullable<typeof loadedProfile>;
  }>();
  if (loadedProfile?.ok) {
    if (retained?.source !== profileSourceKey || retained.profile !== loadedProfile)
      setRetained({ source: profileSourceKey, profile: loadedProfile });
  } else if (retained && (retained.source !== profileSourceKey || loadedProfile || query.isError)) {
    setRetained(undefined);
  }
  const pending = query.isPending || query.isFetching;
  const profile = loadedProfile ?? (pending && retained?.source === profileSourceKey ? retained.profile : undefined);
  const release = profile?.ok ? profile.release : undefined;
  const currentPublic = profile?.ok && profile.public ? profile.public : undefined;
  // Only the window can cross an episode change. Recheck the incoming Subject's own
  // membership before using the previously read summaries during its supplemental read.
  const issuedWindow = useRef<
    | {
        scope: string;
        release: Release;
        window: NonNullable<ScreenProfileReaderLoad['nearby']>;
      }
    | undefined
  >(undefined);
  const windowRead = issuedWindow.current;
  const nearby = !query.isError && !pending ? query.data?.nearby : undefined;
  const matches = windowRead?.scope === sequenceScope && publicRead.subject.type === 'schema:Episode';
  const incoming =
    pending && !paging.browsing && matches && windowRead.window.cursor === parentWindow?.cursor
      ? screenParent(publicRead, windowRead.release, locale, parentWindow)
      : undefined;
  const continuing =
    incoming &&
    matches &&
    incoming.id === windowRead.window.parentId &&
    windowRead.window.entries.some(
      (entry) =>
        entry.id === publicRead.subject.id &&
        entry.membershipId === incoming.membershipId &&
        entry.spoilerLevel <= disclosure,
    )
      ? windowRead
      : undefined;
  useLayoutEffect(() => {
    if (
      nearby &&
      currentPublic &&
      release &&
      currentPublic.subject.id === publicRead.subject.id &&
      currentPublic.subject.context === publicRead.subject.context &&
      currentPublic.subject.release === publicRead.subject.release &&
      releaseDigest(release) === publicRead.subject.release
    ) {
      issuedWindow.current = { scope: sequenceScope, release, window: nearby };
    } else if (!continuing) issuedWindow.current = undefined;
  }, [nearby, currentPublic, release, publicRead.subject, sequenceScope, continuing]);
  const currentDefinition = currentPublic?.subject.release;
  const sourceAddress = screenCurrentSourceAddress(
    location.pathname,
    location.searchStr,
    location.hash,
    locale,
    publicRead.subject.id,
  );
  const currentVisitCandidate: ScreenCurrentVisit | undefined =
    currentPublic &&
    release &&
    currentPublic.subject.id === publicRead.subject.id &&
    currentPublic.subject.type === publicRead.subject.type &&
    currentPublic.subject.context === (context ?? publicRead.subject.context) &&
    currentDefinition === publicRead.subject.release &&
    releaseDigest(release) === currentDefinition &&
    sourceAddress &&
    (currentPublic.subject.context === PAGE_GLOBAL_CONTEXT || !!selectedRealm) &&
    (!selectedRealm || selectedRealm === realmKey)
      ? {
          version: 1,
          subject: currentPublic.subject.id,
          type: currentPublic.subject.type as ScreenCurrentVisit['type'],
          context: currentPublic.subject.context,
          ...(selectedRealm ? { realm: selectedRealm } : {}),
          locale,
          definition: currentDefinition,
          source: sourceAddress,
        }
      : undefined;
  const currentVisitEntry = currentPublic
    ? catalogueEntries.screen({
        id: currentPublic.subject.id,
        label: pickText(currentPublic.subject.labels, locale).text,
        locale,
      }).href
    : '';
  const currentVisit =
    !pending && currentVisitCandidate && screenCurrentVisitAvailable(currentVisitEntry, currentVisitCandidate)
      ? currentVisitCandidate
      : undefined;
  const returnSearch = screenCurrentReturnValue(location.searchStr);
  const returnVisit: ScreenCurrentReturn | undefined = returnSearch.kind === 'current' ? returnSearch.visit : undefined;
  const returnMatches = !!(
    returnVisit &&
    currentPublic &&
    release &&
    returnVisit.subject === currentPublic.subject.id &&
    returnVisit.type === currentPublic.subject.type &&
    returnVisit.context === currentPublic.subject.context &&
    (returnVisit.realm ?? '') === selectedRealm &&
    returnVisit.locale === locale &&
    returnVisit.definition === currentDefinition &&
    releaseDigest(release) === currentDefinition
  );
  const returnInspection = returnMatches ? returnVisit?.occurrence : undefined;
  const returnNotice = returnSearch.kind === 'invalid' || (returnSearch.kind === 'current' && !returnMatches);
  // A new read object is admission settlement, not replacement of the returned reader.
  const returnFocusKey = JSON.stringify([
    publicRead.subject.id,
    publicRead.subject.type,
    publicRead.subject.context,
    publicRead.subject.release,
    context ?? '',
    selectedRealm,
    viewerKey ?? '',
    locale,
    preference.current.revision,
    fullAddress,
    observation.state,
    observation.state === 'signed-in'
      ? [observation.observation.subject, observation.observation.id]
      : observation.state,
  ]);
  const returnFocusCancelled = useRef(false);
  const returnFocusBinding = useRef<string | undefined>(undefined);
  if (returnSearch.kind !== 'none') {
    if (returnFocusBinding.current === undefined) returnFocusBinding.current = returnFocusKey;
    else if (returnFocusBinding.current !== returnFocusKey) returnFocusCancelled.current = true;
  }
  useLayoutEffect(() => {
    if (returnSearch.kind === 'none' || cursorIntent.kind === 'invalid') return;
    const cancel = () => {
      returnFocusCancelled.current = true;
    };
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('pointermove', cancel, true);
    document.addEventListener('focusin', cancel, true);
    document.addEventListener('keydown', cancel, true);
    return () => {
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('pointermove', cancel, true);
      document.removeEventListener('focusin', cancel, true);
      document.removeEventListener('keydown', cancel, true);
    };
  }, [returnFocusKey, returnSearch.kind, cursorIntent.kind]);
  useLayoutEffect(() => {
    if (!returnVisit || !returnMatches || query.isFetching || query.isPending || returnFocusCancelled.current) return;
    const params = new URLSearchParams(location.searchStr);
    if (params.has('screenSelection') || params.has('via')) return;
    const occurrence =
      returnVisit.occurrence && currentPublic ? statementOf(currentPublic, returnVisit.occurrence) : undefined;
    const visibleOccurrence = occurrence && spoilerLevel(occurrence) <= disclosure ? occurrence : undefined;
    // Do not consume an exact return while its disclosure setting is still preparing.
    if (occurrence && !visibleOccurrence && readerSpoilerLevel === undefined) return;
    const target =
      document.getElementById(
        visibleOccurrence
          ? screenCurrentInspectionId(visibleOccurrence.id)
          : screenCurrentEntryId(publicRead.subject.id),
      ) ?? document.getElementById('screen-profile-reader-heading');
    if (!target?.isConnected || document.activeElement !== document.body) return;
    returnFocusCancelled.current = true;
    target.focus();
  }, [
    returnFocusKey,
    returnVisit,
    returnMatches,
    query.isFetching,
    query.isPending,
    currentPublic,
    publicRead.subject.id,
    readerSpoilerLevel,
    disclosure,
    location.searchStr,
  ]);
  const reason = profile && !profile.ok ? profile.reason : query.isError ? 'unavailable' : undefined;
  const episodeRead: ScreenEpisodeRead | undefined =
    cursorIntent.kind === 'invalid'
      ? { ok: false, reason: 'stale' }
      : (query.data?.episodes ?? (query.isError ? { ok: false, reason: 'unavailable' } : undefined));
  // Pending windows replace their rows, not the last admitted definition identity.
  const episodeDefinition = useRef({ source: profileSourceKey, digest: publicRead.subject.release });
  if (episodeDefinition.current.source !== profileSourceKey)
    episodeDefinition.current = { source: profileSourceKey, digest: publicRead.subject.release };
  if (release) episodeDefinition.current.digest = releaseDigest(release);
  const episodeSourceKey = JSON.stringify([profileSourceKey, episodeDefinition.current.digest]);
  const settledKey = JSON.stringify([query.dataUpdatedAt, query.errorUpdatedAt, query.fetchStatus, query.failureCount]);
  const episodeVisit = useScreenEpisodeVisit({
    sourceKey: episodeSourceKey,
    ...(publicRead.subject.type === 'schema:TVSeries'
      ? { historyScope: 'screen-series' as const }
      : publicRead.subject.type === 'schema:TVSeason'
        ? { historyScope: 'screen-season' as const }
        : {}),
    pageKey,
    origin,
    locale,
    observation,
    observationCurrent,
    ...(episodeRead ? { read: episodeRead } : {}),
    loading: query.isPending || query.isFetching,
    preparingReader: observation.state === 'signed-in' && readerSpoilerLevel === undefined,
    settledKey,
    ...(readerSpoilerLevel !== undefined ? { readerSpoilerLevel } : {}),
    ...(directReturn ? { directReturn } : {}),
  });
  return (
    <ScreenProfileReader
      compact={compact}
      contentsHref={contentsHref}
      creditsHref={creditsHref}
      detailsHref={detailsHref}
      galleryHref={galleryHref}
      charactersHref={charactersHref}
      characterPreview={characterPreview}
      sourcesHref={sourcesHref}
      afterEpisodes={afterEpisodes}
      locale={locale}
      public={currentPublic ?? (profile?.ok || continuing ? publicRead : null)}
      {...(release ? { release } : continuing ? { release: continuing.release } : {})}
      {...(bounds ? { bounds } : {})}
      {...(reason ? { reason } : {})}
      {...(pending && !profile ? { loading: true } : {})}
      onRetry={() => void query.refetch()}
      {...(episodeRead ? { episodeRead } : {})}
      sequenceScope={sequenceScope}
      paging={paging}
      nearby={nearby ?? continuing?.window}
      {...(query.isPending || query.isFetching ? { episodeLoading: true } : {})}
      onEpisodeRetry={() => void query.refetch()}
      episodeOrigin={origin}
      readerSpoilerLevel={disclosure}
      suitability={suitability}
      episodeVisitKey={`${episodeSourceKey}:${pageKey}:${settledKey}`}
      episodeVisit={episodeVisit}
      link={link}
      {...(currentVisit ? { currentVisit } : {})}
      {...(returnInspection ? { inspection: returnInspection } : {})}
      visitIdentity={profileSourceKey}
      returnNotice={returnNotice}
    />
  );
}
