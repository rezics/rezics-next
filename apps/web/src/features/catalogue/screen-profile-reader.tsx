import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import type { SubjectRead } from '@rezics/client';
import { releaseDigest, type Release } from '@rezics/definitions';
import { PAGE_GLOBAL_CONTEXT, pickText } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import { bestRank, PlainLink, spoilerLevel, type PageLink, type Stmt } from '../pages/shared';
import { OverviewSection, OverviewSectionCount } from '../pages/overview-section';
import { ScreenProfileEntry } from './screen-profile-entry';
import { catalogueEntries } from './catalogue-entry';
import { isScreenType, screenReaderVisit, type ScreenReaderVisit } from './screen-profile';
import { screenGroupLabel } from './screen-profile-fields';
import type { ScreenGroup } from './screen-profile';
import { browserObservation } from '../../session';
import { useScreenReadingApplication } from './screen-reading-application';
import type { ScreenPageValueProps } from './screen-reading-port';
import { loadScreenProfileFactsForReader, loadScreenProfileForReader } from './screen-episode-reader/actions';
import {
  screenEpisodeCursorIntent,
  screenEpisodeReadingAddress,
  screenEpisodeReturn,
  type ScreenEpisodeOrigin,
} from './screen-episode-reader/navigation';
import { ScreenEpisodeList } from './screen-episode-reader/view';
import type { ScreenEpisodeRead, ScreenProfileReaderLoad } from './screen-episode-reader/read';
import { useScreenEpisodeVisit, type ScreenEpisodeVisit } from './screen-episode-reader/visit/owner';
import { ProfileBoundNotes, ProfileLibraryNote, ProfileSourceList } from './music-reader-view';
import type { ProfileBound, ProfileField, ProfileReaderState } from './music-reader';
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
import { subjectViewHref } from '../../subject/subject-href';
import { relationPreviewCount } from '../pages/subject-relations-preview';
import { defaultReader } from '../../subject/reader';
import { ScreenDetailDestination, ScreenFactRows } from './screen-overview-presentation';

const leadCreditProperties = ['schema:director', 'wdt:P58', 'schema:author', 'schema:actor', 'wdt:P725'] as const;
const leadCreditLimit = 3;
const castPreviewLimit = 18;
const castProperties = new Set(['schema:actor', 'wdt:P725']);
const productionProperty = 'schema:productionCompany';
const galleryProperties = new Set(['rezics:galleryVideo', 'rezics:galleryImage']);
const creditRoleProperties = new Set(['wdt:P1932', 'wdt:P3831', 'wdt:P453']);

type ScreenOverviewDestinations = {
  creditsHref?: string | undefined;
  charactersHref?: string | undefined;
  detailsHref?: string | undefined;
  sourcesHref?: string | undefined;
  afterEpisodes?: ReactNode;
};

const actionClass = 'h-auto min-h-7 max-w-full whitespace-normal [overflow-wrap:anywhere]';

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
  inspect,
  detailed = false,
  inline = false,
  link,
  targetId,
  identity,
}: {
  statement: Stmt;
  property: string;
  read: SubjectRead;
  release: Release;
  locale: string;
  readerSpoilerLevel: number;
  visit?: ScreenCurrentVisit;
  inspect?: boolean;
  detailed?: boolean;
  inline?: boolean;
  link?: PageLink | undefined;
  targetId?: string | undefined;
  identity: string;
}) {
  const { SpoilerGate } = useScreenReadingApplication();
  const o = options(locale);
  const propertyLabel = pickText(release.properties[property]?.labels ?? {}, locale);
  const roles = inline
    ? statement.qualifiers.filter(
        (part) =>
          creditRoleProperties.has(part.property.id) &&
          release.properties[property]?.qualifiers?.includes(part.property.id) &&
          (part.property.data_type !== 'wikibase-item' ||
            (typeof part.value.content === 'string' && Object.hasOwn(read.related, part.value.content))),
      )
    : [];
  const content = (
    <div
      id={targetId}
      data-screen-current-evidence={inspect ? 'selected' : undefined}
      tabIndex={targetId ? -1 : undefined}
      className={inline ? 'min-w-0 space-y-1 wrap-anywhere' : 'min-w-0 space-y-2 [overflow-wrap:anywhere]'}
    >
      {!inline && propertyLabel.text ? (
        <h4 lang={propertyLabel.lang ?? undefined} className="font-medium">
          {propertyLabel.text}
        </h4>
      ) : null}
      <ScreenPart part={statement} read={read} locale={locale} link={link} />
      {roles.length ? (
        <ul className="space-y-1 text-muted-foreground">
          {roles.map((part, index) => (
            <li key={index}>
              <ScreenPart part={part} read={read} locale={locale} link={link} />
            </li>
          ))}
        </ul>
      ) : null}
      {detailed ? (
        <p className="text-sm text-muted-foreground">
          {m.candidate_rank({}, o)}:{' '}
          {statement.rank === 'preferred'
            ? m.candidate_rank_preferred({}, o)
            : statement.rank === 'deprecated'
              ? m.changes_rank_deprecated({}, o)
              : m.candidate_rank_normal({}, o)}
        </p>
      ) : null}
      {detailed && statement.qualifiers.length ? (
        <dl className="min-w-0 space-y-2">
          {statement.qualifiers.map((part, index) => {
            const label = pickText(release.properties[part.property.id]?.labels ?? {}, locale);
            if (!label.text) return null;
            return (
              <div key={`${part.property.id}:${index}`} className="min-w-0 space-y-1">
                <dt lang={label.lang ?? undefined} className="text-sm text-muted-foreground">
                  {label.text}
                </dt>
                <dd>
                  <ScreenPart part={part} read={read} locale={locale} />
                </dd>
              </div>
            );
          })}
        </dl>
      ) : null}
      {detailed && statement.references.length ? (
        <ol className="min-w-0 space-y-3">
          {statement.references.map((reference, referenceIndex) => (
            <li key={referenceIndex} className="min-w-0 space-y-2 border-s-2 ps-3">
              <p className="text-sm text-muted-foreground">
                {m.correction_references({}, o)} {referenceIndex + 1}
              </p>
              <dl className="min-w-0 space-y-2">
                {reference.parts.map((part, index) => {
                  const label = pickText(release.properties[part.property.id]?.labels ?? {}, locale);
                  if (!label.text) return null;
                  return (
                    <div key={`${part.property.id}:${index}`} className="min-w-0 space-y-1">
                      <dt lang={label.lang ?? undefined} className="text-sm text-muted-foreground">
                        {label.text}
                      </dt>
                      <dd>
                        <ScreenPart part={part} read={read} locale={locale} />
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </li>
          ))}
        </ol>
      ) : null}
      {visit ? (
        <ScreenProfileEntry
          id={read.subject.id}
          label={pickText(read.subject.labels, locale).text}
          locale={locale}
          inspect
          quiet={inline}
          visit={{ ...visit, occurrence: { holder: read.subject.id, property, statement: statement.id } }}
        />
      ) : null}
    </div>
  );
  return spoilerLevel(statement) > readerSpoilerLevel ? (
    <SpoilerGate
      key={`${identity}:${statement.id}`}
      label={m.subject_spoiler_show({}, o)}
      hideLabel={m.subject_spoiler_hide({}, o)}
      unmountOnHide
    >
      {content}
    </SpoilerGate>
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
  identity,
  targetId,
}: {
  publicRead: SubjectRead;
  release: Release;
  inspection: ScreenCurrentOccurrence;
  locale: string;
  readerSpoilerLevel: number;
  identity: string;
  targetId?: string | undefined;
}) {
  const occurrence = statementOf(publicRead, inspection);
  const hidden = occurrence && spoilerLevel(occurrence) > readerSpoilerLevel;
  return (
    <section data-slot="screen-current-evidence" className="min-w-0 space-y-3">
      <ContentItemHeading level={3} className="text-lg font-semibold">
        {m.screen_visit_inspect({}, options(locale))}
      </ContentItemHeading>
      {!occurrence || hidden ? (
        <p role="status">{m.screen_visit_occurrence_missing({}, options(locale))}</p>
      ) : (
        <ScreenOccurrence
          statement={occurrence}
          property={inspection.property}
          read={publicRead}
          release={release}
          locale={locale}
          readerSpoilerLevel={readerSpoilerLevel}
          inspect
          detailed
          targetId={targetId}
          identity={identity}
        />
      )}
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

function ScreenCreditHighlights({
  credits,
  publicRead,
  release,
  locale,
  spoiler,
  link,
  href,
}: {
  credits: ScreenFieldReading[];
  publicRead: SubjectRead;
  release: Release;
  locale: string;
  spoiler: number;
  link: PageLink;
  href?: string | undefined;
}) {
  const { PageValue } = useScreenReadingApplication();
  const fields = leadCreditProperties.flatMap((property) => {
    const reading = credits.find(({ field }) => field.property === property);
    if (!reading) return [];
    const visible = bestRank(reading.statements.filter((statement) => spoilerLevel(statement) <= spoiler));
    const preview = visible
      .filter((statement) => {
        const id = statement.value.content;
        return (
          statement.value.type === 'value' &&
          typeof id === 'string' &&
          Object.hasOwn(publicRead.related, id) &&
          !!pickText(publicRead.related[id]?.labels ?? {}, locale).text
        );
      })
      .slice(0, leadCreditLimit);
    if (!preview.length) return [];
    return [
      {
        field: reading.field,
        href: release.properties[property]?.relation?.group === 'credit' ? href : undefined,
        value: (
          <ul role="list" className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
            {preview.map((statement) => (
              <li key={statement.id} className="min-w-0 max-w-full">
                <PageValue snak={statement} related={publicRead.related} locale={locale} link={link} />
              </li>
            ))}
          </ul>
        ),
      },
    ];
  });
  return <ScreenFactRows fields={fields} slot="screen-credit-highlights" locale={locale} />;
}

function ScreenGalleryPreview({
  read,
  release,
  locale,
  spoilerLevel,
  suitability,
  link,
}: {
  read: SubjectRead;
  release: Release;
  locale: string;
  spoilerLevel: number;
  suitability: 'blur' | 'show';
  link: PageLink;
}) {
  const o = options(locale);
  const entries = projectSubjectGallery({
    subject: read.subject,
    definitions: release,
    locale,
    reader: { ...defaultReader, spoilerLevel: spoilerLevel as typeof defaultReader.spoilerLevel, suitability },
  });
  if (!entries.length) return null;
  const label = pickText(read.subject.labels, locale).text;
  const href = subjectViewHref({ id: read.subject.id, label }, locale, 'gallery');
  const title = m.subject_gallery({}, o);
  return (
    <OverviewSection
      data-slot="screen-gallery-preview"
      headingId="screen-gallery-preview-title"
      title={title}
      action={<ScreenDetailDestination href={href} label={title} locale={locale} link={link} />}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {(
          [
            ['video', m.subject_gallery_video({}, o)],
            ['image', m.subject_gallery_image({}, o)],
          ] as const
        ).map(([kind, heading]) => {
          const items = entries.filter((entry) => entry.kind === kind);
          if (!items.length) return null;
          return (
            <div key={kind} data-screen-media-kind={kind} className="min-w-0 border-t border-border pt-3">
              <h3 className="flex items-baseline gap-2 text-sm font-semibold">
                {heading}
                <OverviewSectionCount count={{ value: items.length, relation: 'exact' }} locale={locale} />
              </h3>
              <ul role="list" className="mt-1 divide-y divide-border/70 text-sm text-muted-foreground">
                {items.slice(0, kind === 'video' ? 6 : 5).map((entry, index) => (
                  <li key={entry.id} lang={entry.lang} className="py-1.5 wrap-anywhere">
                    {entry.title ?? m.subject_gallery_entry({ kind: heading, index: index + 1 }, o)}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </OverviewSection>
  );
}

export function ScreenProfileReader({
  locale,
  compact = false,
  contentsHref,
  creditsHref,
  charactersHref,
  detailsHref,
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
  const credits = groups.find(({ id }) => id === 'credits')?.fields ?? [];
  const castFields = credits.filter(({ field }) => castProperties.has(field.property));
  const castCount =
    publicRead && castFields.length === 1
      ? relationPreviewCount(publicRead.subject, castFields[0]!.field.property)
      : undefined;
  const castCredits = castFields.flatMap(({ field, statements }) =>
    statements.map((statement) => ({ field, statement })),
  );
  const cast = creditsHref && !inspection ? castCredits.slice(0, castPreviewLimit) : castCredits;
  const crew = credits.filter(
    ({ field }) => !castProperties.has(field.property) && field.property !== productionProperty,
  );
  const metadata = [
    ...groups
      .filter(({ id }) => id !== 'credits' && id !== 'parts' && id !== 'authored')
      .flatMap(({ fields }) => fields.filter(({ field }) => !galleryProperties.has(field.property))),
    ...credits.filter(({ field }) => field.property === productionProperty),
  ];
  const secondary = groups.filter(({ id }) => id === 'parts' || id === 'authored');

  function occurrence(field: ProfileField, statement: Stmt, inline = false) {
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
        {...(currentVisit ? { visit: currentVisit } : {})}
        {...(inspection?.holder === publicRead.subject.id &&
        inspection.property === field.property &&
        inspection.statement === statement.id
          ? { targetId: screenCurrentInspectionId(statement.id) }
          : {})}
        identity={visitIdentity}
        inline={inline}
        link={link}
      />
    );
  }

  function factRows(fields: ScreenFieldReading[], creditRows = false) {
    return fields.map(({ field, statements }) => ({
      field,
      href:
        field.property === productionProperty
          ? creditsHref
          : creditRows && release?.properties[field.property]?.relation?.group === 'appearance'
            ? charactersHref
            : undefined,
      value: (
        <ul role="list" className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
          {statements.map((statement) => (
            <li key={statement.id}>{occurrence(field, statement, true)}</li>
          ))}
        </ul>
      ),
    }));
  }

  function fullGroup(group: (typeof groups)[number]) {
    return (
      <section key={group.id} data-slot={`profile-group-${group.id}`} className="min-w-0 space-y-3">
        <ContentItemHeading level={3} className="text-lg font-semibold">
          {titles(group.id, locale)}
        </ContentItemHeading>
        {group.fields.map(({ field, statements }) => (
          <div key={field.property} className="min-w-0 space-y-3">
            {statements.map((statement) => occurrence(field, statement))}
          </div>
        ))}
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
      <header className="min-w-0 space-y-2">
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
          <a className={`${buttonVariants({ variant: 'outline' })} ${actionClass}`} href={returnHref}>
            {m.screen_visit_return({}, o)}
          </a>
        ) : null}
        {!compact && visit.type === 'schema:Movie' ? (
          <p className="text-sm text-muted-foreground">{m.screen_reader_episodes_unpublished({}, o)}</p>
        ) : null}
        {!compact && <ProfileLibraryNote library={visit.library} locale={locale} kind="screen" />}
      </header>
      {returnNotice ? <p role="status">{m.screen_visit_occurrence_missing({}, o)}</p> : null}
      {(visit.type === 'schema:TVSeason' || visit.type === 'schema:Episode') &&
      episodeVisit?.returnHref &&
      episodeVisit.returnMembershipId ? (
        <span
          onClickCapture={(event) =>
            episodeVisit.onReturnNavigate(
              episodeVisit.returnHref!,
              episodeVisit.returnMembershipId!,
              event as unknown as MouseEvent<HTMLAnchorElement>,
            )
          }
        >
          <Link href={episodeVisit.returnHref} className={`${buttonVariants({ variant: 'outline' })} ${actionClass}`}>
            {m.screen_episode_reader_return({}, o)}
          </Link>
        </span>
      ) : null}
      {visit.state !== 'ready' && visit.state !== 'empty' ? (
        <p role={visit.state === 'loading' ? 'status' : 'alert'}>{screenStateCopy(visit.state, locale)}</p>
      ) : null}
      {visit.state === 'empty' ? <p role="status">{screenStateCopy('empty', locale)}</p> : null}
      {onRetry && visit.state !== 'ready' && visit.state !== 'loading' ? (
        <Button type="button" variant="outline" className={actionClass} onClick={onRetry}>
          {m.correction_retry({}, o)}
        </Button>
      ) : null}
      {publicRead && release && visit.state === 'ready' ? (
        <>
          {compact ? (
            <>
              <ScreenCreditHighlights
                credits={credits}
                publicRead={publicRead}
                release={release}
                locale={locale}
                spoiler={readerSpoilerLevel}
                link={link}
                href={creditsHref}
              />
              <ScreenGalleryPreview
                read={publicRead}
                release={release}
                locale={locale}
                spoilerLevel={readerSpoilerLevel}
                suitability={suitability}
                link={link}
              />
              {cast.length ? (
                <OverviewSection
                  data-slot="profile-group-cast"
                  headingId="screen-cast-title"
                  title={m.subject_cast({}, o)}
                  count={<OverviewSectionCount count={castCount} locale={locale} />}
                  action={
                    creditsHref ? (
                      <ScreenDetailDestination
                        href={creditsHref}
                        label={m.subject_cast({}, o)}
                        locale={locale}
                        link={link}
                      />
                    ) : null
                  }
                >
                  <ul role="list" data-slot="screen-cast-facts" className="grid min-w-0 sm:grid-cols-2 sm:gap-x-8">
                    {cast.map(({ field, statement }) => (
                      <li key={statement.id} className="min-w-0 border-b border-border/70 py-2.5">
                        {occurrence(field, statement, true)}
                      </li>
                    ))}
                  </ul>
                </OverviewSection>
              ) : null}
              {crew.length ? (
                <OverviewSection
                  data-slot="profile-group-credits"
                  headingId="screen-credits-title"
                  title={m.subject_credits({}, o)}
                  action={
                    creditsHref ? (
                      <ScreenDetailDestination
                        href={creditsHref}
                        label={m.subject_credits({}, o)}
                        locale={locale}
                        link={link}
                      />
                    ) : null
                  }
                >
                  <ScreenFactRows fields={factRows(crew, true)} locale={locale} slot="screen-credits-facts" />
                </OverviewSection>
              ) : null}
            </>
          ) : (
            groups.map(fullGroup)
          )}
          {inspection ? (
            <ScreenCurrentEvidence
              publicRead={publicRead}
              release={release}
              inspection={inspection}
              locale={locale}
              readerSpoilerLevel={readerSpoilerLevel}
              identity={visitIdentity}
              {...(!currentVisit ? { targetId: screenCurrentInspectionId(inspection.statement) } : {})}
            />
          ) : null}
        </>
      ) : null}
      {publicRead &&
      (visit.type === 'schema:TVSeries' || visit.type === 'schema:TVSeason') &&
      !visit.unpublished.episodes ? (
        <ScreenEpisodeList
          locale={locale}
          contentsHref={contentsHref}
          parentType={visit.type}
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
      {compact ? afterEpisodes : null}
      {compact && metadata.length ? (
        <OverviewSection
          data-slot="screen-metadata"
          headingId="screen-metadata-title"
          title={m.subject_details({}, o)}
          action={
            detailsHref ? (
              <ScreenDetailDestination
                href={detailsHref}
                label={m.subject_details({}, o)}
                locale={locale}
                link={link}
              />
            ) : null
          }
        >
          <ScreenFactRows fields={factRows(metadata)} locale={locale} slot="screen-metadata-facts" />
        </OverviewSection>
      ) : null}
      {compact
        ? secondary.map((group) => (
            <details
              key={group.id}
              className="min-w-0 border-t border-border pt-3"
              open={
                (!!inspection &&
                  group.fields.some(({ statements }) =>
                    statements.some((statement) => statement.id === inspection.statement),
                  )) ||
                undefined
              }
            >
              <NativeDisclosureSummary
                className={`${actionClass} cursor-pointer list-none font-medium text-primary marker:content-none`}
              >
                {titles(group.id, locale)}
              </NativeDisclosureSummary>
              <div className="pt-3">{fullGroup(group)}</div>
            </details>
          ))
        : null}
      <details data-slot="screen-reading-details" className="min-w-0 border-t border-border pt-3">
        <NativeDisclosureSummary className={`${actionClass} cursor-pointer list-none text-primary marker:content-none`}>
          {m.subject_sources({}, o)}
        </NativeDisclosureSummary>
        <div className="space-y-4 pt-3">
          {compact && <ProfileLibraryNote library={visit.library} locale={locale} kind="screen" />}
          <ProfileBoundNotes bounds={visit.bounds} locale={locale} />
          <ProfileSourceList sources={visit.sources} locale={locale} />
          {compact && sourcesHref ? (
            <ScreenDetailDestination href={sourcesHref} label={m.subject_sources({}, o)} locale={locale} link={link} />
          ) : null}
        </div>
      </details>
      {unsupportedCorrection ? (
        <section className="min-w-0 space-y-3" data-slot="screen-correction-unsupported">
          <p role="status">{m.screen_visit_unsupported({}, o)}</p>
          {globalHref ? (
            <a className={`${buttonVariants({ variant: 'outline' })} ${actionClass}`} href={globalHref}>
              {m.screen_visit_global({}, o)}
            </a>
          ) : null}
        </section>
      ) : visit.correction && currentVisit ? (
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
  compact = false,
  contentsHref,
  creditsHref,
  charactersHref,
  detailsHref,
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
  const observedSubject = useRef(publicRead.subject);
  const observationGeneration = useRef(0);
  if (observedSubject.current !== publicRead.subject) {
    observedSubject.current = publicRead.subject;
    observationGeneration.current += 1;
  }
  const cursorIntent = screenEpisodeCursorIntent(location.searchStr);
  const episodeCursor = cursorIntent.kind === 'cursor' ? cursorIntent.cursor : undefined;
  const realmKey = new URLSearchParams(location.searchStr).get('realm') ?? '';
  const selectedRealm = realm ?? realmKey;
  const origin: ScreenEpisodeOrigin = {
    pathname: location.pathname,
    searchStr: location.searchStr,
    hash: location.hash,
  };
  const fullAddress = `${origin.pathname}${origin.searchStr}${origin.hash ?? ''}`;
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
    screenEpisodeReadingAddress(origin),
    selectedRealm,
    viewerKey ?? '',
    locale,
    preference.current.revision,
    screenCurrentReturnValue(location.searchStr),
    observation.state,
    observation.state === 'signed-in'
      ? [observation.observation.subject, observation.observation.id]
      : observation.state,
    observationGeneration.current,
  ]);
  const pageKey = JSON.stringify([profileSourceKey, fullAddress, routeGeneration]);
  const observationCurrent = () => observationStore.getSnapshot() === observation;
  const query = useQuery({
    queryKey: ['screen-profile-reader', instance, profileSourceKey, pageKey, cursorIntent.kind, episodeCursor ?? ''],
    queryFn: async (): Promise<ScreenProfileReaderLoad> => {
      if (cursorIntent.kind === 'invalid') {
        const profile = await loadScreenProfileFactsForReader({
          data: { id: publicRead.subject.id, ...(context ? { context } : {}) },
        });
        return { profile, episodes: { ok: false, reason: 'stale' } };
      }
      return loadScreenProfileForReader({
        data: {
          id: publicRead.subject.id,
          expectedType: publicRead.subject.type,
          locale,
          ...(context ? { context } : {}),
          ...(episodeCursor !== undefined ? { cursor: episodeCursor } : {}),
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
  const directReturn = screenEpisodeReturn(location.searchStr, locale, visitReturn);
  const episodeVisit = useScreenEpisodeVisit({
    sourceKey: episodeSourceKey,
    pageKey,
    origin,
    locale,
    observation,
    observationCurrent,
    ...(episodeRead ? { read: episodeRead } : {}),
    loading: query.isPending || query.isFetching,
    settledKey,
    ...(readerSpoilerLevel !== undefined ? { readerSpoilerLevel } : {}),
    ...(directReturn ? { directReturn } : {}),
  });
  return (
    <ScreenProfileReader
      compact={compact}
      contentsHref={contentsHref}
      creditsHref={creditsHref}
      charactersHref={charactersHref}
      detailsHref={detailsHref}
      sourcesHref={sourcesHref}
      afterEpisodes={afterEpisodes}
      locale={locale}
      public={currentPublic ?? (profile?.ok ? publicRead : null)}
      {...(release ? { release } : {})}
      {...(bounds ? { bounds } : {})}
      {...(reason ? { reason } : {})}
      {...(pending && !profile ? { loading: true } : {})}
      onRetry={() => void query.refetch()}
      {...(episodeRead ? { episodeRead } : {})}
      {...(query.isPending || query.isFetching ? { episodeLoading: true } : {})}
      onEpisodeRetry={() => void query.refetch()}
      episodeOrigin={{ pathname: location.pathname, searchStr: location.searchStr, hash: location.hash }}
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
