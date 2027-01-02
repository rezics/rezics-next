import { subjectHref } from '../../subject/subject-href';
import { AuthorPreview } from './author-preview';
import { detailSections } from './detail-sections';
import { watchDestinations, watchEvidence } from '../catalogue/watch-evidence';
import { sourceFact, type SourceField } from '../catalogue/source-fields';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { subjectPurchaseChannels } from './subject-purchase-channels';
import { ReadingDomainContext } from './reading-overview';
import { FactRow, FactRows, FactValue } from './fact-rows';
import { detailFieldLabel, SubjectEncyclopedia } from './subject-encyclopedia';
import { AssetDetailLayout } from './asset-detail';
import { SubjectDetailLead } from './subject-detail-lead';
import { DescriptionPassage } from './subject-passage';
import { VideoDescription } from '../../video/description';
import { FollowTargetControl } from '../../library/follow-target-control';
import { BookPublication, bookCreditProperties } from './book-overview';
import { cn } from '@rezics/ui/utils';
import { SOURCE_TAG_WEIGHT_PROPERTIES, SourceTagWeight } from '../catalogue/source-tag-weight';
import { SubjectListPreview } from './subject-list-preview';
import { WorkRatingHeadline } from './work-rating-headline';
import { BookPersonalRating } from './book-ratings-authoring';
import { eventDateLabel, eventStart } from './event-values';
import { ReadingDate } from './reading-date';
import { Members } from './member-list';
import { ReactionSummary } from './reaction-summary';
import type { MemberPageTarget } from './member-list-query';
import {
  pickLanguage,
  pickText,
  pageDocumentReferences,
  planReads,
  platformRegistry,
  shownProperties,
  type CompositionDocument,
  type SelectedContext,
  type PageContinuation,
} from '@rezics/composition';
import { type CoverRatio } from '@rezics/ui/cover';
import { MetaLine } from '@rezics/ui/meta-line';
import { TypeList } from './type-list';
import { TypeListContext } from './type-list-context';
import type { TypeListTarget } from './type-list-model';
import { Fragment, useContext, useMemo, type ReactNode } from 'react';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSource, coverSubject } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import { languageName, originalLanguage, originalTitle } from '../../subject/language';
import { defaultReader, type Reader } from '../../subject/reader';
import { creditQualifierLabels, visibleCreditQualifier } from '../../subject/qualified-relations';
import type { RelationDefinition } from '../../subject/relations';
import type { ReleasedRelationDirectionResult } from '@rezics/definitions';
import type { Related, Subject, Summary } from '../../subject/read-contract';
import type { PageDocument } from './render';
import { statementDocument } from './documents';
import * as accounts from './account';
import { accountOf, type AccountProfile } from './account-profile-reading';
import * as overview from './overview';
import { SourcesSection } from './sources-section';
import { OverviewContext, type OverviewValue, type Section } from './overview-context';
import { CharacterReadingBinding } from './character-reading-binding';
import { SubjectPageCover } from './subject-page-cover';
import { SubjectArtwork, SubjectArtworkBoundary, SubjectArtworkDisclosure } from '../catalogue/subject-artwork/view';
import { gameReleaseType } from '../catalogue/work-release-cards';
import { GameLeadFacts, GameLeadLayout, GameReleaseAction } from '../catalogue/game-reader/reading/lead';
import { SoftwareDeveloperLine, SoftwareProjectAction } from '../catalogue/software-overview/view';
import type { SoftwareOverviewReading } from '../catalogue/software-overview/model';
import { CharacterRelationshipsSlot, SubjectPurchaseSlot } from './subject-slots';
import { candidateContext } from '../catalogue/candidate-context';
import { StatementCorrectionLink } from '../catalogue/statement-editor-link';
import {
  StatementReadingProvider,
  type StatementReadingPort,
  type StatementReadingValueProps,
} from '../catalogue/statement-reading';
import { detailSources, DetailMarkers, DetailSourcesContext } from './detail-sources';
import {
  EditionTranslatorCredit,
  type EditionTranslatorScope,
} from '../catalogue/credit-inspection/edition-translator';
import { editionTranslatorProperty } from '../catalogue/literary-reader/presentation';
import { LiteraryStatus } from '../catalogue/literary-reader/sections';
import { creditAssertion } from '../catalogue/credit-inspection/model';
import { editionTranslatorReturn } from '../catalogue/credit-inspection/destinations';
import { withSubjectVisitReturn } from './subject-visit-navigation';
import {
  bestRank,
  fieldLabel,
  isRecord,
  pageText,
  PlainLink,
  spoilerLevel,
  linkClass,
  linkColor,
  type PageLink,
  type Snak,
  type OverviewSources as Sources,
  type Stmt,
} from './shared';
import { DocumentValue } from './document-value';
import { LanguageTag, SPOILER_PROPERTY, SpoilerBlur, type ValueLabels } from './values';
import type { PublicationOverlayReading } from './subject-metadata';
import { RecordedBookLength } from './recorded-book-length';
import { CandidateValue, inlineValue, itemLink, timeText, TAG_PROPERTIES, TAG_PROPERTY_SET } from './scalar-value';
import {
  PageContext,
  subjectMessages,
  type CoreMessages,
  type SubjectMessages,
  type PreparedRead,
  type PageMessages,
} from './page-context';
type Frame = { typeLabel?: string; ratio?: CoverRatio };
type Options = {
  locale: string;
  contentLanguage?: string;
  subject?: string;
  messages: CoreMessages & SubjectMessages;
  link: PageLink;
  reader: Reader;
  frame: Frame;
  labels: ValueLabels;
  overview?: boolean;
  overviewSources?: boolean;
  encyclopedia?: { sourcesId: string };
  detailsHref?: string | undefined;
  naturalDates?: boolean;
  literaryOverview?: boolean;
  software?: SoftwareOverviewReading | undefined;
  detailLead?:
    | {
        family: string;
        compactWatch: boolean;
        video?: ((caption: ReactNode, menu: ReactNode, description: ReactNode) => ReactNode) | undefined;
        eventPlaces?: ReactNode;
        inspection?: ReactNode;
        asset?: { media: ReactNode; inspector: ReactNode; preview: ReactNode } | undefined;
        typeLabel: string | undefined;
        summary: ReactNode;
        tags: ReactNode;
        audience: ReactNode;
        destinations: ReactNode;
        workPublication: ReactNode;
        menu: ReactNode;
        creditsHref: string | undefined;
        reviewCount: ReactNode;
        follow: boolean;
        showScore: boolean;
        showLibrary: boolean;
        showRatings(): void;
      }
    | undefined;
  bookLead?:
    | {
        audience: ReactNode;
        destinations: ReactNode;
        workPublication: ReactNode;
        body: ReactNode;
        creditsHref: string | undefined;
        reviewCount: ReactNode;
        edition: boolean;
        parentWork: ReactNode;
        menu: ReactNode;
        showRatings(): void;
      }
    | undefined;
  propertyLabels?: Record<string, { labels?: Record<string, string> }> | undefined;
  headerActions?: ReactNode;
  designation?: ReactNode;
  editionTranslator?: EditionTranslatorScope;
};
type SubjectRead = {
  subject: Subject;
  related: Related;
  documents?: unknown;
  summary?: Summary | null;
};
/** A Zone's `cover` appearance token chooses the frame shared by its rows. */
const tokenRatios: Record<string, CoverRatio> = {
  portrait: '5:7',
  square: '1:1',
  landscape: '4:3',
};

function PageStatementValue({ snak, related, locale, link }: StatementReadingValueProps) {
  return <CandidateValue snak={snak} related={related} locale={locale} link={link as PageLink} />;
}

/** Pages adapter: the live CandidateValue surface for statement summaries and editor reads. */
export function createPageStatementReadingPort(): StatementReadingPort {
  return { renderValue: (props) => <PageStatementValue {...props} /> };
}

export function StatementReadingBinding({ children }: { children: ReactNode }) {
  const port = useMemo(createPageStatementReadingPort, []);
  return <StatementReadingProvider port={port}>{children}</StatementReadingProvider>;
}

export function PublicationOverlayView({
  reading,
  subject,
  related,
  documents,
  locale,
  link,
}: {
  reading: PublicationOverlayReading;
  subject: Subject;
  related: Related;
  documents?: unknown;
  locale: string;
  link?: PageLink | undefined;
}) {
  return (
    <section data-slot={`${reading.kind}-publication`} className="min-w-0 space-y-4">
      <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
        {reading.fields.map((field) => (
          <div key={field.property} className="min-w-0 space-y-1" data-property={field.property}>
            <dt lang={field.label.lang || undefined} className="text-sm font-medium">
              {field.label.text}
            </dt>
            <dd className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
              {field.statements.map((statement) => (
                <div key={statement.id}>
                  <CandidateValue
                    snak={statement}
                    related={related}
                    locale={locale}
                    subject={subject.id}
                    {...(documents !== undefined ? { documents } : {})}
                    {...(link ? { link } : {})}
                  />
                </div>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

type Creator = {
  id: string;
  name: string;
  node: ReactNode;
  role?: { text: string; lang?: string | undefined };
};

/** The properties that name a subject's principal creators, in the order the first one present is used. */
const CREATOR_PROPERTIES = ['schema:author', 'schema:creator', 'schema:director', 'schema:musicBy'];
const SOFTWARE_CREATOR_PROPERTIES = ['wdt:P178', 'schema:author'];
const BOOK_FACT_PROPERTIES = ['wdt:P179', 'wdt:P7937', 'schema:keywords', 'schema:wordCount', 'schema:character'];
const BOOK_EDITION_FACT_PROPERTIES = ['schema:keywords', 'schema:numberOfPages', 'schema:isbn'];
const DATE_PROPERTIES = ['schema:datePublished', 'schema:startDate', 'schema:dateCreated'];
const MAX_CREATORS = 4;
const SOURCE_PREVIEWS = new Set([
  'rezics:editorialNote',
  'schema:citation',
  'rezics:furtherReading',
  'rezics:furtherReadingUrl',
  'schema:url',
  'wdt:P973',
  'schema:sameAs',
]);

/** A name compared as written: no case, one space for any run of whitespace. */
function foldName(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

function authorLink(id: string, labels: unknown, options: Options) {
  const label = pageText(labels, options.locale);
  if (!label.text) return itemLink(id, labels, options);
  const Link = options.link;
  const href = subjectHref({ id, label: label.text }, options.locale).href;
  return (
    <span className={`${linkClass} ${linkColor}`}>
      <AuthorPreview id={id} name={label.text} href={href} locale={options.locale} reader={options.reader} link={Link}>
        <Link href={href} lang={label.lang}>
          {label.text}
        </Link>
      </AuthorPreview>
    </span>
  );
}

function bookCreators(read: SubjectRead, options: Options): Creator[] {
  const { locale, reader, editionTranslator, propertyLabels } = options;
  const label = (id: string) =>
    pageText(Object.hasOwn(read.related, id) ? read.related[id]?.labels : undefined, locale);
  return bookCreditProperties.flatMap((property) => {
    const translatorScope = property === editionTranslatorProperty ? editionTranslator : undefined;
    if (translatorScope && translatorScope.state !== 'admitted') return [];
    const all = (Object.hasOwn(read.subject.statements, property) ? read.subject.statements[property] : []) as Stmt[];
    const statements = read.subject.relationCounts ? all : bestRank(all);
    const propertyLabel = label(property);
    const releasedLabels =
      propertyLabels && Object.hasOwn(propertyLabels, property) ? propertyLabels[property]?.labels : undefined;
    const defaultRole = fieldLabel(propertyLabel.text ? propertyLabel : pageText(releasedLabels, locale), locale);
    return statements.flatMap((statement) => {
      if (
        statement.rank === 'deprecated' ||
        statement.property.data_type !== 'wikibase-item' ||
        statement.value.type !== 'value' ||
        typeof statement.value.content !== 'string' ||
        spoilerLevel(statement) > reader.spoilerLevel
      )
        return [];
      const target = statement.value.content;
      const related = Object.hasOwn(read.related, target) ? read.related[target] : undefined;
      const name = pageText(related?.labels, locale).text;
      if (!name) return [];
      const role = statement.qualifiers.find(
        ({ property }) => property.id === 'wdt:P3831' && property.data_type === 'wikibase-item',
      )?.value;
      const selectedRole = role?.type === 'value' && typeof role.content === 'string' ? label(role.content) : undefined;
      let link = options.link;
      if (translatorScope) {
        const { subject } = read;
        const credit = creditAssertion({
          subject: subject.id,
          statement: statement.id,
          property,
          assertion: statement,
        });
        if (!credit) return [];
        const visit = editionTranslatorReturn(
          { id: subject.id, context: subject.context, label: pageText(subject.labels, locale).text },
          credit,
          translatorScope.digest,
          locale,
          translatorScope.realm,
          translatorScope.context,
        );
        const Link = options.link;
        link = ({ href, ...props }) => <Link {...props} href={withSubjectVisitReturn(href, visit.address, locale)} />;
      }
      return [
        {
          id: statement.id,
          name,
          node: (property === 'schema:author' ? authorLink : itemLink)(related?.redirect ?? target, related?.labels, {
            ...options,
            link,
          }),
          ...(selectedRole?.text ? { role: selectedRole } : property === 'schema:author' ? {} : { role: defaultRole }),
        },
      ];
    });
  });
}

function CreatorByline({
  creators,
  locale,
  creditsHref,
}: {
  creators: Creator[];
  locale: string;
  creditsHref: string | undefined;
}) {
  const roles = new Set(creators.map((creator) => creator.role?.text));
  return (
    <div data-slot="subject-creators" className="flex max-w-full flex-wrap items-baseline gap-x-3 gap-y-1">
      <SubjectListPreview
        locale={locale}
        label={m.subject_credits({}, { locale: locale as never })}
        count={creators.length}
        limit={3}
        fullHref={creators.length > 8 || roles.size > 3 ? creditsHref : undefined}
      >
        {(visible) => <CreditList creators={creators.slice(0, visible)} />}
      </SubjectListPreview>
    </div>
  );
}

function CreditList({ creators }: { creators: Creator[] }) {
  const groups: { role: Creator['role']; members: Creator[] }[] = [];
  for (const creator of creators) {
    const current = groups.at(-1);
    if (current && current.role?.text === creator.role?.text && current.role?.lang === creator.role?.lang)
      current.members.push(creator);
    else groups.push({ role: creator.role, members: [creator] });
  }
  return (
    <ul className="contents text-sm font-medium sm:text-base">
      {groups.map(({ role, members }) => (
        <li key={members[0]!.id} className="min-w-0 wrap-anywhere">
          {members.map(({ id, node }, index) => (
            <Fragment key={id}>
              {index > 0 && ', '}
              {node}
            </Fragment>
          ))}
          {role?.text && (
            <>
              {' '}
              <span lang={role.lang} className="font-normal text-muted-foreground">
                ({role.text})
              </span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export function SubjectCoverCorrection({ read, title, locale }: { read: SubjectRead; title: string; locale: string }) {
  const { subject, summary } = read;
  // The selected cover is intentionally omitted from the fact list. Keep its own
  // correction reachable, without borrowing the representative edition's image.
  const image =
    subject.context === candidateContext && summary?.cover
      ? subject.statements['schema:image']?.find(
          (statement) =>
            statement.value.type === 'value' &&
            statement.value.content === summary.cover?.media &&
            (!summary.cover?.statement || statement.id === summary.cover.statement) &&
            statement.qualifiers.every(
              (part) =>
                part.property.id !== 'rezics:imageRole' ||
                (part.value.type === 'value' && part.value.content === 'cover'),
            ),
        )
      : undefined;
  return image ? (
    <StatementCorrectionLink
      id={subject.id}
      title={title}
      statement={image.id}
      property="schema:image"
      datatype="media"
      locale={locale}
    />
  ) : null;
}

function subjectHeader(
  read: SubjectRead,
  creators: Creator[],
  date: ReactNode,
  options: Options,
  publication: ReactNode,
) {
  const { subject, summary } = read;
  const designation = options.subject === subject.id ? options.designation : null;
  const software = options.software?.subject === subject.id ? options.software : undefined;
  const detail = options.subject === subject.id ? options.detailLead : undefined;
  const original = originalLanguage(subject);
  const selected = options.contentLanguage ? pickText(subject.labels, options.contentLanguage, original) : undefined;
  const label = selected?.text
    ? { text: selected.text, lang: selected.lang === options.locale ? undefined : (selected.lang ?? undefined) }
    : pageText(subject.labels, options.locale, original);
  const title = label.text || options.messages.unlabelled;
  const description = pickText(subject.descriptions, options.contentLanguage ?? options.locale, original);
  const introduction = description.text && (
    <div
      data-slot="subject-introduction"
      className="max-w-prose text-pretty text-sm sm:text-base [&_p]:leading-relaxed"
    >
      <DescriptionPassage
        book
        text={description.text}
        language={description.lang ?? undefined}
        locale={options.locale}
      />
    </div>
  );
  const first = originalTitle(subject);
  const quiet = first && label.text && foldName(first.text) !== foldName(label.text) ? first : undefined;
  // The title and the original title are shown already, so an alternate name equal to either is left out.
  const known = new Set([label.text, first?.text].filter((name): name is string => !!name).map(foldName));
  const alternates = Object.fromEntries(
    Object.entries(subject.aliases).map(([lang, names]) => [lang, names.filter((name) => !known.has(foldName(name)))]),
  );
  // Select a language for the alias list with the same policy as scalar text.
  const aliasLanguage = pickLanguage(
    Object.keys(alternates).filter((lang) => alternates[lang]?.length),
    options.locale,
    original,
  );
  const aliases = (aliasLanguage ? (alternates[aliasLanguage] ?? []) : []).filter((alias) => {
    const key = foldName(alias);
    if (!key || known.has(key)) return false;
    known.add(key);
    return true;
  });
  const showCover = !!coverOf(summary);
  const additionalNames = aliases.length > 0 && (
    <details
      data-slot="subject-aliases"
      className={cn('col-span-full min-w-0 text-sm', !detail && showCover && 'sm:col-start-2 sm:col-span-1')}
    >
      <NativeDisclosureSummary className="w-fit text-muted-foreground">
        {options.messages.aliases}
      </NativeDisclosureSummary>
      <div lang={aliasLanguage} className="pt-2 wrap-anywhere">
        <MetaLine
          items={aliases.map((alias) => (
            <bdi key={alias}>{alias}</bdi>
          ))}
        />
      </div>
    </details>
  );
  const coverFor = {
    ...coverSubject(subject.id, title, summary, subject.type),
    ...(creators[0] ? { byline: creators[0].name } : {}),
  };
  const headerActions = (
    <>
      {options.headerActions}
      {!detail && options.subject === subject.id && (
        <SubjectCoverCorrection read={read} title={title} locale={options.locale} />
      )}
    </>
  );
  const cover = (size: 'sm' | 'md' | 'lg' | 'fill', ratio?: CoverRatio) => (
    <SubjectPageCover
      subject={coverFor}
      cover={coverOf(summary)}
      size={size}
      src={coverSrc}
      suitability={options.reader.suitability}
      labels={options.labels.cover}
      title={title}
      via={options.messages.coverVia}
      openLabel={m.subject_cover_open({ title }, { locale: options.locale as never })}
      closeLabel={m.subject_cover_close({}, { locale: options.locale as never })}
      locale={options.locale}
      ratio={ratio ?? (software ? '1:1' : (options.frame.ratio ?? '5:7'))}
      {...(software || size === 'lg' || size === 'fill' ? { priority: true } : { decorative: true })}
    />
  );
  const facts = [!detail?.compactWatch && (options.frame.typeLabel || detail?.typeLabel), date].filter(Boolean);
  const literary = options.literaryOverview && options.subject === subject.id;
  const purchase = options.subject === subject.id && (
    <SubjectPurchaseSlot
      context={{
        subjectId: subject.id,
        subjectType: subject.type,
        locale: options.locale,
        channels: subjectPurchaseChannels(
          subject.statements['rezics:distributedOn'] ?? [],
          read.related,
          options.locale,
          options.reader.spoilerLevel,
        ),
      }}
      region={literary || detail ? 'public' : 'both'}
    />
  );
  if (literary && options.bookLead) {
    return (
      <SubjectDetailLead
        family="book"
        compactCover={
          subject.type === 'schema:BookSeries' ||
          (options.bookLead.edition &&
            !Object.values(subject.descriptions).some(Boolean) &&
            !subject.statements['schema:abstract']?.length)
        }
        menu={options.bookLead.menu}
        identity={
          <>
            {options.bookLead.edition && (
              <p className="text-sm font-medium text-muted-foreground">
                {m.bd_list_edition({}, { locale: options.locale as never })}
              </p>
            )}
            <h1
              id="subject-heading"
              tabIndex={-1}
              lang={label.lang}
              className={cn(
                'font-work-title leading-tight font-semibold tracking-tight text-balance wrap-anywhere',
                title.length > 50 ? 'text-xl sm:text-3xl lg:text-4xl' : 'text-2xl sm:text-4xl lg:text-[2.625rem]',
              )}
            >
              {title}
            </h1>
            {quiet && (
              <p lang={quiet.lang} className="text-sm wrap-anywhere text-muted-foreground">
                {quiet.text}
              </p>
            )}
            {designation}
            {introduction}
            {creators.length > 0 && (
              <CreatorByline creators={creators} locale={options.locale} creditsHref={options.bookLead.creditsHref} />
            )}
            <RecordedBookLength subject={subject} reader={options.reader} locale={options.locale} />
            {options.bookLead.edition && publication}
            {options.bookLead.parentWork}
            <WorkRatingHeadline
              locale={options.locale}
              showRatings={options.bookLead.showRatings}
              reviewCount={options.bookLead.reviewCount}
            />
          </>
        }
        cover={
          <>
            <div className="w-full lg:hidden">{cover('md')}</div>
            <div className="hidden lg:block">{cover('lg')}</div>
          </>
        }
        actions={
          <>
            {headerActions}
            {purchase}
            <BookPersonalRating />
          </>
        }
      >
        {options.bookLead.body}
        {!options.bookLead.edition && (options.bookLead.workPublication ?? publication)}
        {options.bookLead.destinations}
        {options.bookLead.audience}
        <CharacterRelationshipsSlot
          context={{ subjectId: subject.id, subjectType: subject.type, locale: options.locale, label: title }}
        />
      </SubjectDetailLead>
    );
  }
  const byline =
    creators.length > 0 ? (
      <>
        {creators.map((creator, index) => (
          <span key={creator.id}>
            {index > 0 && ', '}
            {creator.node}
          </span>
        ))}
        {creators[0]?.role?.text && <span lang={creators[0].role.lang}> ({creators[0].role.text})</span>}
      </>
    ) : null;
  if (detail) {
    const heading = (
      <>
        <h1
          id="subject-heading"
          tabIndex={-1}
          lang={label.lang}
          className={cn(
            'font-sans font-semibold leading-tight tracking-tight text-balance wrap-anywhere',
            detail.video || detail.family === 'chapter'
              ? 'text-xl sm:text-2xl'
              : detail.asset
                ? 'text-2xl'
                : title.length > 50
                  ? 'text-xl sm:text-3xl lg:text-4xl'
                  : 'text-[1.75rem] sm:text-4xl lg:text-[2.5rem]',
          )}
        >
          {title}
        </h1>
        {quiet && (
          <p lang={quiet.lang} className="text-sm wrap-anywhere text-muted-foreground">
            {quiet.text}
          </p>
        )}
      </>
    );
    const rating = detail.showScore && (
      <WorkRatingHeadline locale={options.locale} reviewCount={detail.reviewCount} showRatings={detail.showRatings} />
    );
    const actions =
      detail.follow && !detail.showLibrary ? null : (
        <>
          {subject.type === gameReleaseType && <GameReleaseAction />}
          {software && <SoftwareProjectAction reading={software} locale={options.locale} />}
          {detail.showLibrary && headerActions}
          {detail.showLibrary && purchase}
          <BookPersonalRating />
        </>
      );
    const credit = creators.length > 0 && (
      <CreatorByline creators={creators} locale={options.locale} creditsHref={detail.creditsHref} />
    );
    if (detail.video)
      return (
        <div id="subject-identity" data-slot="subject-header" data-detail-lead="" className="grid min-w-0 gap-3">
          {detail.video(
            <div data-slot="subject-identity" className="grid min-w-0 gap-1.5">
              {heading}
              {designation}
              {credit}
              {!detail.compactWatch && description.text?.trim() && facts.length > 0 && (
                <div className="text-sm text-muted-foreground">
                  <MetaLine items={facts} />
                </div>
              )}
            </div>,
            detail.compactWatch ? (
              <>
                {headerActions}
                {detail.menu}
              </>
            ) : (
              detail.menu
            ),
            <VideoDescription
              key={subject.id}
              text={description.text}
              language={description.lang ?? undefined}
              locale={options.locale}
              metadata={
                (detail.compactWatch || !description.text?.trim()) && facts.length > 0 ? (
                  <MetaLine items={facts} />
                ) : undefined
              }
              summary={detail.compactWatch && detail.summary}
              details={
                detail.compactWatch && (
                  <div className="min-w-0 space-y-3 pt-2 empty:hidden">
                    {detail.tags}
                    {additionalNames}
                    {detail.destinations}
                  </div>
                )
              }
            />,
          )}
          {!detail.compactWatch && (
            <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-10">
              <div data-slot="subject-description" className="min-w-0 space-y-3">
                {detail.summary}
                {rating}
                {detail.tags}
                {detail.workPublication}
                {detail.destinations}
                {additionalNames}
                {detail.audience}
              </div>
              <div data-slot="subject-primary-actions" className="grid min-w-0 gap-2">
                {actions}
              </div>
            </div>
          )}
        </div>
      );
    if (detail.asset)
      return (
        <AssetDetailLayout
          label={m.subject_details({}, { locale: options.locale as never })}
          media={detail.asset.media}
          cover={showCover && !detail.asset.media ? cover('fill', '16:9') : null}
          preview={detail.asset.preview}
          identity={
            <>
              {facts.length > 0 && <MetaLine items={facts} />}
              {heading}
              {designation}
              {credit}
              {rating}
            </>
          }
          inspector={detail.asset.inspector}
          actions={actions}
          menu={detail.menu}
        >
          {introduction}
          {detail.summary}
          {detail.tags}
          {detail.workPublication}
          {detail.destinations}
          {additionalNames}
          {detail.audience}
        </AssetDetailLayout>
      );
    if (detail.family === 'game')
      return (
        <GameLeadLayout
          title={
            <>
              {heading}
              {introduction}
            </>
          }
          menu={detail.menu}
          portrait={coverOf(summary) ? cover('fill', '15:7') : null}
          identity={
            <>
              {designation}
              <GameLeadFacts />
            </>
          }
          summary={detail.summary}
          tags={detail.tags}
          audience={detail.audience}
          rating={rating}
          actions={
            <>
              {detail.showLibrary && headerActions}
              <BookPersonalRating />
            </>
          }
        />
      );
    const square = ['music', 'organization', 'platform', 'software'].includes(detail.family);
    const wide = summary?.cover && summary.cover.width > summary.cover.height * 1.3;
    const ratio = wide ? '16:9' : square ? '1:1' : options.frame.ratio;
    return (
      <SubjectDetailLead
        family={detail.family}
        inspection={detail.inspection}
        menu={detail.menu}
        identity={
          <>
            {detail.follow ? (
              <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-4 gap-y-2">
                {heading}
                <FollowTargetControl targetId={subject.id} panelTarget={title} chooseAudience />
              </div>
            ) : (
              heading
            )}
            {designation}
            {introduction}
            {software ? <SoftwareDeveloperLine subject={subject.id}>{byline}</SoftwareDeveloperLine> : credit}
            {!detail.workPublication && (facts.length > 0 || detail.eventPlaces) && (
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted-foreground">
                {facts.map((fact, index) => (
                  <span key={index}>{fact}</span>
                ))}
                {detail.eventPlaces}
              </div>
            )}
            {rating}
          </>
        }
        cover={
          coverOf(summary) && (
            <>
              <div className="w-full lg:hidden">{cover('md', ratio)}</div>
              <div className="hidden lg:block">{cover('lg', ratio)}</div>
            </>
          )
        }
        actions={actions}
      >
        {detail.summary}
        {detail.tags}
        {detail.workPublication}
        {detail.destinations}
        {(detail.family === 'subject' || detail.family === 'chapter' || detail.family === 'platform') &&
          additionalNames}
        {detail.audience}
      </SubjectDetailLead>
    );
  }
  return (
    <div
      id="subject-identity"
      data-slot="subject-header"
      className={cn(
        'min-w-0 space-y-4 in-data-[density=compact]:space-y-3',
        literary && 'rounded-xl border border-border/70 bg-muted/35 p-4 sm:p-7 lg:p-9',
      )}
    >
      <div
        className={cn(
          'grid min-w-0 items-start gap-x-4 gap-y-3 sm:gap-x-6',
          showCover ? 'grid-cols-[auto_minmax(0,1fr)]' : 'grid-cols-1',
          literary && 'gap-y-5 sm:gap-x-8 lg:gap-x-10',
        )}
      >
        {showCover && (
          <div className={cn('shrink-0 sm:row-span-2', literary && 'sm:pt-1')}>
            <div className="sm:hidden">{cover('sm')}</div>
            <div className={cn('hidden sm:block', literary ? 'w-36 lg:w-44' : 'w-60')}>{cover('lg')}</div>
          </div>
        )}
        <div
          data-slot="subject-identity"
          className={cn('min-w-0 space-y-2 in-data-[density=compact]:space-y-1.5', literary && 'space-y-3')}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1
              id="subject-heading"
              tabIndex={-1}
              lang={label.lang}
              className={cn(
                'min-w-0 wrap-anywhere text-balance',
                literary
                  ? 'font-work-title text-[1.75rem] leading-[1.06] font-semibold tracking-tight sm:text-[2.75rem] lg:text-[3.35rem]'
                  : 'font-sans text-2xl font-semibold tracking-tight sm:text-4xl in-data-[heading-scale=lg]:sm:text-5xl',
                !label.text && 'text-muted-foreground',
              )}
            >
              {title}
            </h1>
            {label.text && !literary && <LanguageTag lang={label.lang} locale={options.locale} />}
          </div>
          {quiet && (
            <p
              lang={quiet.lang}
              className={cn('wrap-anywhere text-muted-foreground', literary ? 'text-sm' : 'text-base')}
            >
              {quiet.text}
            </p>
          )}
          {designation}
          {facts.length > 0 && (
            <p className="text-sm text-muted-foreground">
              <MetaLine items={facts} />
            </p>
          )}
          {byline && (
            <p data-slot="subject-creators" className="text-sm font-medium">
              {byline}
            </p>
          )}
          <GameLeadFacts />
        </div>
        <div
          data-slot="subject-primary-actions"
          className={cn(
            'col-span-full flex min-w-0 flex-col gap-3',
            showCover && 'sm:col-span-1 sm:col-start-2',
            literary && 'items-start border-t border-border/80 pt-4',
          )}
        >
          {headerActions}
          {purchase}
          {options.subject === subject.id && <BookPersonalRating />}
        </div>
        {!literary && additionalNames}
      </div>
      {options.subject === subject.id && (
        <CharacterRelationshipsSlot
          context={{
            subjectId: subject.id,
            subjectType: subject.type,
            locale: options.locale,
            label: title,
          }}
        />
      )}
    </div>
  );
}

/** Prepare every property once; multiple nodes can share the same subject read. */
function prepareSubject(read: SubjectRead, options: Options, shown: Set<string>): PreparedRead {
  const groups = new Map<string, ReactNode>();
  const relatedLabel = (id: string) =>
    pageText(Object.hasOwn(read.related, id) ? read.related[id]?.labels : {}, options.locale);
  const { reader } = options;
  const original = originalLanguage(read.subject);
  const watches = watchDestinations(read.subject.statements['rezics:watchUrl']);
  const headerMedia = read.summary?.cover?.media;
  let fields: SourceField[] = [];
  const sourcesId = options.encyclopedia?.sourcesId;
  const hasSourceFooter = !!sourcesId || options.overviewSources;
  let hasFootnotes = false;
  const displayedDocuments = new Set<string>();
  const labelFor = (id: string) => {
    const label = relatedLabel(id);
    const fallback =
      options.propertyLabels && Object.hasOwn(options.propertyLabels, id)
        ? options.propertyLabels[id]?.labels
        : undefined;
    return fieldLabel(label.text ? label : pageText(fallback, options.locale), options.locale);
  };
  const qualifierLabels = creditQualifierLabels(options.locale);
  function factQualifiers(statement: Stmt, link: PageLink) {
    const target =
      statement.property.data_type === 'wikibase-item' && statement.value?.type === 'value'
        ? statement.value.content
        : undefined;
    const name = typeof target === 'string' ? relatedLabel(target).text : undefined;
    const qualifiers = statement.qualifiers.flatMap((qualifier) => {
      const id = qualifier.property.id;
      if (id === SPOILER_PROPERTY || SOURCE_TAG_WEIGHT_PROPERTIES.has(id)) return [];
      if (
        hasSourceFooter &&
        id === 'rezics:note' &&
        qualifier.value.type === 'value' &&
        spoilerLevel(statement) <= reader.spoilerLevel
      )
        return [];
      const content = qualifier.value.type === 'value' ? qualifier.value.content : undefined;
      const text = isRecord(content) ? content.text : content;
      if (!visibleCreditQualifier(id, typeof text === 'string' ? text : undefined, name)) return [];
      const shownValue =
        qualifier.property.data_type === 'wikibase-item' &&
        typeof content === 'string' &&
        !relatedLabel(content).text.trim() ? (
          <span>{options.messages.unlabelled}</span>
        ) : (
          inlineValue(watchEvidence(qualifier, watches), read.related, { ...options, link })
        );
      if (shownValue === null) return [];
      const label = Object.hasOwn(qualifierLabels, id) ? { text: qualifierLabels[id], lang: undefined } : labelFor(id);
      return [{ id, label, shownValue }];
    });
    if (!qualifiers.length) return null;
    const fields = (
      <dl className="@container/qualifiers min-w-0 space-y-2 text-sm text-muted-foreground">
        {qualifiers.map(({ id, label, shownValue }, index) => (
          <div
            className={
              Object.hasOwn(qualifierLabels, id)
                ? 'flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1'
                : 'grid min-w-0 grid-cols-1 items-baseline gap-x-3 gap-y-1 @2xl/qualifiers:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]'
            }
            data-property={id}
            key={index}
          >
            <dt lang={label.lang} className="min-w-0 [overflow-wrap:anywhere]">
              {label.text || options.messages.unlabelled}
            </dt>
            <dd className="min-w-0 text-foreground [overflow-wrap:anywhere] [&_a]:inline-flex [&_a]:min-h-11 [&_a]:min-w-11 [&_a]:max-w-full [&_a]:items-center">
              {shownValue}
            </dd>
          </div>
        ))}
      </dl>
    );
    if (qualifiers.length <= 3) return fields;
    return (
      <details className="min-w-0 text-sm" data-slot="fact-qualifiers">
        <NativeDisclosureSummary className="min-h-11 w-fit py-3 text-muted-foreground">
          {m.subject_qualifiers({}, { locale: options.locale as never })} ({qualifiers.length})
        </NativeDisclosureSummary>
        {fields}
      </details>
    );
  }
  const disclosureKey = (statement: Stmt, text?: string) =>
    JSON.stringify([
      read.subject.id,
      read.subject.context,
      read.subject.revision,
      options.locale,
      reader.spoilerLevel,
      statement,
      text,
    ]);
  const records = (() => {
    const value: unknown = Reflect.get(read.subject, 'sourceRecords');
    return Array.isArray(value) ? value : [];
  })();
  const software = read.subject.type === 'schema:SoftwareApplication' || read.subject.type === 'rezics:SoftwareRelease';
  const creatorProperties = software
    ? SOFTWARE_CREATOR_PROPERTIES
    : options.detailLead?.family === 'screen'
      ? ['schema:director', 'schema:creator', 'schema:author']
      : options.detailLead?.family === 'music'
        ? ['schema:byArtist', 'schema:musicBy', 'schema:performer', 'schema:contributor', ...CREATOR_PROPERTIES]
        : CREATOR_PROPERTIES;
  const named: Record<string, Creator[]> = {};
  const dates: Record<string, ReactNode> = {};
  const dateProperties = read.subject.type === 'schema:Event' ? eventStart : DATE_PROPERTIES;
  const bookForms: string[] = [];
  const editionFacts: string[] = [];

  const presentable = (statement: Stmt): ReactNode => {
    const { value, property } = statement;
    if (value.type === 'value' && property.data_type === 'media') {
      // Keep the header's selected cover singular; every other assertion owns its actual media.
      if (value.content === headerMedia) return null;
      const label = fieldLabel(relatedLabel(property.id), options.locale);
      return (
        <SubjectArtwork
          subject={read.subject.id}
          statement={statement}
          title={pageText(read.subject.labels, options.locale, original).text || options.messages.unlabelled}
          propertyLabel={label.text || options.messages.unlabelled}
          suitability={reader.suitability}
          locale={options.locale}
        />
      );
    }
    if (value.type === 'value' && property.data_type === 'document') {
      const content = value.content;
      const document = statementDocument(read.subject.id, statement, read.documents);
      if (!isRecord(content) || document === undefined || typeof content.language !== 'string')
        return <span>{m.candidate_value_unavailable({}, { locale: options.locale as never })}</span>;
      if (sourcesId) displayedDocuments.add(statement.id);
      const footerNotes =
        !!sourcesId && document.doc.content?.some((block) => block.type === 'footnoteDefinition') === true;
      if (footerNotes) hasFootnotes = true;
      const lang = content.language === options.locale ? undefined : content.language;
      return (
        <div className="space-y-1">
          <DocumentValue
            footerNotes={footerNotes}
            document={document}
            lang={lang}
            locale={options.locale}
            labels={options.labels}
          />
          <LanguageTag lang={content.language} locale={options.locale} />
        </div>
      );
    }
    return inlineValue(watchEvidence(statement, watches), read.related, options);
  };

  for (const [property, all] of Object.entries(read.subject.statements)) {
    const translator = property === editionTranslatorProperty ? options.editionTranslator : undefined;
    let chosen: Stmt[];
    if (all.some((statement) => statement.property.data_type === 'document')) {
      const candidate = pageDocumentReferences(read.subject, [property], options.locale)[0]?.candidate;
      chosen = candidate ? (all as unknown as Stmt[]).filter((statement) => statement.id === candidate) : [];
    } else {
      chosen = bestRank(all as unknown as Stmt[]);
    }
    if (!chosen.length) continue;
    // A document-valued property contributes only its selected public candidate to the page.
    const documents = chosen.flatMap((statement) =>
      statement.value?.type === 'value' &&
      statement.property.data_type === 'document' &&
      isRecord(statement.value.content) &&
      typeof statement.value.content.language === 'string'
        ? [statement.value.content.language]
        : [],
    );
    if (documents.length > 1) {
      const language = pickLanguage(documents, options.locale, original);
      chosen = chosen.filter((statement) => {
        const content = statement.value?.content;
        return !isRecord(content) || content.language === language;
      });
    }
    const label = translator
      ? pageText(translator.definitions.properties[property]?.labels, options.locale)
      : options.encyclopedia
        ? detailFieldLabel(property, labelFor(property), options.locale)
        : relatedLabel(property);
    const blocked = translator && translator.state !== 'admitted' ? translator.state : undefined;
    const preview = blocked
      ? []
      : options.overview && !translator
        ? SOURCE_PREVIEWS.has(property)
          ? chosen.filter((statement) => spoilerLevel(statement) <= reader.spoilerLevel).slice(0, 5)
          : chosen.slice(0, 3)
        : chosen;
    const evidence: SourceField['facts'] = [];
    const values = preview.flatMap((statement) => {
      const snakValue = statement.value;
      const value = !snakValue ? (
        <span>{m.candidate_value_unavailable({}, { locale: options.locale as never })}</span>
      ) : translator ? (
        <EditionTranslatorCredit
          edition={read.subject}
          statement={statement}
          related={read.related}
          scope={translator}
          locale={options.locale}
          link={options.link}
          detailQualifiers={hasSourceFooter ? (link) => factQualifiers(statement, link) : undefined}
        />
      ) : (
        presentable(statement)
      );
      // A value the page cannot present, such as a language with no name, stays out of the reading view.
      if (value === null) return [];
      const gated = spoilerLevel(statement) > reader.spoilerLevel;
      const content = snakValue?.type === 'value' ? snakValue.content : undefined;
      const fact = snakValue && !gated ? sourceFact(statement, read.related, labelFor, true, watches)[0] : undefined;
      if (fact) {
        evidence.push(fact);
        // Explicit source material has one home. Preserve unknown and withheld states in the fact reader.
        if (hasSourceFooter && SOURCE_PREVIEWS.has(property) && snakValue?.type === 'value') return [];
        if (
          sourcesId &&
          (fact.citations.length || fact.qualifiers.some(({ snak }) => snak.property.id === 'rezics:note'))
        )
          fact.readingAnchor = `${sourcesId}-value-${fields.length}-${evidence.length - 1}`;
      }
      if (!gated) {
        if (creatorProperties.includes(property) && statement.property.data_type === 'wikibase-item') {
          if (typeof content === 'string') {
            const entry = Object.hasOwn(read.related, content) ? read.related[content] : undefined;
            const id = entry?.redirect ?? content;
            const name = pageText(entry?.labels, options.locale).text;
            if ((!software && !options.detailLead) || name)
              (named[property] ??= []).push({
                id: statement.id,
                ...(software ? { role: labelFor(property) } : {}),
                name,
                node: (property === 'schema:author' ? authorLink : itemLink)(id, entry?.labels, options),
              });
          }
        }
        if (options.bookLead && statement.rank !== 'deprecated') {
          if (options.bookLead.edition && typeof content === 'string') {
            const datatype = statement.property.data_type;
            if (property === 'schema:inLanguage' && datatype === 'string') {
              const language = languageName(content, options.locale);
              if (language) editionFacts.push(language);
            }
            if (property === 'wdt:P437' && datatype === 'wikibase-item' && Object.hasOwn(read.related, content)) {
              const format = pageText(read.related[content]?.labels, options.locale).text;
              if (format) editionFacts.push(format);
            }
            if (property === 'schema:isbn' && datatype === 'external-id' && content.trim())
              editionFacts.push(
                m
                  .library_goodreads_isbn({ value: content }, { locale: options.locale as never })
                  .replaceAll(' ', '\u00a0'),
              );
          }
          if (property === 'wdt:P7937' && typeof content === 'string' && Object.hasOwn(read.related, content)) {
            const form = pageText(read.related[content]?.labels, options.locale).text;
            if (form) bookForms.push(form);
          }
        }
        if (dateProperties.includes(property) && isRecord(content) && !(property in dates)) {
          const occurrence = dateProperties === eventStart && eventDateLabel(statement, options.locale);
          const date = timeText(content, options.locale);
          if (date)
            dates[property] =
              occurrence || (options.naturalDates ? <ReadingDate value={content} locale={options.locale} /> : date);
        }
      }
      const qualifiers = !translator && factQualifiers(statement, options.link);
      const body = (
        <>
          {value}
          {fact?.readingAnchor && fact.display !== 'document' && <DetailMarkers fact={fact} locale={options.locale} />}
          {!TAG_PROPERTY_SET.has(property) && <SourceTagWeight statement={statement} locale={options.locale} />}
          {qualifiers}
        </>
      );
      // Keep media, source links and standalone credit disclosures out of the concealed preview.
      const delayBody = SOURCE_PREVIEWS.has(property) || statement.property.data_type === 'document' || !!translator;
      return [
        <FactValue
          key={statement.id}
          {...(read.subject.type === 'schema:Recipe' && !gated
            ? { 'data-recipe-current-statement': statement.id }
            : {})}
          id={fact?.readingAnchor}
          tabIndex={fact?.readingAnchor || read.subject.type === 'schema:Recipe' ? -1 : undefined}
          className="scroll-mt-32 focus-visible:outline-2 focus-visible:outline-ring space-y-2 [&_a]:inline-flex [&_a]:max-w-full [&_a]:items-center"
        >
          {snakValue?.type === 'value' && statement.property.data_type === 'media' ? (
            <SubjectArtworkDisclosure
              identity={JSON.stringify([read.subject.id, read.subject.context, options.locale, statement])}
              spoilerLevel={reader.spoilerLevel}
              gated={gated}
              label={options.messages.spoilerShow}
              hideLabel={options.labels.spoilerHide}
            >
              {body}
            </SubjectArtworkDisclosure>
          ) : gated ? (
            <SpoilerBlur
              key={disclosureKey(statement)}
              label={options.messages.spoilerShow}
              hideLabel={options.labels.spoilerHide}
              defer
              placeholder={
                delayBody ? undefined : (
                  <div className="space-y-2">
                    {value}
                    {qualifiers}
                  </div>
                )
              }
            >
              <div className="space-y-2">{body}</div>
            </SpoilerBlur>
          ) : (
            body
          )}
        </FactValue>,
      ];
    });
    if (evidence.length)
      fields.push({ property, label: options.encyclopedia ? label : labelFor(property), facts: evidence });
    if (!values.length && !blocked) continue;
    groups.set(
      property,
      <FactRow
        key={property}
        label={fieldLabel(label, options.locale).text || options.messages.unlabelled}
        labelLang={label.lang}
        annotation={
          evidence[0]?.statement && displayedDocuments.has(evidence[0].statement) ? (
            <DetailMarkers fact={evidence[0]} locale={options.locale} />
          ) : undefined
        }
        className={
          options.encyclopedia && chosen[0]?.property.data_type === 'document'
            ? 'sm:grid-cols-1 [&>dd]:text-base [&>dd]:leading-relaxed [&>dd]:sm:col-start-1'
            : undefined
        }
        href={options.overview && options.subject === read.subject.id && !blocked ? options.detailsHref : undefined}
      >
        {blocked ? (
          <FactValue>
            <LiteraryStatus state={blocked} locale={options.locale} />
          </FactValue>
        ) : (
          values
        )}
      </FactRow>,
    );
  }
  if (sourcesId) {
    // Number sources in the order the reader encounters their topics, followed by footer-only resources.
    const visible = new Map(
      fields.filter(({ property }) => groups.has(property)).map((field) => [field.property, field]),
    );
    const sections = detailSections(
      read.subject.type,
      visible,
      (property) => read.subject.statements[property]?.[0]?.property.data_type ?? '',
    );
    fields = [
      ...sections.flatMap(({ content }) => content),
      ...fields.filter(({ property }) => !visible.has(property)),
    ];
  }
  const readingSources = sourcesId ? detailSources(sourcesId, fields, hasFootnotes) : undefined;
  const keywords = TAG_PROPERTIES.flatMap((property) =>
    bestRank(
      (Object.hasOwn(read.subject.statements, property) ? read.subject.statements[property] : []) as Stmt[],
    ).flatMap((statement) => {
      if (statement.value.type !== 'value' || typeof statement.value.content !== 'string') return [];
      const id = statement.value.content;
      const entry = Object.hasOwn(read.related, id) ? read.related[id] : undefined;
      const label = pageText(entry?.labels, options.locale);
      if (!entry || !label.text) return [];
      return [{ statement, text: label.text, node: itemLink(entry.redirect ?? id, entry.labels, options) }];
    }),
  );
  const visibleKeywords = keywords.filter(({ statement }) => spoilerLevel(statement) <= reader.spoilerLevel);
  const spoilerKeywords = keywords.filter(({ statement }) => spoilerLevel(statement) > reader.spoilerLevel);
  const tagList = (items: typeof keywords, gated: boolean) => {
    const preview = options.overview ? items.slice(0, 6) : items;
    if (!preview.length) return null;
    return (
      <ul
        data-slot={gated ? 'subject-spoiler-tags' : 'subject-tags'}
        aria-label={m.subject_tags({}, { locale: options.locale as never })}
        className="flex flex-wrap gap-2"
      >
        {preview.map(({ statement, node, text }) => {
          const tag = (withEvidence: boolean) => (
            <span className="inline-flex flex-wrap items-center gap-x-2 rounded-full border border-border px-2.5 py-0.5 text-sm">
              {node}
              {withEvidence && <SourceTagWeight statement={statement} locale={options.locale} />}
            </span>
          );
          return (
            <li key={statement.id}>
              {gated ? (
                <SpoilerBlur
                  key={disclosureKey(statement, text)}
                  label={options.messages.spoilerShow}
                  hideLabel={options.labels.spoilerHide}
                  defer={statement.qualifiers.some(({ property }) => SOURCE_TAG_WEIGHT_PROPERTIES.has(property.id))}
                  placeholder={tag(false)}
                >
                  {tag(true)}
                </SpoilerBlur>
              ) : (
                tag(true)
              )}
            </li>
          );
        })}
      </ul>
    );
  };
  const tags = keywords.length ? (
    <>
      {tagList(visibleKeywords, false)}
      {tagList(spoilerKeywords, true)}
    </>
  ) : null;
  const creators =
    options.bookLead && options.subject === read.subject.id
      ? bookCreators(read, options)
      : (named[creatorProperties.find((property) => named[property]?.length) ?? ''] ?? []).slice(
          0,
          options.detailLead ? undefined : MAX_CREATORS,
        );
  const date = dates[dateProperties.find((property) => property in dates) ?? ''] ?? null;
  return {
    header: subjectHeader(
      read,
      creators,
      date,
      options,
      options.bookLead && (
        <BookPublication
          forms={options.bookLead.edition ? editionFacts : bookForms}
          published={dates['schema:datePublished']}
          edition={options.bookLead.edition}
          locale={options.locale}
        />
      ),
    ),
    groups,
    tags,
    ...(options.encyclopedia
      ? {
          encyclopedia: (
            <DetailSourcesContext value={readingSources}>
              <SubjectEncyclopedia
                key={JSON.stringify([
                  read.subject.id,
                  read.subject.context,
                  read.subject.revision,
                  options.locale,
                  reader.spoilerLevel,
                  reader.suitability,
                ])}
                subject={read.subject}
                title={pageText(read.subject.labels, options.locale, original).text || options.messages.unlabelled}
                locale={options.locale}
                rows={groups}
                sourcesId={fields.length || records.length || read.summary?.cover?.credit ? sourcesId : undefined}
              />
            </DetailSourcesContext>
          ),
        }
      : { more: [...groups].filter(([property]) => !shown.has(property)).map(([, group]) => group) }),
    sources: {
      credit: coverSource(read.summary?.cover),
      records,
      selection: {
        id: read.subject.id,
        revision: read.subject.revision,
        related: read.related,
        fields,
        watches,
        labelFor,
        detailSources: readingSources,
      },
    },
  };
}

/** The nodes of one type anywhere in the document, in document order. */
function nodesOfType(content: readonly unknown[], type: string): { id: string; props: Record<string, unknown> }[] {
  return content.flatMap((node) => {
    if (!isRecord(node) || !isRecord(node.props)) return [];
    const nested = Object.values(node.props).flatMap((value) => (Array.isArray(value) ? nodesOfType(value, type) : []));
    return [
      ...(node.type === type && typeof node.props.id === 'string' ? [{ id: node.props.id, props: node.props }] : []),
      ...nested,
    ];
  });
}

export function PageData({
  locale,
  pageLabel,
  subject = null,
  subjectType,
  subjectLabel,
  currentHref,
  pageTarget,
  context,
  continuation,
  viewer,
  releaseDigest,
  propertyLabels,
  editionTranslator,
  listTarget,
  listHref,
  memberHref,
  fullList,
  listCursor,
  realm,
  cacheReader,
  account,
  accountProfile,
  operator,
  base,
  document,
  streamDocument,
  selectedStream,
  reads,
  messages,
  link = PlainLink,
  reader: preferences,
  typeLabel,
  ratio,
  relations = {},
  directions,
  headerActions,
  designation,
  bookLead,
  readingView,
  readerPreferencesPending,
  reviewNode,
  reviewsHref,
  charactersHref,
  software,
  detailsHref,
  detailLead,
  contentLanguage,
  pageSource,
  appendCoverSources,
  children,
}: {
  locale: string;
  pageLabel?: string;
  subject?: string | null;
  subjectType?: string | undefined;
  subjectLabel?: string;
  currentHref?: string | undefined;
  pageTarget?: MemberPageTarget | undefined;
  context?: SelectedContext | undefined;
  continuation?: PageContinuation | undefined;
  viewer?: {
    state: 'anonymous' | 'account';
    account?: string;
    context: string;
    actions: { statementPropose: 'allowed' | 'denied' | 'unavailable' };
  };
  releaseDigest?: string;
  propertyLabels?: Record<string, { labels?: Record<string, string> }> | undefined;
  editionTranslator?: EditionTranslatorScope | undefined;
  listTarget?: TypeListTarget | undefined;
  listHref?: (node: string, cursor?: string) => string | undefined;
  memberHref?: (subject: { id: string; label: string }) => string;
  fullList?: string | undefined;
  listCursor?: string | undefined;
  realm?: string | undefined;
  cacheReader?: string | null | undefined;
  /** The account of an agent page, and the address of its overview. */
  account?: { id: string; handle: string };
  accountProfile?: AccountProfile | undefined;
  operator?: { id: string; handle: string | null; displayName: string | null };
  base?: string;
  document: PageDocument;
  /** The selected stream's render document. Reads still use the full template. */
  streamDocument?: PageDocument | undefined;
  selectedStream?: string | undefined;
  reads: Record<string, { status: number; body: unknown; retryAt?: number; headers?: Record<string, string> }>;
  messages: PageMessages;
  link?: PageLink;
  reader?: Reader;
  typeLabel?: string;
  ratio?: Frame['ratio'];
  /** How each relation property reads from this page, from the definition release. */
  relations?: Record<string, RelationDefinition>;
  /** Native admission for the page's exact released relation directions. */
  directions?: ReleasedRelationDirectionResult[];
  /** Subject-only actions placed alongside the title in its header. */
  headerActions?: ReactNode;
  designation?: ReactNode;
  bookLead?: Options['bookLead'];
  contentLanguage?: string;
  /** Only Overview bounds fact previews; Details retains every admitted value. */
  readingView?: string;
  readerPreferencesPending?: boolean;
  reviewNode?: string | undefined;
  reviewsHref?: string | undefined;
  charactersHref?: string | undefined;
  software?: SoftwareOverviewReading | undefined;
  detailLead?: Options['detailLead'];
  detailsHref?: string | undefined;
  /** The caller page owns its artwork and its public link sections. Equal replacements start a new visit. */
  pageSource?: object;
  /** Standalone templates can omit the Sources slot for their primary cover or synopsis. */
  appendCoverSources?: boolean;
  children?: ReactNode;
}) {
  const reader = preferences ?? defaultReader;
  const readingDomain = useContext(ReadingDomainContext);
  // Page documents have already passed the composition contract at the kernel boundary.
  const composition = document as CompositionDocument;
  // A new Section retires RelationStream, including an anchor between pointerdown and click.
  // Keep the initial public link stable while this exact page is still mounted.
  const publicSource =
    subject &&
    readingView === 'appearances' &&
    !account &&
    !realm &&
    (!context || context.population.kind === 'global') &&
    cacheReader === null &&
    viewer?.state !== 'account' &&
    !continuation
      ? pageSource
      : undefined;
  const initial = useMemo(() => {
    if (!publicSource) return;
    const plan = planReads(platformRegistry, composition, {
      subject,
      account: null,
      ...(context ? { context } : {}),
    });
    const links = new Map<string, { result: (typeof reads)[string]; section: Extract<Section, { ok: true }> }>();
    for (const [id, key] of Object.entries(plan.nodes)) {
      const read = plan.reads[key];
      const result = Object.hasOwn(reads, key) ? reads[key] : undefined;
      // Leave continuations, failures and owner-bound reads on their ordinary lifetimes.
      if (read?.kind === 'links' && result?.status === 200 && isRecord(result.body) && result.body.next === null)
        links.set(id, { result, section: { ok: true, read, body: result.body } });
    }
    return { plan, links };
  }, [publicSource, composition, subject, context, reads]);
  const plan =
    initial?.plan ??
    planReads(platformRegistry, composition, {
      subject,
      stream: selectedStream,
      account: account ?? null,
      ...(context ? { context } : {}),
      ...(continuation ? { continuation } : {}),
    });
  const shown = new Set(shownProperties(composition));
  // The platform Details templates place optional named facts, then the remainder and Sources.
  // Only combine adjacent nodes bound to one read. A custom layout keeps its own placements.
  const offset = composition.content[0]?.type === 'Statements' ? 1 : 0;
  const remainder = composition.content[offset];
  const sourceNode = composition.content[offset + 1];
  const encyclopediaKey =
    readingView === 'details' &&
    subject &&
    !account &&
    remainder?.type === 'MoreStatements' &&
    (!sourceNode || sourceNode.type === 'Sources') &&
    composition.content.length <= offset + 2 &&
    composition.content.every((node) => plan.nodes[node.props.id] === plan.nodes[remainder.props.id])
      ? plan.nodes[remainder.props.id]
      : undefined;
  const overviewSources = readingView === 'overview' && !account && nodesOfType(composition.content, 'Sources');
  const primaryStatements = nodesOfType(composition.content, 'Statements')[0];
  const templateFacts = primaryStatements?.props.properties;
  const bookFacts =
    bookLead && primaryStatements && Array.isArray(templateFacts)
      ? [
          ...new Set([
            ...templateFacts.slice(0, 8),
            ...(bookLead.edition ? BOOK_EDITION_FACT_PROPERTIES : BOOK_FACT_PROPERTIES).filter(
              (property) => !shown.has(property),
            ),
          ]),
        ]
      : undefined;
  if (bookFacts) for (const property of bookFacts) shown.add(property);
  const resolved = { ...subjectMessages, ...messages };
  const labels: ValueLabels = {
    spoilerShow: resolved.spoilerShow,
    spoilerHide: m.subject_spoiler_hide({}, { locale: locale as never }),
    documentSpoiler: resolved.documentSpoiler,
    cover: {
      withheld: resolved.coverWithheld,
      reveal: resolved.coverReveal,
      credit: resolved.coverCredit,
      via: resolved.coverVia,
    },
  };
  const options: Options = {
    locale,
    ...(subject ? { subject } : {}),
    messages: resolved,
    link,
    reader,
    frame: { ...(typeLabel ? { typeLabel } : {}), ...(ratio ? { ratio } : {}) },
    labels,
    overview: readingView === 'overview',
    detailsHref,
    naturalDates: !!detailLead || readingDomain !== undefined,
    literaryOverview: readingDomain === 'book',
    software,
    detailLead,
    bookLead,
    propertyLabels,
    ...(headerActions ? { headerActions } : {}),
    ...(designation ? { designation } : {}),
  };
  const prepared = new Map<string, PreparedRead>();
  let overviewSubjectLabel = subjectLabel;
  let overviewRelated: Related | undefined;
  let sources: Sources | null = null;
  let artworkRelease: unknown;
  let artworkContext: unknown;
  for (const [key, planned] of Object.entries(plan.reads)) {
    const result = Object.hasOwn(reads, key) ? reads[key] : undefined;
    if (result?.status !== 200 || !isRecord(result.body)) continue;
    if (planned.kind === 'subject' && isRecord(result.body.subject) && isRecord(result.body.related)) {
      const read = prepareSubject(
        result.body as SubjectRead,
        planned.id === subject
          ? {
              ...options,
              overviewSources:
                !!overviewSources &&
                result.body.subject.id === subject &&
                (!!pageSource || overviewSources.some(({ id }) => plan.nodes[id] === key)),
              ...(key === encyclopediaKey &&
              result.body.subject.id === subject &&
              (!context || context.id === result.body.subject.context)
                ? {
                    encyclopedia: { sourcesId: sourceNode?.props.id ?? 'subject-sources' },
                    naturalDates: true,
                  }
                : {}),
              ...(editionTranslator ? { editionTranslator } : {}),
              ...(contentLanguage ? { contentLanguage } : {}),
            }
          : options,
        shown,
      );
      prepared.set(key, read);
      if (planned.id === subject) {
        artworkRelease = (result.body as SubjectRead).subject.release;
        artworkContext = (result.body as SubjectRead).subject.context;
        overviewRelated = result.body.related as Related;
        sources = read.sources ?? null;
        if (overviewSubjectLabel === undefined) {
          const body = result.body as SubjectRead;
          overviewSubjectLabel =
            pageText(body.subject.labels, locale, originalLanguage(body.subject)).text || resolved.unlabelled;
        }
      }
    }
  }
  const nodes = new Map<string, PreparedRead>();
  for (const [id, key] of Object.entries(plan.nodes)) {
    const read = prepared.get(key);
    if (read) nodes.set(id, read);
  }
  const appearance = isRecord(composition.root.props.appearance) ? composition.root.props.appearance : {};
  const token =
    typeof appearance.cover === 'string' && Object.hasOwn(tokenRatios, appearance.cover) ? appearance.cover : '';
  const zoneRatio = token ? tokenRatios[token] : undefined;
  const sections = new Map<string, Section>();
  for (const [id, key] of Object.entries(plan.nodes)) {
    const planned = plan.reads[key];
    const result = Object.hasOwn(reads, key) ? reads[key] : undefined;
    if (!planned) continue;
    const retained = initial?.links.get(id);
    if (
      retained &&
      retained.result === result &&
      result?.status === 200 &&
      retained.section.body === result.body &&
      retained.section.body.next === null
    ) {
      sections.set(id, retained.section);
      continue;
    }
    sections.set(
      id,
      result?.status === 200 && isRecord(result.body)
        ? {
            ok: true,
            read: planned,
            body: result.body,
            ...(prepared.get(key)?.sources ? { sources: prepared.get(key)!.sources! } : {}),
          }
        : {
            ok: false,
            status: result?.status,
            ...(isRecord(result?.body) && typeof result.body.code === 'string' ? { code: result.body.code } : {}),
            ...(result?.headers?.['retry-after'] ? { retryAfter: result.headers['retry-after'] } : {}),
            ...(result?.retryAt !== undefined ? { retryAt: result.retryAt } : {}),
          },
    );
  }
  const profile =
    accountProfile ??
    Object.entries(plan.reads).flatMap(([key, planned]) =>
      planned.kind === 'account' && reads[key]?.status === 200 ? [accountOf(reads[key].body)] : [],
    )[0];
  // A linked subject or a list of recommendations cannot supply the page's own cover.
  const placesPrimary = (type: 'Cover' | 'SubjectHeader' | 'Sources' | 'Summary') =>
    nodesOfType(composition.content, type).some(({ id }) => nodes.get(id)?.sources === sources);
  // A full Subject page supplies its own fallback after the reading. Standalone Details needs the same target.
  const needsPrimarySources =
    sources &&
    !placesPrimary('Sources') &&
    ((!pageSource && !!sources.selection?.detailSources) ||
      (appendCoverSources &&
        (placesPrimary('Summary') ||
          (sources.credit && (placesPrimary('Cover') || (!profile && placesPrimary('SubjectHeader')))))));
  // About gathers the first Statements node's facts and the tags after the summary, when the page places a Summary.
  const firstStatements = primaryStatements;
  const firstSummary = nodesOfType(composition.content, 'Summary')[0];
  const aboutRead = firstStatements ? nodes.get(firstStatements.id) : undefined;
  const about =
    !detailLead && (!readingDomain || readingDomain === 'book') && firstStatements && firstSummary
      ? {
          statements: firstStatements.id,
          bookDetails: !!bookLead,
          facts: statementList(
            aboutRead,
            bookFacts ?? (options.overview && Array.isArray(templateFacts) ? templateFacts.slice(0, 8) : templateFacts),
            'subject-facts',
          ),
          tags: readingDomain ? null : (aboutRead?.tags ?? null),
        }
      : undefined;
  const overviewValue: OverviewValue = {
    locale,
    ...(sources && placesPrimary('Summary') ? { hasSynopsis: true } : {}),
    ...(detailLead?.compactWatch && detailLead.video ? { summaryInDescription: true } : {}),
    ...(contentLanguage ? { contentLanguage } : {}),
    // Public pages intentionally use a null reader partition; do not interpret that as a missing page identity.
    cacheReader: cacheReader ?? null,
    pageTarget: pageTarget ?? listTarget,
    subject,
    ...(subjectType !== undefined ? { subjectType } : {}),
    ...(currentHref !== undefined ? { currentHref } : {}),
    ...(overviewSubjectLabel !== undefined ? { subjectLabel: overviewSubjectLabel } : {}),
    ...(account ? { account } : {}),
    ...(base !== undefined ? { agentBase: base } : {}),
    ...(profile ? { profile } : {}),
    ...(operator ? { operator } : {}),
    link,
    reader,
    labels,
    unlabelled: resolved.unlabelled,
    spoilerShow: resolved.spoilerShow,
    details: resolved.details,
    ...(readingView ? { readingView } : {}),
    readerPreferencesPending,
    reviewNode,
    reviewsHref,
    charactersHref,
    cover: resolved.cover,
    coverVia: resolved.coverVia,
    source: resolved.source,
    licence: resolved.licence,
    sources: resolved.sources,
    sections,
    ...(context ? { context } : {}),
    ...(realm ? { realm } : {}),
    ...(about ? { about } : {}),
    relations,
    ...(directions !== undefined ? { relationDirections: directions } : {}),
    // The first rendered group owns the section. A selected stream can remove the original first group.
    relationNodes: nodesOfType((streamDocument ?? document).content, 'RelationGroups'),
    ...(viewer ? { viewer } : {}),
    ...(releaseDigest ? { releaseDigest } : {}),
    ...(overviewRelated
      ? {
          renderCandidateValue: (snak: Snak & { id?: string }, candidateSubject: string, candidateLink?: PageLink) => (
            <CandidateValue
              snak={snak}
              related={overviewRelated!}
              locale={locale}
              subject={candidateSubject}
              link={candidateLink ?? link}
            />
          ),
          candidatePropertyLabel: (propertyId: string) => {
            const released =
              propertyLabels && Object.hasOwn(propertyLabels, propertyId)
                ? pageText(propertyLabels[propertyId]?.labels, locale)
                : undefined;
            if (released?.text) return fieldLabel(released, locale).text;
            const relatedLabels = Object.hasOwn(overviewRelated!, propertyId)
              ? overviewRelated![propertyId]?.labels
              : {};
            return fieldLabel(pageText(relatedLabels, locale), locale).text || resolved.unlabelled;
          },
        }
      : {}),
    ...(zoneRatio ? { ratio: zoneRatio } : {}),
    ...(ratio ? { frameRatio: ratio } : {}),
    ...(listHref ? { listHref } : {}),
    ...(memberHref ? { memberHref } : {}),
  };
  return (
    <StatementReadingBinding>
      <SubjectArtworkBoundary
        source={pageSource ?? reads}
        identity={JSON.stringify([
          subject,
          currentHref,
          pageTarget,
          context,
          artworkContext,
          continuation,
          artworkRelease,
          cacheReader,
          locale,
          readingView,
        ])}
        preferences={preferences}
        label={overviewSubjectLabel || pageLabel || resolved.unlabelled}
      >
        <overview.OverviewRoot value={overviewValue} PageValue={CandidateValue}>
          <CharacterReadingBinding>
            <TypeListContext.Provider
              value={{
                ...(listTarget ? { target: listTarget } : {}),
                ...(fullList ? { full: fullList } : {}),
                ...(listCursor !== undefined ? { cursor: listCursor } : {}),
                ...(listHref ? { listHref } : {}),
                ...(memberHref ? { memberHref } : {}),
              }}
            >
              <PageContext.Provider
                value={{
                  locale,
                  messages: resolved,
                  nodes,
                  subject,
                  agentHeader: profile !== undefined,
                  sources,
                  link,
                  ...(zoneRatio ? { ratio: zoneRatio } : {}),
                }}
              >
                {children}
                {needsPrimarySources && (
                  <div className="mt-8 min-w-0">
                    <SubjectSources />
                  </div>
                )}
              </PageContext.Provider>
            </TypeListContext.Provider>
          </CharacterReadingBinding>
        </overview.OverviewRoot>
      </SubjectArtworkBoundary>
    </StatementReadingBinding>
  );
}

/** Keep the public bibliography below the reading and editing controls, even when they are folded. */
export function SubjectSources() {
  const { sources } = useContext(PageContext);
  const value = useContext(OverviewContext);
  if (!value) return null;
  if (sources && value.subject) return <SourcesSection value={value} sources={sources} />;
  if (value.account && value.profile?.id === value.account.id && value.profile.avatar?.credit)
    return <SourcesSection value={value} sources={{ credit: null, records: [] }} />;
  return null;
}

function useNodeRead(id: unknown) {
  return useContext(PageContext).nodes.get(typeof id === 'string' ? id : '');
}

/** The subject's header, unless the page is an agent's and shows the account's own presentation instead. */
function SubjectHeader(props: Record<string, unknown>) {
  const read = useNodeRead(props.id);
  return useContext(PageContext).agentHeader ? null : (read?.header ?? null);
}

function statementList(read: PreparedRead | undefined, properties: unknown, slot: string): ReactNode {
  const named = Array.isArray(properties) ? properties : [];
  const groups = named.flatMap((property) =>
    typeof property === 'string' && read?.groups?.has(property) ? [read.groups.get(property)] : [],
  );
  return groups.length ? <FactRows data-slot={slot}>{groups}</FactRows> : null;
}

function Statements(props: Record<string, unknown>) {
  const read = useNodeRead(props.id);
  // About shows the facts of the first Statements node when the page has a summary.
  if (useContext(OverviewContext)?.about?.statements === props.id || read?.encyclopedia) return null;
  return statementList(read, props.properties, 'subject-facts');
}

function MoreStatements(props: Record<string, unknown>) {
  const read = useNodeRead(props.id);
  if (read?.encyclopedia) return read.encyclopedia;
  const groups = read?.more;
  return groups?.length ? <FactRows>{groups}</FactRows> : null;
}

export const dataComponents = {
  Members,
  Cover: overview.Cover,
  AccountIdentity: accounts.AccountIdentity,
  AccountPosts: accounts.AccountPosts,
  AccountThreads: accounts.AccountThreads,
  AccountCollections: accounts.AccountCollections,
  Summary: overview.Summary,
  RelationGroups: overview.RelationGroups,
  OutgoingRelations: overview.OutgoingRelations,
  Appearances: overview.Appearances,
  Credits: overview.Credits,
  RatingSummary: overview.RatingSummary,
  ThreadList: overview.ThreadList,
  ReviewList: overview.ReviewList,
  CollectionList: overview.CollectionList,
  ReactionSummary,
  Sources: overview.Sources,
  SubjectHeader,
  Statements,
  MoreStatements,
  SubjectList: overview.SubjectList,
  TypeList,
};
