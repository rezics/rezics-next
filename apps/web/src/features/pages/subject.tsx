import { FicLink } from '../catalogue/fic-link';
import { CollectionVisitLink, SubjectVisitLink } from './collection-visit-link';
export { PageReadError, pageReadError } from './page-read-failure';
import { PageStreamHeadingContext } from './view-heading';
import { literaryReaderType, relatedWorkDirectory, relatedWorkProperties } from '@rezics/composition';
import { relationDefinitions } from '../../subject/relations';
import { SubjectStreamDirectory, selectedStreamDocument } from './subject-streams';
import './subject-page-render-binding';
import { videoSource } from '../../video/passage';
import { VideoComments, VideoCommentButton } from '../../video/comments';
import { WatchLayout } from '../../video/watch-layout';
import { subjectPresentation } from './subject-presentation';
import {
  VideoDiscussion,
  VideoOverview,
  VideoRecommendations,
  videoTools,
  videoType,
} from '../catalogue/subject-gallery/reading';
import { SubjectArtworkSession } from '../catalogue/subject-artwork/session';
import { isAssetShelf } from '../../library/asset-shelf';
import { AssetDiscovery, AssetLead, AssetOverview, assetDetail, projectAsset } from './asset-overview';
import { isAssetProfile } from './asset-publication';
import { ReferenceFacts, RecipeMethod } from './reference-overview';
import { PlatformOverview } from './platform-overview';
import { subjectCatalogueTagDefinitions } from './subject-catalogue-metadata/index';
import { WorkNamesEntry } from '../catalogue/work-names/entry';
import { GameProfileEntry, gameProfileEntry } from '../catalogue/game-profile-entry';
import { GameOverview } from './work-reading-binding';
import { gameReleaseType } from '../catalogue/work-release-cards';
import { GameReleasePackages } from '../catalogue/game-reader/reading/lead';
import { GameContents, GameReleaseLinks } from '../catalogue/game-reader/entry';
import { gameOverviewMedia } from '../catalogue/game-reader/reading/gallery';
import { AboutPost, AboutPostProvider, ReviewSummarySelection } from '../../about-post';
import { subjectIntroduction } from '../../subject/about-selection';
import { gameOverviewInitial } from './game-overview';
import {
  gameReaderEntry,
  gameReaderFacts,
  type GameReaderRead,
  type GameStatement,
} from '../catalogue/game-reader/model';
import { EditorialEntry, FirstSubjectCorrections } from '../catalogue/editorial-entry';
import { AddonProfileEntry } from '../catalogue/addon-profile-entry';
import { SubjectFactsEntry } from '../catalogue/subject-facts-entry';
import { SubjectChangesLink, SubjectHistoryLink } from '../catalogue/subject-changes-link';
import { SoftwareAlternatives } from '../catalogue/software-alternatives/entry';
import { SubjectComparison } from '../catalogue/subject-comparison/entry';
import { CreateSubjectEntry } from '../catalogue/create-subject-entry';
import { AuthoredFieldEntry } from '../catalogue/authored-field-entry';
import { RecipeEditorEntry } from '../catalogue/recipe-editor-entry';
import { CharacterProfileEntry } from '../catalogue/character-profile-entry';
import { CharacterRelationshipsEntry } from '../catalogue/character-relationships/entry';
import { ScreenPartEntry } from '../catalogue/work-parts-entry';
import { ScreenProfileEntry } from '../catalogue/screen-profile-entry';
import { screenEpisodeReturnTarget } from '../catalogue/screen-episode-reader/navigation';
import { ScreenProfileOverview } from '../catalogue/screen-profile-reader';
import { CatalogueFileOverview, CatalogueFileReturnLink } from '../catalogue/catalogue-file-reader/reader';
import { catalogueFileSourceId, fileEvidenceAt } from '../catalogue/catalogue-file-reader/navigation';
import { isScreenType, musicReleaseEntry, recordingType } from '../catalogue/contract/media-types';
import { softwareOverviewReading } from '../catalogue/software-overview/model';
import { SoftwareOverview } from '../catalogue/software-overview/view';
import { useNativeReleaseReturn } from '../catalogue/native-release-visit';
import { SoftwareHistoryReturn, useSoftwareFileReturn } from '../catalogue/software-releases/return';
import { releaseFileScope } from '../catalogue/software-releases/file-scope';
import { projectSoftwareFacts, softwareReleaseType } from '../catalogue/software-releases/model';
import { SoftwareApplicationFacts, SoftwareReleaseFacts } from '../catalogue/software-releases/view';
import { MusicAlbumOverview, MusicRelatedOverview } from '../catalogue/music-reader-view';
import { MusicReleaseOverview } from '../catalogue/music-release-reader/entry';
import { eventPlaces } from '../catalogue/music-location-reader/event-places';
import { musicLocationEntry, MusicLocationOverview } from '../catalogue/music-location-reader/entry';
import { AlbumTrackOverview } from '../catalogue/album-track-reader/entry';
import { StoryArcOverview } from '../catalogue/story-arc-reader/entry';
import { RecordingOverview } from '../catalogue/recording-reader/overview';
import { StoryArcProfileEntry } from '../catalogue/story-arc-profile-entry';
import { MangaProfileEntry } from '../catalogue/manga-profile-entry';
import { LiteraryProfileEntry } from '../catalogue/literary-profile-entry';
import { LiteraryReaderEntry } from '../catalogue/literary-reader/entry';
import { publicCitationReading } from '../catalogue/cite/source';
import { SubjectCitations } from '../catalogue/subject-citation';
import { literaryGrain } from '../catalogue/literary-reader/model';
import { isSeriesReturn, literaryAddress } from '../catalogue/literary-reader/navigation';
import { recipePublicationReading } from './recipe-publication/model';
import { releasePublicationReading } from './release-publication/model';
import { agentPublicationReading } from './agent-publication/model';
import { gamePublicationReading } from './game-publication/model';
import { publicationOverlayKind, publicPublicationStatements, type PublicationDefinitions } from './subject-metadata';
import { PublicClaims } from '../../account-verification/public-claims';
import { PeopleProfileEntry } from '../catalogue/people-profile-entry';
import { personCreditOrigin } from '../catalogue/person-reader/credit-origin';
import { PersonOverview } from '../catalogue/person-reader/reader';
import { CharacterOverview } from './showcase-people/character';
import { PeopleProfileContext, peopleOverviewFamily, peopleOverviewParts } from './showcase-people/profile';
import { OrganizationOverview } from '../catalogue/organization-reader/overview';
import { ProducerHistoryEntry } from '../catalogue/producer-history/entry';
import { AlbumProfileEntry } from '../catalogue/album-profile-entry';
import { SubjectTermsEntry } from '../catalogue/subject-terms-entry';
import { PublicationEditorEntry } from '../catalogue/publication-editor-entry';
import {
  PAGE_GLOBAL_CONTEXT,
  planReads,
  platformRegistry,
  walkStructuralContent,
  type CompositionDocument,
  type View,
  type PageContinuation,
} from '@rezics/composition';
import { Empty, EmptyHeader, EmptyTitle } from '@rezics/ui/shadcn/empty';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { atlasListHref } from '../../atlas/address';
import { DefaultReaderProvider } from '../../shell/current-reading';
import { quotationSource, typeExtends } from '@rezics/definitions/contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { RelationDiscovery } from './relation-discovery';
import { WorkAudienceStatus } from './work-audience';
import { readingBylineProperty } from '@rezics/operations/reading-signals';
import { ReadingSignalsPanel } from '../../library/reading-signals/panel';
import { ReadingMatches } from './reading-matches';
import { libraryProfile } from '../../library/released-profile';
import { WorkPublicationProvider, SubjectWorkPublication, isPublicationWork } from './work-publication';
import { BookRelatedWorks } from './book-related-works';
import { LiterarySeriesPreview, useSeriesReturn } from '../catalogue/literary-reader/series-preview';
import { BookRatingProvider } from './book-ratings-authoring';
import { BookPrivacyRatingContext } from '../../library/subject-entry-state-review/rating';
import { ReleaseRatings, editionRatingFacts, gameRatingFacts, softwareRatingFacts } from './release-ratings';
import { BookReviewCount, RatingsOnly } from './review-section';
import { SubjectMoreActions, VideoMoreActions } from './subject-reactions-view';
import { catalogueCoverReport } from './subject-cover-report';
import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from 'react';
import { synopsisChoices } from './subject-summary-reading/model';
import { defaultReader, type Reader } from '../../subject/reader';
import type { RelationDefinition } from '../../subject/relations';
import type { Related, Subject, Summary } from '../../subject/read-contract';
import { accountHref, canonicalRedirect, subjectHref } from '../../subject/subject-href';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { SubjectCoverCorrection, dataComponents, PageData, PublicationOverlayView, SubjectSources } from './data';
import type { PageMessages } from './page-context';
import { layoutComponents, PageHost, PageRoot, pageDefinitions } from './layout';
import { CompositionRender, type PageDocument } from './render';
import { linkClass, linkColor, fieldLabel, pageText, PlainLink, spoilerLevel, type PageLink } from './shared';
import { OverviewFactLinks, ViewTabs, hasOnlyOverviewPanel, viewNavigationHref, type ViewTabLabels } from './view-tabs';
import { ReadingCommunity, readingCommunityDestinations } from './reading-community';
import { SubjectBenchmarkEntry, SubjectConceptTags, SubjectPurchaseSlot } from './subject-slots';
import { Exposure } from '../../kernel/exposure';
import { SubjectGeographyEntry } from '../geography/subject-entry';
import { BookContentsFormats } from './book-contents-formats';
import { ChapterOverview, chapterFocus } from '../../books/reader/catalogue-contents';
import { ChapterSubjectActions } from './chapter-subject-actions';
import { BookReadActionProvider } from '../../books/reader/subject-action';
import { SubjectDetailTabs, type DetailSelection } from './subject-detail-tabs';
import {
  bookContentsChaptersFragment,
  bookContentsFragment,
  editionReadingFragment,
} from '../../books/reader/book-link';
import { profileRelationPages, profileRelationWindows } from './profile-relation-windows';
import { isWorkCharacterList, isWorkCharacterPreview } from './view-nodes';
import type { ViewTab } from './views';
import {
  SubjectCommunityContext,
  SubjectCommunityRefreshContext,
  SubjectCommunityVerificationContext,
} from './subject-community-view';
import type { VerificationConfig } from '../../report/contract/contribution-actions';
import { subjectUrlForView } from '../../subject/subject-href';
import { ContextNavigation, contextHref } from './context-navigation';
import { isShelfRow, subjectShelfReturn } from '../../community/realm-reading-return';
import { RealmReading, RealmReadingNote } from './realm-reading';
import { candidateContext } from '../../subject/candidates';
import {
  crossSubjectLink,
  subjectReadingOrigin,
  subjectVisitReturn,
  withSubjectVisitReturn,
  zoneVisitReturn,
} from './subject-visit-navigation';
import { MangaReaderEntry } from './work-reading-binding';
import { MangaSeriesNavigation } from '../catalogue/manga-reader/entry';
import { isMangaReaderType, mangaReaderWindowScope } from '../catalogue/manga-reader/model';
import { mangaReaderAddress, mangaSeriesOrigin } from '../catalogue/manga-reader/navigation';
import type { WorkFranchiseReadingProps, WorkFranchiseSelection } from './showcase-work';
import { WorkFranchiseOverview } from './showcase-work/overview';
import { LiteraryOverviewFocus, LiteraryOverviewGaps } from '../catalogue/page-render-binding';
import { editionTranslatorScope } from '../catalogue/credit-inspection/edition-translator';
import { literaryWindows } from '../catalogue/page-data-binding';
import {
  BookDetails,
  BookOverviewAuthor,
  BookOverviewContext,
  BookOverviewRoot,
  BookOverviewSections,
  bookOverviewParts,
  literaryDetailDocument,
  isBookOverview,
} from './book-overview';
import {
  ReadingDomainContext,
  SubjectDetailContext,
  ReadingOverviewTools,
  readingOverviewDomain,
  projectReadingDocument,
  readingOverviewDocument,
  readingOverviewParts,
} from './reading-overview';
import { showcaseWorkKind } from './showcase-work/model';
import {
  AlbumCurrentVisitReturn,
  CataloguePartEditor,
  WorkConnections,
  CharacterAssociationBridge,
  HostedChapterEditor,
  SubjectQuotes,
  RecipeCurrentVisitReturn,
  albumCurrentVisitSourceAddress,
  consumeGameClassificationReceipt,
  createAlbumCurrentVisitLink,
  gameClassificationDescriptor,
  mangaObservedOrigin,
  parseRecipeCurrentReturn,
  recipeCorrectionHref,
  recipeCurrentReturnState,
  recipePublicSubjectHref,
  selectSubjectPageProfiles,
  storyArcPublicOrigin,
} from './subject-page-composition';
import type { AlbumCurrentReading, AlbumCurrentVisitOrigin, GameClassificationReturn } from './semantic-render-port';

function FramedIdentity() {
  return null;
}
const OverviewSummaryContext = createContext<{ id: string; facts: ReactNode } | undefined>(undefined);

function SummaryWithOverviewFacts(props: Record<string, unknown>) {
  const summary = useContext(OverviewSummaryContext);
  return (
    <>
      <dataComponents.Summary {...props} />
      {summary?.id === props.id ? summary?.facts : null}
    </>
  );
}

function createPageComponents() {
  // Candidate value readers can enter through data -> overview -> community -> subject.
  // Resolve the registries on first render, after that import cycle has initialized.
  const page = { ...layoutComponents, ...dataComponents, Summary: SummaryWithOverviewFacts };
  return { page, framed: { ...page, SubjectHeader: FramedIdentity, AccountIdentity: FramedIdentity } };
}
let componentSets: ReturnType<typeof createPageComponents> | undefined;
const EMPTY_RELATION_DEFINITIONS: Record<string, RelationDefinition> = {};
function pageComponents(framed: boolean) {
  componentSets ??= createPageComponents();
  return framed ? componentSets.framed : componentSets.page;
}

import type { SubjectPageData } from './page-model';
import { pageProfile } from './account-profile-reading';
export type { SubjectPageData } from './page-model';
import { pageContext } from './page-model';
export { pageContext } from './page-model';
export type { SubjectPageLoad } from './subject-page-load';

export type SubjectActionsInput = {
  id: string;
  type: string;
  locale: string;
  allowLike: boolean;
  presentation: 'book' | 'detail' | 'watch';
};

import { subjectPageJsonLd, subjectPageRealm, subjectPageTitle } from './subject-page-summary';
export {
  pageRelationProperties,
  subjectDisplayLabel,
  subjectPageJsonLd,
  subjectPageRealm,
  subjectPageTitle,
  subjectPageType,
} from './subject-page-summary';

/** The canonical document redirect for a verified agent's subject address. */
export function subjectAccountRedirect(locale: string, handle: string, view?: View, search = '') {
  // Retain the native redirect adapter's exported shape; website routes use canonicalRedirect's 301.
  const { href, statusCode } = canonicalRedirect(accountHref(locale, handle, view), search, '', 308);
  return { href, statusCode };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Whether the template places a node of this type anywhere, including inside slots. */
function placesType(content: readonly unknown[], type: string): boolean {
  return content.some(
    (node) =>
      isRecord(node) &&
      (node.type === type ||
        (isRecord(node.props) &&
          Object.values(node.props).some((value) => Array.isArray(value) && placesType(value, type)))),
  );
}

export { subjectRead, subjectBody } from './subject-read';
import { composedSubjectRead, subjectBody } from './subject-read';

export { loadSubjectPage } from './subject-page-load';

function validateAlbumReturnAddress(value: unknown, locale: string) {
  return subjectVisitReturn(value, locale);
}

/** Whether the template places a slot of this name anywhere in the document. */
function placesSlot(content: readonly unknown[], name: string): boolean {
  return content.some(
    (node) =>
      isRecord(node) &&
      isRecord(node.props) &&
      ((node.type === 'Slot' && node.props.name === name) ||
        Object.values(node.props).some((value) => Array.isArray(value) && placesSlot(value, name))),
  );
}

/** Keep the existing composition-owned identity and its actions, but render it before specialist readers. */
function splitHeaderDocument(document: PageDocument): { header?: PageDocument; remaining: PageDocument } {
  const index = document.content.findIndex(
    (node) => node.type === 'SubjectHeader' || (node.type === 'Slot' && node.props.name === 'header'),
  );
  if (index < 0) return { remaining: document };
  return {
    header: { ...document, content: [document.content[index]!] },
    remaining: {
      ...document,
      content: [...document.content.slice(0, index), ...document.content.slice(index + 1)],
    },
  };
}

/** A title with an uncounted, unplanned relation needs discovery before it can be called empty. */
function hasOnlyTitle(page: SubjectPageData): boolean | undefined {
  const read = subjectBody(page);
  if (
    !read ||
    // Chapter membership is read independently of the generic Subject preview.
    read.subject.type === 'schema:Chapter' ||
    page.catalogue?.state === 'unavailable' ||
    !Object.values(read.subject.labels).some((label) => label.trim()) ||
    // A suppressed or unresolved selection can have no visible statements.
    !isRecord(read.subject.resolution) ||
    Object.keys(read.subject.resolution).length > 0 ||
    Object.values(read.subject.statements).some((statements) => statements?.length) ||
    !isRecord(read.subject.relationCounts) ||
    Object.values(read.subject.relationCounts).some((count) => count !== 0) ||
    Object.values(read.subject.descriptions).some((description) => description.trim())
  )
    return false;
  const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
  const definitions = subjectCatalogueTagDefinitions(read.subject, page.catalogue);
  // An unplanned outgoing relation can have a later page even when the Subject preview has no visible rows.
  const unknown = new Set(
    definitions?.types[read.subject.type]?.properties.filter((property) => {
      const field = definitions.properties[property];
      return (
        field?.datatype === 'wikibase-item' && field.relation && read.subject.relationCounts[property] === undefined
      );
    }),
  );
  const empty = Object.entries(plan.reads).every(([key, planned]) => {
    if ((planned.kind !== 'links' && planned.kind !== 'relations') || planned.id !== page.subject) return true;
    const result = page.reads[key];
    if (result?.status !== 200 || !isRecord(result.body)) return false;
    const body = result.body;
    const rows = planned.kind === 'links' ? body.links : body.relations;
    if (planned.kind === 'relations' && !planned.filter && !planned.type && !planned.cursor)
      unknown.delete(planned.property);
    // Missing/withheld rows, unknown counts and an unfinished page cannot certify a title-only subject.
    return (
      Array.isArray(rows) &&
      rows.length === 0 &&
      body.next === null &&
      isRecord(body.count) &&
      body.count.value === 0 &&
      body.count.exact === true
    );
  });
  return empty && unknown.size ? undefined : empty;
}

/** The view's name and a way back to the subject, above the tabs of every view but the overview. */
export type ViewHeading = { title: string; label: string; href: string };

type GameReturnStatus =
  | 'lost'
  | 'changed'
  | 'removed'
  | 'concealed'
  | 'unavailable'
  | 'unknown'
  | 'no-value'
  | 'unsupported';
type GameReturnCheck = { selection?: GameClassificationReturn; status?: GameReturnStatus };

/** Re-admit a return locator against the current public Subject before mounting the reader intent. */
function currentGameReturn(
  page: SubjectPageData,
  descriptor: GameClassificationReturn,
  locale: string,
  realm: string | undefined,
  reader: Reader | undefined,
): GameReturnCheck {
  const read = subjectBody(page);
  if (!read || read.subject.id !== descriptor.holder) return { status: 'changed' };
  if (page.catalogue?.state === 'unavailable') return { status: 'unavailable' };
  const release = page.catalogue?.state === 'released' ? page.catalogue.definitions : undefined;
  if (!release || !page.catalogue?.digest) return { status: 'unsupported' };
  if (
    descriptor.locale !== locale ||
    descriptor.source !==
      `${new URL(descriptor.source, 'https://rezics.invalid').pathname}${new URL(descriptor.source, 'https://rezics.invalid').search}` ||
    descriptor.context !== (page.context?.id ?? read.subject.context) ||
    descriptor.realm !== realm ||
    descriptor.type !== read.subject.type ||
    descriptor.release !== page.catalogue.digest ||
    descriptor.reader !== (page.requestedReader ?? null) ||
    !selectSubjectPageProfiles({
      type: read.subject.type,
      summaryTypes: read.summary?.types,
      definitions: release,
    }).gameReader
  )
    return { status: 'changed' };
  if (!release.properties[descriptor.property]) return { status: 'unknown' };
  if (
    !selectSubjectPageProfiles({
      type: read.subject.type,
      summaryTypes: read.summary?.types,
      definitions: release,
    }).gameGroups.classification.includes(descriptor.property)
  )
    return { status: 'unsupported' };
  const statements = read.subject.statements[descriptor.property] ?? [];
  if (!statements.length) return { status: 'no-value' };
  const statement = statements.find((row) => row.id === descriptor.statement);
  if (!statement) return { status: 'removed' };
  if (spoilerLevel(statement as never) > (reader ?? defaultReader).spoilerLevel) return { status: 'concealed' };
  return { selection: descriptor };
}

function gameReturnMessage(status: GameReturnStatus, locale: string) {
  const o = { locale: locale as never };
  return status === 'lost'
    ? m.game_visit_return_lost({}, o)
    : status === 'changed'
      ? m.game_visit_selection_changed({}, o)
      : status === 'removed'
        ? m.game_visit_selection_removed({}, o)
        : status === 'concealed'
          ? m.game_visit_selection_concealed({}, o)
          : status === 'unavailable'
            ? m.game_visit_selection_unavailable({}, o)
            : status === 'unknown'
              ? m.game_visit_selection_unknown({}, o)
              : status === 'no-value'
                ? m.game_visit_selection_no_value({}, o)
                : m.game_visit_selection_unsupported({}, o);
}

const reviewLink = buttonVariants({ variant: 'outline', size: 'sm', className: 'ui-control-sm' });

/** Populate the game detail from the current anonymous page; editions stay a later continuation. */
export function gamePageInitial(
  subject: Subject,
  related: Related,
  summary: Summary | null | undefined,
  definitions: PublicationDefinitions,
  digest: string,
  locale: string,
  reader: Reader = defaultReader,
): GameReaderRead | undefined {
  const profiles = selectSubjectPageProfiles({
    type: subject.type,
    summaryTypes: summary?.types,
    definitions,
  });
  if (!profiles.gameReader && publicationOverlayKind(subject.type, definitions) !== 'game') return;
  const admitted =
    profiles.gameType &&
    !typeExtends(definitions, subject.type, gameReleaseType) &&
    !typeExtends(definitions, subject.type, 'wd:Q209163');
  return {
    ok: true,
    public: composedSubjectRead({ subject, related, summary: summary ?? null }),
    digest,
    admitted,
    ...gameReaderFacts(
      definitions,
      subject.type,
      locale,
      admitted ? profiles.gameGroups : undefined,
      (property) => publicPublicationStatements(subject, property, reader, locale) as GameStatement[],
    ),
    editions: [],
    editionTypes: Object.keys(definitions.types).filter(
      (type) => type === gameReleaseType || (definitions.types[type]?.bases ?? []).includes(gameReleaseType),
    ),
    editionsAdmitted: false,
    next: null,
    caughtUp: true,
  };
}

/**
 * The template document for one view of a subject, then schema.org JSON-LD for the overview. The host places the
 * view tabs right after the overview's header, or under the view's own heading, and invites the first facts when the
 * subject has only a title.
 */
export function SubjectPage({
  page,
  locale,
  messages,
  link,
  actions,
  bookActions,
  requestVideoRating,
  designation,
  supplementaryActions,
  accountActions,
  accountReading,
  nonce,
  renderJsonLd = true,
  reader,
  typeLabel,
  ratio,
  relations: suppliedRelations,
  view = 'overview',
  returnTo,
  selectedNode,
  selectedStreamProperty,
  selectedStreamDirection,
  selectedCursor,
  onWorkContinue,
  finiteWorkRegionReader: FiniteWorkRegionReader,
  currentHref,
  tabs,
  tabLabels,
  heading,
  invitation,
  base,
  zoneListReturn,
  geographyZone,
  operator,
  curation,
  connections,
  knowledge,
  subjectLabel,
  detailIdentity,
  framed = false,
  verification,
  fileSource,
  refreshCommunityAdvice,
  recoverCatalogueFileReader,
  recoverMusicReleaseReader,
  readingAdmission,
  readerPreferencesPending = false,
  communityQueryKey,
}: {
  page: SubjectPageData;
  communityQueryKey?: readonly unknown[] | undefined;
  verification?: VerificationConfig;
  refreshCommunityAdvice?: () => Promise<void>;
  /** Re-enter the current Subject route loader for catalogue-file recovery. */
  recoverCatalogueFileReader?: () => Promise<void>;
  /** Obtain a newly admitted ordinary Subject source before recovering an edition window. */
  recoverMusicReleaseReader?: () => Promise<void>;
  /** Existing route session identity retires public selections without starting another session read. */
  readingAdmission?: string | undefined;
  /** The conservative display while loading is not a settled preference observation. */
  readerPreferencesPending?: boolean;
  /** Mounted native connection readers share this visit’s labels, disclosure and selected Context. */
  connections?: ReactNode;
  /** The overview route supplies discovery only after reading this Subject. */
  knowledge?: ReactNode;
  /** The current frame's label for list-only documents that do not repeat the subject read. */
  subjectLabel?: string;
  /** The guarded Overview supplies identity when a literary detail document reads only lists. */
  detailIdentity?: ReturnType<typeof subjectBody>;
  /** The containing view already renders the subject's identity. */
  framed?: boolean;
  /** One validated file identity carried by a disclosed same-locale return link. */
  fileSource?: string | undefined;
  locale: string;
  messages: PageMessages;
  link?: ComponentProps<typeof PageData>['link'];
  requestVideoRating?: () => void;
  actions?: (subject: SubjectActionsInput) => ReactNode;
  designation?: ReactNode;
  supplementaryActions?: ReactNode;
  bookActions?: ComponentProps<typeof SubjectMoreActions>['bookActions'];
  accountActions?: ReactNode;
  accountReading?: ReactNode;
  nonce?: string;
  renderJsonLd?: boolean;
  /** The reader's spoiler and suitability settings; anonymous readers get the defaults. */
  reader?: Reader;
  /** The subject type's name in the reader's language, from the definitions release. */
  typeLabel?: string;
  /** The cover frame the definitions release declares for the subject's type. */
  ratio?: ComponentProps<typeof PageData>['ratio'];
  /** How each relation property reads on this page, from the definitions release. */
  relations?: Record<string, RelationDefinition>;
  /** The view this document is. */
  view?: View;
  /** The validated Subject visit return address, when supplied by a Recording journey. */
  returnTo?: string;
  /** Native stream selection carried by the validated Subject view route. */
  selectedNode?: string | undefined;
  selectedStreamProperty?: string | undefined;
  selectedStreamDirection?: 'forward' | 'inverse' | undefined;
  /** Current opaque cursor of that same native stream, when the route continues it. */
  selectedCursor?: string | undefined;
  /** Re-enter the production pages.read route with this node's native continuation. */
  onWorkContinue?: (continuation: PageContinuation) => void;
  /** The route supplies the public grouped consumer without importing its producer entry back into this module. */
  finiteWorkRegionReader?: ComponentType<WorkFranchiseReadingProps>;
  /** This Subject visit's supported address, including search and fragment state. */
  currentHref?: string | undefined;
  /** The views to offer, from `subjectTabs` of the subject's overview. */
  tabs?: readonly ViewTab[];
  tabLabels?: ViewTabLabels;
  /** Required for a view other than the overview. */
  heading?: ViewHeading;
  /** The sentence that invites the first facts of a subject with only a title. */
  invitation?: string;
  /** The address of the overview when it is not the subject's own: an agent's `/@handle`. */
  base?: string;
  /** The issuing list admitted by the Zone shell for this Subject. */
  zoneListReturn?: string | undefined;
  /** Zone identity from the admitted Zone page, when this Subject is read inside one. */
  geographyZone?: string | undefined;
  operator?: { id: string; handle: string | null; displayName: string | null };
  curation?: ReactNode;
}) {
  const overview = view === 'overview';
  // The mounted release supplies directional reasons before any supplementary label query resolves.
  const relations = useMemo(() => {
    const release = page.catalogue?.state === 'released' ? page.catalogue.definitions : undefined;
    if (!release || !page.document.content.some((node) => node.type === 'RelatedWorks')) return suppliedRelations;
    return { ...suppliedRelations, ...relationDefinitions(release, relatedWorkProperties, locale) };
  }, [page.catalogue, page.document, suppliedRelations, locale]);
  const pageStreamHeading = useContext(PageStreamHeadingContext);
  const read = subjectBody(page);
  const presentation = subjectPresentation(read?.subject);
  const compactWatch =
    overview &&
    !framed &&
    !page.account &&
    !read?.account &&
    (presentation.layout === 'watch' || presentation.layout === 'episode');
  const semanticProfiles = read
    ? selectSubjectPageProfiles({
        type: read.subject.type,
        summaryTypes: read.summary?.types,
        definitions: page.catalogue?.state === 'released' ? page.catalogue.definitions : undefined,
      })
    : undefined;
  const realm = subjectPageRealm(page);
  const requestedReturn = subjectVisitReturn(returnTo, locale);
  const shelf =
    !framed && page.subject
      ? subjectShelfReturn(
          requestedReturn,
          locale,
          page.subject,
          realm,
          page.context?.population.kind === 'realm' ? page.context.population.address : undefined,
        )
      : undefined;
  // A rejected shelf row cannot reappear through the generic return action.
  const visitReturn = !framed && isShelfRow(requestedReturn) ? shelf : requestedReturn;
  const volumeReturn = visitReturn && isSeriesReturn(visitReturn);
  const returnToSeries = useSeriesReturn();
  const returnToFilePair = useSoftwareFileReturn();
  const returnToNativeRelease = useNativeReleaseReturn();
  const collectionVisit = !framed && visitReturn?.startsWith(`/${locale}/collections/`) ? visitReturn : undefined;
  const bookRead =
    read ??
    ((view === 'contents' || view === 'editions') &&
    detailIdentity?.subject.id === page.subject &&
    (!page.context || detailIdentity.subject.context === page.context.id)
      ? detailIdentity
      : undefined);
  const mangaSubject =
    bookRead && !page.account && isMangaReaderType(bookRead.subject.type) ? bookRead.subject : undefined;
  const literaryCatalogue = bookRead && page.catalogue?.type === bookRead.subject.type ? page.catalogue : undefined;
  const literaryDefinitions = literaryCatalogue?.state === 'released' ? literaryCatalogue.definitions : undefined;
  const literarySubject =
    bookRead &&
    !page.account &&
    (literaryReaderType(bookRead.subject.type, bookRead.summary?.types) ||
      literaryGrain(bookRead.subject.type, literaryDefinitions))
      ? bookRead.subject
      : undefined;
  const literaryReturn = literarySubject
    ? literaryAddress({
        id: literarySubject.id,
        label: subjectPageTitle(page, locale),
        locale,
        view,
        realm: subjectPageRealm(page),
        context: page.context,
        ...(view !== 'overview' && page.continuation ? { continuation: page.continuation } : {}),
        ...(selectedNode && selectedStreamProperty && selectedStreamDirection
          ? { stream: { node: selectedNode, property: selectedStreamProperty, direction: selectedStreamDirection } }
          : {}),
      })
    : undefined;
  const mangaReturn = mangaSubject
    ? mangaReaderAddress({
        id: mangaSubject.id,
        label: subjectPageTitle(page, locale),
        locale,
        view,
        realm: subjectPageRealm(page),
        continuation: page.continuation,
      })
    : undefined;
  const returnSource = catalogueFileSourceId(fileSource);
  const existingActions =
    read && actions
      ? actions({
          id: read.subject.id,
          type: read.subject.type,
          locale,
          allowLike: !page.account && !read.account,
          presentation: compactWatch
            ? 'watch'
            : read.subject.type === 'schema:Book' || read.subject.type === 'schema:BookSeries'
              ? 'book'
              : 'detail',
        })
      : null;
  const readingContext =
    !framed && !page.account && read && (realm || shelf)
      ? {
          subject: read.subject,
          related: read.related,
          properties:
            page.catalogue?.state === 'released' && page.catalogue.digest === read.subject.release
              ? page.catalogue.definitions?.properties
              : undefined,
          title: subjectPageTitle(page, locale),
          locale,
          shelf,
          context: page.context,
          realm,
        }
      : undefined;
  const currentAddress = currentHref
    ? (() => {
        const url = new URL(currentHref, 'https://rezics.invalid');
        return `${url.pathname}${url.search}${url.hash}`;
      })()
    : '';
  const bookContentsAddress = view === 'contents' ? currentAddress || mangaReturn || literaryReturn : undefined;
  const bookContentsReturn = bookContentsAddress
    ? subjectVisitReturn(`${bookContentsAddress.split('#', 1)[0]}${bookContentsChaptersFragment}`, locale)
    : undefined;
  const returningToBookChapters = currentAddress === bookContentsReturn;
  const recipeReturnInput = useMemo(() => parseRecipeCurrentReturn(currentAddress, locale), [currentAddress, locale]);
  const recipeReturn = recipeReturnInput.kind === 'valid' ? recipeReturnInput.value : undefined;
  const recipeReturnState = recipeReturn
    ? recipeCurrentReturnState(
        recipeReturn,
        read && !page.account
          ? {
              subject: { id: read.subject.id, type: read.subject.type },
              context: page.context?.id ?? read.subject.context,
              ...(realm ? { realm } : {}),
              occurrences: Object.entries(read.subject.statements).flatMap(([property, statements]) =>
                statements
                  .filter((statement) => spoilerLevel(statement) <= (reader ?? defaultReader).spoilerLevel)
                  .map((statement) => ({ property, statement: statement.id, holder: read.subject.id })),
              ),
            }
          : undefined,
      )
    : undefined;
  const recipeRestartHref =
    read && !page.account && read.subject.type === 'schema:Recipe'
      ? (() => {
          const identity = { id: read.subject.id, label: subjectPageTitle(page, locale) };
          const context = page.context?.id ?? read.subject.context;
          const returnHref = recipePublicSubjectHref(
            identity,
            locale,
            { context, ...(realm ? { realm } : {}) },
            visitReturn,
          );
          return recipeCorrectionHref(identity, locale, {
            context,
            ...(realm ? { realm } : {}),
            ...(returnHref ? { returnHref } : {}),
          });
        })()
      : undefined;
  const returnDescriptor = gameClassificationDescriptor(currentAddress);
  const descriptorKey = returnDescriptor ? JSON.stringify(returnDescriptor) : '';
  const [receivedGameReturn, setReceivedGameReturn] = useState<
    { address: string; descriptor: GameClassificationReturn; received: boolean } | undefined
  >();
  useEffect(() => {
    if (!currentAddress || !returnDescriptor) {
      consumeGameClassificationReceipt(window.sessionStorage, currentAddress, returnDescriptor);
      setReceivedGameReturn(undefined);
      return;
    }
    setReceivedGameReturn({
      address: currentAddress,
      descriptor: returnDescriptor,
      received: consumeGameClassificationReceipt(window.sessionStorage, currentAddress, returnDescriptor),
    });
  }, [currentAddress, descriptorKey]);
  const received = receivedGameReturn?.address === currentAddress ? receivedGameReturn : undefined;
  const returnCheck: GameReturnCheck | undefined = received
    ? !received.received
      ? { status: 'lost' }
      : received.descriptor.source !== currentAddress.split('#', 1)[0]
        ? { status: 'changed' }
        : currentGameReturn(page, received.descriptor, locale, realm, reader)
    : undefined;
  const gameReturnStatus = returnCheck?.status;
  const gameRestart =
    gameReturnStatus && read && !page.account
      ? gameProfileEntry({
          id: read.subject.id,
          type: read.subject.type,
          label: subjectPageTitle(page, locale),
          locale,
          context: page.context?.id ?? read.subject.context,
          realm,
          release: page.catalogue?.state === 'released' ? page.catalogue.digest : undefined,
          reader: page.requestedReader ?? null,
        })
      : undefined;
  useLayoutEffect(() => {
    if (!gameReturnStatus) return;
    const target =
      document.querySelector<HTMLElement>('[data-game-return-restart]') ??
      document.querySelector<HTMLElement>('[data-game-correction-entry]') ??
      document.querySelector<HTMLElement>('[data-slot="game-work"] h2') ??
      document.querySelector<HTMLElement>('main h1');
    if (!target) return;
    if (!target.matches('input, select, textarea, button, a')) target.tabIndex = -1;
    target.focus();
  }, [currentAddress, gameReturnStatus]);
  const showcaseWork = read && !page.account ? showcaseWorkKind(read.subject.type, read.summary?.types) : undefined;
  const catalogueBook = !!literarySubject || !!mangaSubject;
  const bookOverview = isBookOverview(read?.subject.type, view, !!page.account, catalogueBook);
  const readingDomain = readingOverviewDomain({
    type: read?.subject.type,
    view,
    account: !!page.account,
    literary: catalogueBook,
    game: !!semanticProfiles?.gameReader,
    screen: !!read && isScreenType(read.subject.type),
  });
  const readingOverview = readingDomain !== undefined;
  const synopsis = bookOverview && read ? synopsisChoices(read.subject, locale) : undefined;
  const workLanguages =
    synopsis?.kind === 'ready' ? [...new Set(synopsis.choices.map(({ language }) => language))] : [];
  const languageScope = JSON.stringify([read?.subject.id, read?.subject.context, locale]);
  const [workLanguage, setWorkLanguage] = useState<{ scope: string; language?: string }>({ scope: languageScope });
  if (workLanguage.scope !== languageScope) setWorkLanguage({ scope: languageScope });
  const contentLanguage =
    workLanguage.scope === languageScope && workLanguages.includes(workLanguage.language ?? '')
      ? workLanguage.language
      : undefined;
  const defaultWorkLanguage =
    synopsis?.kind === 'ready'
      ? synopsis.choices.find(({ statement }) => statement.id === synopsis.selectedId)?.language
      : undefined;
  const peopleFamily = peopleOverviewFamily(read?.subject.type, view, !!page.account);
  const readingLayout =
    overview && !framed && !page.account && !!read && placesType(page.document.content, 'SubjectHeader');
  const workAddress =
    read && !page.account
      ? subjectHref({ id: read.subject.id, label: subjectPageTitle(page, locale) }, locale)
      : undefined;
  const albumContextId = read ? (page.context?.id ?? read.subject.context) : undefined;
  const albumPopulation = page.context?.population.kind ?? (albumContextId === candidateContext ? 'global' : undefined);
  const albumContext =
    read && albumContextId && albumPopulation
      ? {
          id: albumContextId,
          population: albumPopulation,
          ...(realm ? { realm } : {}),
          ...(page.context?.population.kind === 'realm'
            ? { label: page.context.population.title }
            : albumPopulation === 'global'
              ? { label: m.subject_context_global({}, { locale: locale as never }) }
              : {}),
        }
      : undefined;
  const albumOrigin: AlbumCurrentVisitOrigin | undefined =
    read && read.subject.type === 'schema:MusicAlbum' && albumContext
      ? {
          version: 1,
          subject: { id: read.subject.id, type: 'schema:MusicAlbum', label: subjectPageTitle(page, locale) },
          address: currentHref ? albumCurrentVisitSourceAddress(currentHref) : '',
          locale,
          context: albumContext,
          ...(page.catalogue?.digest ? { release: page.catalogue.digest } : {}),
          ...(page.requestedReader ? { reader: page.requestedReader } : {}),
        }
      : undefined;
  const albumVisit =
    read?.subject.type === 'schema:MusicAlbum'
      ? workAddress
        ? createAlbumCurrentVisitLink(`${workAddress.href}/album`, albumOrigin, locale, validateAlbumReturnAddress)
            .token
        : 'unsupported'
      : undefined;
  const albumCurrent = useMemo<AlbumCurrentReading | undefined>(
    () =>
      read && read.subject.type === 'schema:MusicAlbum' && albumContext
        ? {
            subjectId: read.subject.id,
            locale,
            context: albumContext,
            ...(page.catalogue?.digest ? { release: page.catalogue.digest } : {}),
            ...(page.requestedReader ? { reader: page.requestedReader } : {}),
            address: currentHref ? albumCurrentVisitSourceAddress(currentHref) : '',
          }
        : undefined,
    [
      read?.subject.id,
      read?.subject.type,
      locale,
      albumContext?.id,
      albumContext?.population,
      albumContext?.realm,
      page.catalogue?.digest,
      page.requestedReader,
      currentHref,
    ],
  );
  const workWindows = useMemo(() => (readingOverview ? [] : profileRelationWindows(page)), [page, readingOverview]);
  const workSelection = useMemo<WorkFranchiseSelection | undefined>(() => {
    if (!selectedNode || !selectedStreamProperty || !selectedStreamDirection) return;
    return {
      node: selectedNode,
      property: selectedStreamProperty,
      direction: selectedStreamDirection,
      ...(selectedCursor !== undefined ? { cursor: selectedCursor } : {}),
    };
  }, [selectedNode, selectedStreamProperty, selectedStreamDirection, selectedCursor]);
  const finiteWorkRegionAddress = subjectVisitReturn(currentAddress, locale);
  const finiteWorkRegionRequested = Boolean(
    workSelection &&
    finiteWorkRegionAddress &&
    new URL(finiteWorkRegionAddress, 'https://rezics.invalid').hash.startsWith('#work-franchise'),
  );
  const workReturn = workAddress ? contextHref(workAddress.href, realm) : undefined;
  const workRelationsHref =
    workAddress && page.views?.includes('relations') ? subjectUrlForView(workAddress, 'relations') : undefined;
  const peopleCurrentVisit =
    read?.subject.type === 'schema:Person'
      ? {
          context: page.context?.id ?? read.subject.context,
          ...(page.context?.population.kind === 'realm' ? { realm: page.context.population.id } : {}),
          definition: page.catalogue
            ? page.catalogue.state === 'released'
              ? `released${page.catalogue.digest ? `:${page.catalogue.digest}` : ''}`
              : page.catalogue.state
            : 'absent',
          ...(page.requestedReader ? { reader: page.requestedReader } : {}),
          ...(currentHref ? { sourceAddress: currentHref } : {}),
        }
      : undefined;
  const screenReturn =
    readingDomain === 'screen' &&
    (read?.subject.type === 'schema:Episode' || read?.subject.type === 'schema:TVSeason') &&
    visitReturn &&
    screenEpisodeReturnTarget(visitReturn)?.href;
  const originAddress =
    workAddress ??
    (!page.account && page.subject && subjectLabel
      ? subjectHref({ id: page.subject, label: subjectLabel }, locale)
      : undefined);
  const readingOrigin = originAddress
    ? subjectReadingOrigin(currentAddress, contextHref(subjectUrlForView(originAddress, view), realm), locale)
    : undefined;
  const ContextLink = useMemo(() => {
    const Link = link ?? PlainLink;
    return function SelectedLink(props: ComponentProps<PageLink>) {
      const destination = new URL(props.href, 'https://rezics.invalid');
      // The episode return and local File receipt already carry the exact destination and Context.
      if (props.href === screenReturn || fileEvidenceAt(props.href, locale)) return <Link {...props} />;
      const existingReturn = destination.searchParams.get('via');
      if (
        shelf &&
        destination.pathname.endsWith('/sources') &&
        destination.pathname.split('/')[3] === page.subject &&
        !existingReturn
      )
        return <Link {...props} href={contextHref(withSubjectVisitReturn(props.href, shelf, locale), realm)} />;
      const origin =
        page.subject && crossSubjectLink(destination.pathname, page.subject, locale) ? readingOrigin : visitReturn;
      const href = subjectVisitReturn(existingReturn, locale)
        ? props.href
        : withSubjectVisitReturn(props.href, literaryReturn ?? mangaReturn ?? origin ?? '', locale);
      return <Link {...props} href={contextHref(href, realm)} />;
    };
  }, [link, locale, literaryReturn, mangaReturn, page.subject, readingOrigin, realm, screenReturn, shelf, visitReturn]);
  const releasedDefinitions = page.catalogue?.state === 'released' ? page.catalogue.definitions : undefined;
  const editionTranslator =
    bookOverview && literarySubject && page.catalogue?.state === 'released'
      ? editionTranslatorScope(literarySubject, page.catalogue, realm, page.context)
      : undefined;
  const publicationReader = reader ?? defaultReader;
  const softwareReading =
    (overview || view === 'details') && !framed && read
      ? softwareOverviewReading(page, read, locale, publicationReader)
      : undefined;
  const software = overview ? softwareReading : undefined;
  const softwareFacts =
    overview && !page.account && read && !read.account && releasedDefinitions
      ? projectSoftwareFacts(composedSubjectRead(read), releasedDefinitions, locale, publicationReader.spoilerLevel)
      : undefined;
  const ratingTarget =
    overview &&
    read &&
    !page.account &&
    !read.account &&
    page.subject === read.subject.id &&
    page.catalogue?.state === 'released' &&
    page.catalogue.type === read.subject.type &&
    (page.context?.population.kind !== 'realm' || page.context.population.id === realm) &&
    (!page.context || page.context.id === read.subject.context)
      ? { id: read.subject.id, title: subjectPageTitle(page, locale), realm }
      : undefined;
  const softwareHistoryHref =
    softwareFacts?.kind === 'application' && read && !tabs && page.views?.includes('releases')
      ? contextHref(
          subjectUrlForView(
            subjectHref({ id: read.subject.id, label: subjectPageTitle(page, locale) }, locale),
            'releases',
          ),
          realm,
        )
      : undefined;
  const releaseScope = softwareFacts?.kind === 'release' ? releaseFileScope(page, read, publicationReader) : undefined;
  const releaseBrowser =
    releaseScope && releasedDefinitions ? { scope: releaseScope, definitions: releasedDefinitions } : undefined;
  const softwareOverviewFacts =
    softwareFacts?.kind === 'application' ? (
      <SoftwareApplicationFacts
        fields={softwareFacts}
        current={page.softwareCurrent}
        returnTo={readingOrigin}
        historyHref={softwareHistoryHref}
        locale={locale}
        realm={realm}
      />
    ) : softwareFacts?.kind === 'release' ? (
      <>
        <SoftwareReleaseFacts
          fields={softwareFacts}
          browser={releaseBrowser}
          locale={locale}
          realm={realm}
          returnTo={readingOrigin}
          sourcesInFooter
        >
          {ratingTarget &&
            read?.subject.type === softwareReleaseType &&
            !framed &&
            !readerPreferencesPending &&
            !realm &&
            !page.requestedBoard &&
            !page.requestedReader &&
            page.context?.population.kind !== 'realm' &&
            read.subject.context === candidateContext && (
              <SoftwareAlternatives
                browser={releaseBrowser}
                source={page}
                queryKey={communityQueryKey}
                id={ratingTarget.id}
                title={ratingTarget.title}
                fields={softwareFacts}
                locale={locale}
              />
            )}
        </SoftwareReleaseFacts>
        {ratingTarget && read?.subject.type === softwareReleaseType && (
          <ReleaseRatings
            target={{ ...ratingTarget, type: read.subject.type, facts: softwareRatingFacts(softwareFacts, locale) }}
          />
        )}
      </>
    ) : null;
  const recipeReading =
    read && page.catalogue?.type === read.subject.type
      ? recipePublicationReading(read.subject, releasedDefinitions, locale, publicationReader)
      : undefined;
  const zoneVocabulary =
    geographyZone && read ? subjectCatalogueTagDefinitions(read.subject, page.zoneSubjectVocabulary) : undefined;
  const releaseReading = read
    ? releasePublicationReading(read.subject, releasedDefinitions ?? zoneVocabulary, locale, publicationReader)
    : undefined;
  const gameReading = read
    ? gamePublicationReading(read.subject, releasedDefinitions, locale, publicationReader)
    : undefined;
  const agentReading =
    read && !software
      ? agentPublicationReading(read.subject, releasedDefinitions, locale, publicationReader)
      : undefined;
  const gameRead = view === 'contents' ? bookRead : read;
  const gameInitial =
    gameRead &&
    !gameRead.account &&
    !page.account &&
    releasedDefinitions &&
    page.catalogue?.type === gameRead.subject.type &&
    page.catalogue.digest
      ? gameOverviewInitial(
          page,
          gamePageInitial(
            gameRead.subject,
            gameRead.related,
            gameRead.summary,
            releasedDefinitions,
            page.catalogue.digest,
            locale,
            publicationReader,
          ),
        )
      : undefined;
  const factsContext = read ? (page.context?.id ?? read.subject.context) : undefined;
  const factsRealm = page.context?.population.kind === 'realm' ? page.context.population.id : undefined;
  const factsOrigin =
    read && !page.account && factsContext
      ? {
          subject: read.subject.id,
          context: factsContext,
          ...(factsRealm ? { realm: factsRealm } : {}),
          returnHref: contextHref(
            subjectHref({ id: read.subject.id, label: subjectPageTitle(page, locale) }, locale).href,
            factsRealm,
          ),
        }
      : undefined;
  const literaryCorrection = read &&
    !page.account &&
    literaryReturn &&
    (read.subject.type === 'schema:Book' || read.subject.type === 'schema:BookSeries') && (
      <LiteraryProfileEntry
        id={read.subject.id}
        label={subjectPageTitle(page, locale)}
        type={read.subject.type}
        locale={locale}
        context={page.context?.id ?? read.subject.context}
        realm={subjectPageRealm(page)}
        source={literaryReturn}
      />
    );
  const editorialAddress =
    read && !page.account && !realm
      ? {
          id: read.subject.id,
          label: subjectPageTitle(page, locale),
          locale,
          context: page.context?.id ?? read.subject.context,
          realm: page.context?.population.kind === 'realm' ? page.context.population.id : undefined,
        }
      : undefined;
  const overviewHistory =
    readingLayout && (bookOverview || peopleFamily === 'person') && editorialAddress ? (
      <SubjectHistoryLink {...editorialAddress} />
    ) : null;
  const editorialActions =
    read && editorialAddress ? (
      <EditorialEntry {...editorialAddress}>
        {page.views?.includes('editions') && <PublicationEditorEntry work={read.subject.id} locale={locale} />}
        {(read.subject.type === 'schema:Person' || read.subject.type === 'schema:Organization') && (
          <PeopleProfileEntry
            id={read.subject.id}
            label={subjectPageTitle(page, locale)}
            locale={locale}
            {...(peopleCurrentVisit ? { currentVisit: peopleCurrentVisit } : {})}
          />
        )}
        {read.subject.type === 'schema:Organization' && (
          <ProducerHistoryEntry
            id={read.subject.id}
            label={subjectPageTitle(page, locale)}
            locale={locale}
            context={page.context?.id ?? read.subject.context}
            {...(realm !== undefined ? { realm } : {})}
            {...(currentHref !== undefined ? { currentHref } : {})}
          />
        )}
        {page.views?.includes('credits') && <PeopleProfileEntry work={read.subject.id} locale={locale} />}
        <GameProfileEntry
          id={read.subject.id}
          type={read.subject.type}
          label={subjectPageTitle(page, locale)}
          locale={locale}
          context={page.context?.id ?? read.subject.context}
          {...(realm !== undefined ? { realm } : {})}
          release={page.catalogue?.digest}
          reader={page.requestedReader ?? null}
        />
        <CreateSubjectEntry locale={locale} />
        {read.subject.type === 'wd:Q209163' ? (
          <AddonProfileEntry
            id={read.subject.id}
            label={subjectPageTitle(page, locale)}
            locale={locale}
            origin={{
              subject: read.subject.id,
              type: 'wd:Q209163',
              context: page.context?.id ?? read.subject.context,
              definition: page.catalogue?.digest ?? read.subject.release,
              ...(page.context?.population.kind === 'realm' ? { realm: page.context.population.id } : {}),
              returnHref: workReturn ?? '',
            }}
          />
        ) : (
          <AddonProfileEntry
            locale={locale}
            {...(read.subject.type === 'schema:VideoGame' ? { work: read.subject.id } : {})}
          />
        )}
        {read.subject.type === 'wd:Q2620972' && (
          <StoryArcProfileEntry
            id={read.subject.id}
            label={subjectPageTitle(page, locale)}
            locale={locale}
            context={page.context?.id ?? read.subject.context}
            realm={page.context?.population.kind === 'realm' ? page.context.population.id : undefined}
            definition={page.catalogue?.digest}
            via={storyArcPublicOrigin({
              id: read.subject.id,
              locale,
              ...(currentHref ? { currentHref } : {}),
              ...(page.context?.population.kind === 'realm' ? { realm: page.context.population.id } : {}),
            })}
          />
        )}
        {read.subject.type === 'wd:Q95074' && (
          <>
            <CharacterProfileEntry
              via={visitReturn}
              id={read.subject.id}
              label={subjectPageTitle(page, locale)}
              context={page.context?.id ?? read.subject.context}
              {...(realm !== undefined ? { realm } : {})}
              locale={locale}
            />
            <CharacterRelationshipsEntry id={read.subject.id} label={subjectPageTitle(page, locale)} locale={locale} />
          </>
        )}
        {page.views?.includes('characters') && read.subject.type !== 'wd:Q95074' && (
          <CharacterProfileEntry work={read.subject.id} locale={locale} />
        )}
        <AuthoredFieldEntry id={read.subject.id} title={subjectPageTitle(page, locale)} locale={locale} />
        <SubjectFactsEntry
          id={read.subject.id}
          label={subjectPageTitle(page, locale)}
          locale={locale}
          origin={factsOrigin}
        />
        {literaryCorrection}
        {read.subject.type === 'schema:MusicAlbum' && (
          <AlbumProfileEntry
            id={read.subject.id}
            label={subjectPageTitle(page, locale)}
            locale={locale}
            visit={albumVisit ?? 'unsupported'}
          />
        )}
        {read.subject.type === 'schema:Recipe' && (
          <RecipeEditorEntry
            id={read.subject.id}
            label={subjectPageTitle(page, locale)}
            locale={locale}
            context={page.context?.id ?? read.subject.context}
            {...(realm !== undefined ? { realm } : {})}
            previous={visitReturn}
          />
        )}
        {isScreenType(read.subject.type) && (
          <ScreenProfileEntry
            id={read.subject.id}
            label={subjectPageTitle(page, locale)}
            locale={locale}
            context={page.context?.id ?? read.subject.context}
            type={read.subject.type}
            definition={read.subject.release}
            {...(realm ? { realm } : {})}
            {...(currentHref ? { source: currentHref } : {})}
          />
        )}
        {(read.subject.type === 'schema:ComicSeries' || read.subject.type === 'schema:PublicationVolume') && (
          <MangaProfileEntry
            id={read.subject.id}
            label={subjectPageTitle(page, locale)}
            locale={locale}
            origin={mangaObservedOrigin({
              subject: read.subject.id,
              type: read.subject.type as 'schema:ComicSeries' | 'schema:PublicationVolume',
              context: page.context?.id ?? read.subject.context,
              definition: page.catalogue?.digest ?? read.subject.release,
              ...(realm ? { realm } : {}),
              returnHref: workReturn ? `${workReturn}#manga-reader` : '',
            })}
          />
        )}
        <SubjectTermsEntry id={read.subject.id} label={subjectPageTitle(page, locale)} locale={locale} />
        {!overviewHistory && <SubjectChangesLink id={read.subject.id} title={editorialAddress.label} locale={locale} />}
      </EditorialEntry>
    ) : null;
  const renderedActions =
    read && !page.account && !realm ? (
      <>
        {existingActions}
        {!readingLayout && editorialActions}
      </>
    ) : (
      <>
        {existingActions}
        {read && !page.account && realm && (
          <>
            {read.subject.type === 'schema:Person' && peopleCurrentVisit && (
              <PeopleProfileEntry
                id={read.subject.id}
                label={subjectPageTitle(page, locale)}
                locale={locale}
                currentVisit={peopleCurrentVisit}
              />
            )}
            <GameProfileEntry
              id={read.subject.id}
              type={read.subject.type}
              label={subjectPageTitle(page, locale)}
              locale={locale}
              context={page.context?.id ?? read.subject.context}
              {...(realm !== undefined ? { realm } : {})}
              release={page.catalogue?.digest}
              reader={page.requestedReader ?? null}
            />
            {read.subject.type === 'schema:MusicAlbum' && (
              <AlbumProfileEntry
                id={read.subject.id}
                label={subjectPageTitle(page, locale)}
                locale={locale}
                visit={albumVisit ?? 'unsupported'}
              />
            )}
          </>
        )}
      </>
    );
  const editionRating =
    ratingTarget &&
    literarySubject?.type === 'bf:Instance' &&
    literarySubject.id === ratingTarget.id &&
    read &&
    literaryDefinitions &&
    literaryCatalogue?.digest &&
    literaryGrain(literarySubject.type, literaryDefinitions) === 'edition' ? (
      <ReleaseRatings
        target={{
          ...ratingTarget,
          type: literarySubject.type,
          facts: editionRatingFacts({
            subject: literarySubject,
            related: read.related,
            definitions: literaryDefinitions,
            directions: literaryCatalogue.directions,
            digest: literaryCatalogue.digest,
            reader: publicationReader,
            locale,
          }),
        }}
      />
    ) : null;
  // Global overviews use the anonymous projection even for signed-in readers.
  const publicOverview = !realm && !page.requestedBoard && page.requestedReader == null;
  const citationExport =
    overview &&
    read &&
    !page.account &&
    page.catalogue?.state === 'released' &&
    page.catalogue.type === read.subject.type &&
    page.catalogue.definitions &&
    page.catalogue.digest ? (
      <SubjectCitations
        key={JSON.stringify([
          read.subject.id,
          read.subject.revision,
          read.subject.context,
          page.catalogue.digest,
          locale,
        ])}
        admission={readingAdmission}
        publicSource={!framed && publicCitationReading(page, read) ? page : undefined}
        subject={read.subject}
        related={read.related}
        definitions={page.catalogue.definitions}
        directions={page.catalogue.directions}
        digest={page.catalogue.digest}
        reader={publicationReader}
        locale={locale}
        routeLabel={subjectPageTitle(page, locale)}
        context={page.context}
        realm={realm}
      />
    ) : null;
  const jsonLd = renderJsonLd && overview ? subjectPageJsonLd(page, locale) : undefined;
  const viewNavigation =
    tabs?.length && tabLabels
      ? {
          tabs,
          labels: semanticProfiles?.gameReader
            ? { ...tabLabels, names: { ...tabLabels.names, editions: tabLabels.names.releases } }
            : tabLabels,
          locale,
          realm,
          returnTo: visitReturn,
          zoneListReturn,
          base:
            base ??
            heading?.href ??
            subjectHref(
              { id: read?.subject.id ?? page.subject ?? '', label: read ? subjectPageTitle(page, locale) : '' },
              locale,
            ).href,
        }
      : undefined;
  const titleOnly = overview && (invitation || peopleFamily === 'person') && hasOnlyTitle(page);
  const firstCorrection =
    titleOnly &&
    editorialActions &&
    read &&
    !read.account &&
    !page.board &&
    !page.requestedBoard &&
    page.requestedReader == null &&
    !page.continuation &&
    (!page.catalogue || (page.catalogue.state === 'released' && page.catalogue.type === read.subject.type)) &&
    read.subject.context === candidateContext &&
    factsOrigin?.context === candidateContext &&
    !factsOrigin.realm
      ? factsOrigin
      : undefined;
  const invite =
    titleOnly && invitation ? (
      <Empty data-slot="invitation" className="gap-1 bg-muted/40 px-4 py-5">
        <EmptyHeader>
          <EmptyTitle className="text-sm font-normal text-muted-foreground">{invitation}</EmptyTitle>
        </EmptyHeader>
        {firstCorrection && read && (
          <FirstSubjectCorrections
            origin={firstCorrection}
            label={subjectPageTitle(page, locale)}
            locale={locale}
            authorCredit={
              !!releasedDefinitions?.types[read.subject.type]?.properties.includes('schema:author') &&
              !!releasedDefinitions.properties['schema:author']?.relation
            }
          />
        )}
      </Empty>
    ) : null;
  const header = placesSlot(page.document.content, 'header');
  const selectedDocument = selectedStreamDocument(page.document, page.streams);
  // The initial personal read replaces the stream section. Don't offer choices on a retiring window.
  const preparingChoices =
    readerPreferencesPending &&
    ((view === 'characters' &&
      Array.from(walkStructuralContent(platformRegistry, selectedDocument.content)).some(isWorkCharacterList)) ||
      (view === 'editions' && gameReaderEntry(detailIdentity?.subject.type ?? '', detailIdentity?.summary?.types)));
  const hasGameContents = view === 'contents' && gameInitial?.ok && gameInitial.admitted && !page.continuation;
  const renderedDocument = useMemo(() => {
    if (overview && !page.account && !framed && presentation.rating !== 'primary') {
      const projected = projectReadingDocument(
        selectedDocument,
        (node) => node.type === 'RatingSummary' || (compactWatch && node.type === 'ReviewList'),
      );
      return readingOverview ? readingOverviewDocument(projected, readingDomain) : projected;
    }
    if (readingOverview) return readingOverviewDocument(selectedDocument, readingDomain);
    // The inline subject tab shows every populated group, preserving sparse, continued and failed reads.
    if (
      (view === 'relations' || view === 'contents' || view === 'works' || view === 'appearances') &&
      detailIdentity &&
      !page.streams?.selected &&
      !mangaSubject &&
      !literarySubject
    ) {
      const empty = profileRelationWindows(page, { includeAliases: true }).filter(
        ({ status, complete, rows, caughtUp, cursor }) =>
          status === 200 && complete && !rows.length && caughtUp !== false && !cursor,
      );
      if (
        empty.length &&
        (view === 'relations' || hasGameContents || profileRelationWindows(page).some(({ rows }) => rows.length))
      )
        return literaryDetailDocument(selectedDocument, new Set(empty.map(({ node }) => node)));
    }
    if (literarySubject && (view === 'contents' || view === 'editions') && literaryDefinitions) {
      const owned = literaryWindows(profileRelationWindows(page, { includeAliases: true }), literaryDefinitions);
      return literaryDetailDocument(selectedDocument, new Set(owned.map(({ node }) => node)));
    }
    if (mangaSubject && view === 'contents') {
      const owned = mangaReaderWindowScope(profileRelationWindows(page), relations ?? EMPTY_RELATION_DEFINITIONS, view);
      return literaryDetailDocument(selectedDocument, new Set(owned.map(({ node }) => node)));
    }
    return selectedDocument;
  }, [
    readingOverview,
    readingDomain,
    overview,
    framed,
    presentation.rating,
    compactWatch,
    detailIdentity,
    hasGameContents,
    selectedDocument,
    literarySubject,
    literaryDefinitions,
    mangaSubject,
    view,
    page,
    relations,
  ]);
  const CompositionRoot = readingOverview ? BookOverviewRoot : PageRoot;
  const composition = overview && !framed ? splitHeaderDocument(renderedDocument) : { remaining: renderedDocument };
  const detailTop = readingLayout && !!composition.header && placesType(composition.header.content, 'SubjectHeader');
  const chapter =
    overview &&
    !framed &&
    read?.subject.type === 'schema:Chapter' &&
    !page.account &&
    !read.account &&
    read.subject.context === factsContext
      ? read.subject
      : undefined;
  const profileLead = detailTop && peopleFamily;
  const ProfileConnections = profileLead === 'person' && titleOnly === undefined ? RelationDiscovery : NativeDisclosure;
  const profileCredit =
    profileLead === 'person' && read
      ? personCreditOrigin(currentHref, read.subject.id, locale, page.context?.id ?? read.subject.context, realm)
      : undefined;
  const profileReturn =
    profileCredit ?? (profileLead && visitReturn?.endsWith('#literary-reader') ? visitReturn : undefined);
  const music =
    !!read &&
    (read.subject.type === 'schema:MusicComposition' ||
      read.subject.type === 'schema:MusicAlbum' ||
      read.subject.type === recordingType ||
      !!musicReleaseEntry(read.subject.type, read.summary?.types) ||
      !!musicLocationEntry(read.subject.type, read.summary?.types));
  const family =
    readingDomain ??
    peopleFamily ??
    (music
      ? 'music'
      : software || softwareFacts?.kind === 'release'
        ? 'software'
        : read?.subject.type === 'rezics:Platform'
          ? 'platform'
          : mangaSubject
            ? 'manga'
            : 'subject');
  const summaryDocument = projectReadingDocument(
    composition.remaining,
    (node) =>
      node.type !== 'Summary' && !platformRegistry.components.find(({ type }) => type === node.type)?.slots?.length,
  );
  const detailDocument =
    detailTop && !readingOverview && !peopleFamily
      ? projectReadingDocument(composition.remaining, (node) => {
          if (node.type === 'Summary' || node.type === 'Sources') return true;
          if (
            (recipeReading || releaseReading || read.subject.type === 'rezics:VideoWork') &&
            node.type === 'Statements'
          )
            return true;
          if (viewNavigation && ['ThreadList', 'CollectionList'].includes(node.type)) return true;
          if (software || softwareFacts || music || mangaSubject || isAssetProfile(read.subject.type)) {
            return [
              'Statements',
              'MoreStatements',
              'Credits',
              'RelationGroups',
              'OutgoingRelations',
              'SubjectList',
            ].includes(node.type);
          }
          return (
            !!viewNavigation &&
            ['RelationGroups', 'OutgoingRelations'].includes(node.type) &&
            !!page.views?.includes('relations')
          );
        })
      : composition.remaining;
  const detailSections = () => (
    <CompositionRender
      document={detailDocument}
      definitions={pageDefinitions}
      components={pageComponents(framed)}
      root={CompositionRoot}
    />
  );
  const readingParts = useMemo(() => readingOverviewParts(composition.remaining), [composition.remaining]);
  const peopleParts = useMemo(
    () =>
      peopleOverviewParts(
        detailTop && viewNavigation
          ? projectReadingDocument(
              composition.remaining,
              (node) => node.type === 'ThreadList' || node.type === 'CollectionList',
            )
          : composition.remaining,
      ),
    [composition.remaining, detailTop, viewNavigation],
  );
  const overviewHeader = composition.header ? (
    <CompositionRender
      document={composition.header}
      definitions={pageDefinitions}
      components={pageComponents(framed)}
      root={CompositionRoot}
    />
  ) : null;
  const readingLead = (
    <CompositionRender
      document={readingParts.lead}
      definitions={pageDefinitions}
      components={pageComponents(framed)}
      root={CompositionRoot}
    />
  );
  const viewHref = (destination: View) =>
    viewNavigation?.tabs.some(({ view: offered }) => offered === destination)
      ? viewNavigationHref(
          destination === 'reviews' && page.context ? { ...viewNavigation, realm: factsRealm } : viewNavigation,
          destination,
        )
      : undefined;
  const vocabulary = read && subjectCatalogueTagDefinitions(read.subject, page.catalogue);
  // A Zone may name the current release's visible fields without importing the global page's other projections.
  const referenceVocabulary =
    vocabulary ??
    (read?.subject.type === gameReleaseType || read?.subject.type === 'schema:Event' ? zoneVocabulary : undefined);
  const creativeWork = !!read && !!vocabulary && typeExtends(vocabulary, read.subject.type, 'schema:CreativeWork');
  const subjectQuotes =
    overview &&
    !framed &&
    read &&
    !read.account &&
    workAddress &&
    vocabulary &&
    quotationSource(vocabulary, read.subject.type) &&
    read.subject.context === factsContext ? (
      <SubjectQuotes
        key={JSON.stringify([read.subject.id, read.subject.release, factsContext, realm, locale, page.requestedReader])}
        id={read.subject.id}
        title={subjectPageTitle(page, locale)}
        subjectType={read.subject.type}
        locale={locale}
        context={read.subject.context}
        realm={realm ?? factsRealm}
        returnTo={
          read.subject.context === candidateContext
            ? workAddress.href
            : workAddress.href + '?' + new URLSearchParams({ context: read.subject.context })
        }
      />
    ) : null;
  const workIdentity = overview && !framed ? read : view === 'relations' ? detailIdentity : undefined;
  const workSubject = workIdentity?.subject;
  const literaryWork = workSubject && literaryReaderType(workSubject.type, workIdentity?.summary?.types);
  const bookWorkOverview = bookOverview && literaryWork;
  const directory = view === 'relations' && relatedWorkDirectory(page.document);
  const bookDirectoryAvailable =
    bookWorkOverview && !!viewHref('relations') && page.document.content.some((node) => node.type === 'RelatedWorks');
  const softwareOverview = !!software || softwareFacts?.kind === 'release';
  const workRelease = overview
    ? vocabulary
    : workSubject && subjectCatalogueTagDefinitions(workSubject, page.catalogue);
  const workConnections = workSubject &&
    workRelease &&
    !page.account &&
    !workIdentity?.account &&
    workSubject.id === page.subject &&
    workSubject.context === (overview ? factsContext : (page.context?.id ?? workSubject.context)) &&
    (overview || literaryWork) && (
      <WorkConnections
        id={workSubject.id}
        type={workSubject.type}
        label={overview ? subjectPageTitle(page, locale) : subjectLabel}
        context={workSubject.context}
        locale={locale}
        realm={realm ?? factsRealm}
        digest={workSubject.release}
        release={workRelease}
        populated={
          bookDirectoryAvailable || softwareOverview
            ? []
            : Object.entries(workSubject.statements)
                .filter(([, rows]) => rows?.length)
                .map(([id]) => id)
        }
        preview={!!(bookWorkOverview && viewHref('relations'))}
        currentHref={literaryWork || softwareOverview ? currentHref : undefined}
        spoiler={publicationReader.spoilerLevel}
      />
    );
  const hasClassification = detailTop && (readingOverview || !!showcaseWork || creativeWork || !!mangaSubject);
  const bookNavigation = catalogueBook || read?.subject.type === 'schema:Book';
  const overviewNavigation = overview && !framed && !page.account && read && !read.account ? viewNavigation : undefined;
  // A single overview has no panel to switch to. Put the other destinations beside its facts.
  const inlineViews =
    !!overviewNavigation &&
    !bookNavigation &&
    (compactWatch || hasOnlyOverviewPanel(overviewNavigation.tabs, hasClassification));
  const reviewNode = Array.from(walkStructuralContent(platformRegistry, readingParts.reviews.content)).find(
    (node) => node.type === 'ReviewList',
  )?.props.id;
  const bookTop = detailTop && bookOverview;
  const video =
    overview &&
    !framed &&
    read &&
    !page.account &&
    !read.account &&
    videoSource(read.subject.type) &&
    read.subject.context === factsContext
      ? { subject: read.subject, locale, reader: publicationReader, realm: realm ?? factsRealm }
      : undefined;
  const watch = detailTop && !bookTop && (video?.subject.type === videoType || compactWatch) && video;
  const videoWork = watch && watch.subject.type === videoType ? watch : undefined;
  const detailCommunity = detailTop && !readingOverview && !chapter && !videoWork;
  const videoReviews = !compactWatch && typeof reviewNode === 'string';
  const communityLinks = videoWork
    ? readingCommunityDestinations(videoReviews)
    : compactWatch
      ? [{ view: 'discussion' }]
      : (inlineViews || profileLead) && detailCommunity
        ? readingCommunityDestinations(typeof reviewNode === 'string')
        : [];
  // The profile's Details disclosure owns the full record. Keep the directory available on other views.
  const profileDetails =
    profileLead &&
    read &&
    (Object.values(read.subject.statements).some((rows) => rows?.length) ||
      Object.values(read.subject.resolution ?? {}).includes('unresolved') ||
      read.subject.sourceRecords?.length)
      ? viewHref('details')
      : undefined;
  const leadTabs = overviewNavigation?.tabs.filter(
    (tab) =>
      !(profileLead && tab.view === 'details') &&
      !(chapter && tab.view === 'discussion') &&
      !communityLinks.some(({ view }) => view === tab.view),
  );
  const chooseEdition =
    literarySubject &&
    literaryGrain(literarySubject.type, literaryDefinitions) === 'work' &&
    leadTabs?.some((tab) => tab.view === 'editions');
  // Game and Recording readers own their destinations and their visit-specific recovery.
  const factLinks =
    overviewNavigation && (inlineViews || (readingDomain !== 'game' && read?.subject.type !== recordingType)) ? (
      <OverviewFactLinks
        {...overviewNavigation}
        labels={
          chooseEdition
            ? {
                ...overviewNavigation.labels,
                names: {
                  ...overviewNavigation.labels.names,
                  editions: m.literary_edition_choose({}, { locale: locale as never }),
                },
              }
            : overviewNavigation.labels
        }
        includeOtherViews={inlineViews}
        history={overviewHistory}
        tabs={leadTabs ?? overviewNavigation.tabs}
      />
    ) : (
      overviewHistory
    );
  const summaryFacts =
    !readingLayout && !software && (softwareOverviewFacts || factLinks) ? (
      <>
        {softwareOverviewFacts}
        {factLinks}
      </>
    ) : null;
  const summaryNode = summaryFacts
    ? Array.from(walkStructuralContent(platformRegistry, composition.remaining.content)).find(
        (node) => node.type === 'Summary',
      )?.props.id
    : undefined;
  // Multiple ReviewList nodes can share one Subject. Only its first slot hosts the selected article.
  const reviewSummary = useMemo(() => {
    if (
      typeof reviewNode !== 'string' ||
      (!overview && view !== 'reviews') ||
      !page.subject ||
      page.account ||
      page.board ||
      page.requestedBoard ||
      page.reviewQuery ||
      page.continuation
    )
      return;
    return { node: reviewNode, subject: page.subject, pending: readerPreferencesPending };
  }, [reviewNode, overview, view, page, readerPreferencesPending]);
  const reviewCount = page.community && read && typeof reviewNode === 'string' && (
    <BookReviewCount
      community={page.community}
      reviewNode={reviewNode}
      subjectId={read.subject.id}
      queryKey={communityQueryKey}
      locale={locale}
    />
  );
  const workVisit =
    presentation.rating === 'primary' &&
    (readingOverview || (overview && !framed && !page.account && typeof reviewNode === 'string')) &&
    read
      ? {
          subjectId: read.subject.id,
          subjectType: read.subject.type,
          locale,
          returnTo:
            currentHref ??
            workAddress?.href ??
            subjectHref({ id: read.subject.id, label: subjectPageTitle(page, locale) }, locale).href,
        }
      : undefined;
  const charactersHref = viewHref('characters');
  const characterNode =
    readingOverview && charactersHref
      ? Array.from(walkStructuralContent(platformRegistry, selectedDocument.content)).find(isWorkCharacterPreview)
      : undefined;
  const characterPreview = characterNode ? <dataComponents.Appearances {...characterNode.props} /> : null;
  // Use the admitted thread window, including its continuation and retry. A site can offer a
  // discussion destination without embedding that window in the overview.
  const inlineThreads =
    ((compactWatch && readingOverview) || ((compactWatch || chapter) && detailTop && viewNavigation)) &&
    placesType(selectedDocument.content, 'ThreadList') ? (
      <CompositionRender
        document={projectReadingDocument(
          selectedDocument,
          (node) =>
            node.type !== 'ThreadList' &&
            !platformRegistry.components.find((item) => item.type === node.type)?.slots?.length,
        )}
        definitions={pageDefinitions}
        components={pageComponents(framed)}
        root={PageRoot}
      />
    ) : null;
  const watchDiscussion =
    !videoWork &&
    compactWatch &&
    (inlineThreads ??
      (viewNavigation && (
        <ReadingCommunity
          {...viewNavigation}
          tabs={viewNavigation.tabs.filter((tab) => tab.view === 'discussion')}
          community={page.community}
          queryKey={communityQueryKey}
        />
      )));
  const readingCommunity = compactWatch ? (
    watchDiscussion
  ) : (
    <>
      {readingDomain === 'game' && characterPreview}
      {subjectQuotes}
      {typeof reviewNode === 'string' ? (
        <CompositionRender
          document={readingParts.reviews}
          definitions={pageDefinitions}
          components={pageComponents(framed)}
          root={CompositionRoot}
        />
      ) : (
        workVisit && <RatingsOnly {...workVisit} />
      )}
      {viewNavigation && (
        <ReadingCommunity
          {...viewNavigation}
          community={page.community}
          queryKey={communityQueryKey}
          hasReviewSection={placesType(readingParts.reviews.content, 'ReviewList')}
        />
      )}
    </>
  );
  const detailScope = detailTop
    ? JSON.stringify([
        page.subject,
        locale,
        page.context?.id,
        realm,
        page.requestedReader,
        page.requestedBoard,
        geographyZone,
        readingAdmission,
      ])
    : '';
  // These readers retire their own disclosures. The first preference read must not close
  // an open volume, score breakdown or question picker. Mixed documents keep the full reset.
  const reviewDirectory =
    view === 'reviews' &&
    !page.account &&
    typeof reviewNode === 'string' &&
    page.document.content.every((entry) => entry.type === 'RatingSummary' || entry.type === 'ReviewList');
  const panelScope =
    view === 'contents' && (literarySubject || mangaSubject)
      ? JSON.stringify([bookRead?.subject.id, locale, page.context?.id, realm, readingAdmission])
      : reviewDirectory
        ? JSON.stringify([
            page.subject,
            locale,
            page.context?.id,
            realm,
            page.requestedReader,
            page.requestedBoard,
            readingAdmission,
          ])
        : JSON.stringify([
            detailScope,
            reader?.spoilerLevel ?? defaultReader.spoilerLevel,
            reader?.suitability ?? defaultReader.suitability,
          ]);
  const [selection, setSelection] = useState<{ scope: string; value: DetailSelection; request: number }>();
  if (selection && selection.scope !== detailScope) setSelection(undefined);
  const selected =
    selection?.scope === detailScope &&
    ((selection.value === 'classification' && hasClassification) ||
      viewNavigation?.tabs.some((tab) => tab.view === (selection.value === 'chapters' ? 'contents' : selection.value)))
      ? selection.value
      : 'overview';
  const select = (value: DetailSelection) =>
    setSelection((previous) => ({
      scope: detailScope,
      value,
      request: (previous?.request ?? 0) + (value === 'chapters' ? 1 : 0),
    }));
  const contentsTab = useRef<HTMLButtonElement>(null);
  const tabNavigation = inlineViews ? undefined : viewNavigation;
  const bar = tabNavigation ? (
    <ViewTabs
      {...tabNavigation}
      tabs={leadTabs ?? tabNavigation.tabs}
      local={detailTop}
      classification={hasClassification}
      contentsTab={contentsTab}
      shelfSubjectId={bookOverview && literaryDefinitions ? literarySubject?.id : undefined}
      shelfType={bookOverview && literaryDefinitions ? literarySubject?.type : undefined}
      active={detailTop ? (selected === 'chapters' ? 'contents' : selected) : view}
      account={!!page.account}
      book={bookNavigation}
      {...(workLanguages.length > 1 && defaultWorkLanguage
        ? {
            workLanguage: {
              choices: workLanguages,
              current: contentLanguage ?? defaultWorkLanguage,
              choose: (language: string) => setWorkLanguage({ scope: languageScope, language }),
            },
          }
        : {})}
    />
  ) : null;
  const bookEdition =
    !!read &&
    (literaryGrain(read.subject.type, literaryDefinitions) === 'edition' ||
      [read.subject.type, ...(read.summary?.types ?? [])].includes('bf:Instance'));
  const bookParts = useMemo(
    () => (bookTop ? bookOverviewParts(selectedDocument, bookEdition) : undefined),
    [bookTop, bookEdition, selectedDocument],
  );
  const restoreBookCredit = useRef<((id: string) => boolean) | null>(null);
  const literaryFocus = bookOverview && literarySubject && selected === 'overview' && (
    <LiteraryOverviewFocus
      restoreCredit={restoreBookCredit}
      returnToReading={bookEdition && currentAddress.endsWith(editionReadingFragment)}
      series={literarySubject.type === 'schema:BookSeries'}
      preferencesPending={readerPreferencesPending}
      reader={page.requestedReader ?? undefined}
      source={page}
      subject={literarySubject.id}
      label={subjectPageTitle(page, locale)}
      locale={locale}
      context={page.context}
    />
  );
  const tagDestination = detailTop && viewHref('details');
  const tagProps =
    read && !page.account && (showcaseWork || creativeWork || readingOverview)
      ? {
          subject: read.subject,
          related: read.related,
          definitions: subjectCatalogueTagDefinitions(read.subject, page.catalogue),
          locale,
          realm,
          spoilerThreshold: (reader ?? defaultReader).spoilerLevel,
        }
      : undefined;
  const overviewTags = tagProps && (
    <SubjectConceptTags
      {...tagProps}
      previewHref={tagDestination ? `${tagDestination}#work-tags` : undefined}
      currentHref={currentHref}
    />
  );
  const classification =
    hasClassification &&
    (tagProps ? (
      <SubjectConceptTags {...tagProps} classification currentHref={tagDestination || currentHref} />
    ) : (
      <p role="status" className="text-sm text-muted-foreground">
        {m.subject_work_tags_unavailable({}, { locale: locale as never })}
      </p>
    ));
  const workTypeLabel =
    read && referenceVocabulary && !peopleFamily
      ? fieldLabel(pageText(referenceVocabulary.types[read.subject.type]?.labels, locale), locale).text
      : undefined;
  const workPublication =
    detailTop && read && isPublicationWork(read.subject.type) ? (
      <SubjectWorkPublication typeLabel={workTypeLabel} />
    ) : null;
  const audienceProfile =
    detailTop &&
    read &&
    releasedDefinitions &&
    !compactWatch &&
    !peopleFamily &&
    page.context?.population.kind !== 'realm'
      ? libraryProfile(releasedDefinitions, read.subject.type)
      : undefined;
  const audience = read && audienceProfile?.entryStateSet && (
    <WorkAudienceStatus
      subjectId={read.subject.id}
      locale={locale}
      profile={audienceProfile}
      title={subjectPageTitle(page, locale)}
    />
  );
  const seriesOrigin =
    bookParts && !framed && visitReturn && mangaSubject?.type === 'schema:PublicationVolume'
      ? mangaSeriesOrigin(visitReturn, mangaSubject.id, realm)
      : undefined;
  const bookLead = bookParts
    ? {
        creditsHref: viewHref('credits'),
        reviewCount,
        destinations: chooseEdition ? null : factLinks,
        workPublication,
        audience: (
          <>
            {audience}
            {read?.subject.type === 'schema:Book' && page.context?.population.kind !== 'realm' && (
              <ReadingMatches subjectId={read.subject.id} locale={locale} title={subjectPageTitle(page, locale)} />
            )}
          </>
        ),
        edition: bookEdition,
        parentWork: mangaSubject ? (
          <MangaSeriesNavigation
            subject={mangaSubject}
            locale={locale}
            returnTo={seriesOrigin?.href}
            windows={profileRelationWindows(page)}
            definitions={relations ?? EMPTY_RELATION_DEFINITIONS}
            reader={reader ?? defaultReader}
            showOverview={() => select('overview')}
          />
        ) : (
          bookParts.parentWork &&
          bookParts.parentWork.content.length > 0 && (
            <CompositionRender
              document={bookParts.parentWork}
              definitions={pageDefinitions}
              components={pageComponents(framed)}
              root={PageRoot}
            />
          )
        ),
        showRatings: () => select('overview'),
        menu: (
          <BookDetails
            restoreCredit={restoreBookCredit}
            locale={locale}
            renderMenu={
              read && actions
                ? (entries, triggerRef) => (
                    <SubjectMoreActions
                      placement="detail-lead"
                      bookActions={bookActions}
                      id={read.subject.id}
                      canonicalHref={
                        subjectHref({ id: read.subject.id, label: subjectPageTitle(page, locale) }, locale).href
                      }
                      verification={verification}
                      getCoverReport={() => catalogueCoverReport(read.subject, read.summary)}
                      extraEntries={entries}
                      triggerRef={triggerRef}
                    />
                  )
                : undefined
            }
          >
            {bookParts.editions.content.length > 0 && (
              <CompositionRender
                document={bookParts.editions}
                definitions={pageDefinitions}
                components={pageComponents(framed)}
                root={PageRoot}
              />
            )}
          </BookDetails>
        ),
        body: (
          <>
            {chooseEdition && factLinks}
            <CompositionRender
              document={readingParts.lead}
              definitions={pageDefinitions}
              components={pageComponents(framed)}
              root={CompositionRoot}
            />
            {tagDestination && overviewTags}
            {literaryFocus}
          </>
        ),
      }
    : undefined;
  // The name and fact readers retire their controls when their public observation changes.
  // Keep the same observation through unrelated updates to the surrounding Subject.
  const profilePublic = useMemo(
    () => (read ? composedSubjectRead(read) : undefined),
    [page, read?.subject, read?.related, read?.account, read?.summary],
  );
  const claimable = peopleFamily === 'person' || peopleFamily === 'organization';
  const peopleProfiles = (
    <>
      {overview && read && profilePublic && !page.account && read.subject.type === 'schema:Organization' ? (
        <OrganizationOverview
          id={read.subject.id}
          context={read.subject.context}
          source={page}
          locale={locale}
          reader={page.requestedReader ?? null}
          {...(realm !== undefined ? { realm } : {})}
          link={ContextLink}
          public={profilePublic}
          release={page.catalogue?.state === 'released' ? page.catalogue.definitions : undefined}
          documents={read.documents}
          preferences={readerPreferencesPending ? null : (reader ?? null)}
          currentHref={workReturn}
          returnTo={visitReturn}
        />
      ) : null}
      {overview && read && profilePublic && !page.account && read.subject.type === 'wd:Q95074' ? (
        <CharacterOverview
          selection={page.context}
          realm={realm}
          previous={visitReturn}
          source={page}
          viewer={page.requestedReader ?? null}
          locale={locale}
          public={profilePublic}
          documents={read.documents}
          release={page.catalogue?.state === 'released' ? page.catalogue.definitions : undefined}
          link={ContextLink}
          {...(reader && reader !== defaultReader ? { reader } : {})}
        />
      ) : null}
      {overview && read && profilePublic && !page.account && read.subject.type === 'schema:Person' ? (
        <PersonOverview
          selection={page.context}
          source={page}
          viewer={page.requestedReader ?? null}
          locale={locale}
          public={profilePublic}
          documents={read.documents}
          release={page.catalogue?.state === 'released' ? page.catalogue.definitions : undefined}
          link={ContextLink}
          {...(reader && reader !== defaultReader ? { reader } : {})}
        />
      ) : null}
    </>
  );
  const benchmarkEntry = overview && !framed && read && !page.account && !read.account && (
    <SubjectBenchmarkEntry subjectId={read.subject.id} subjectType={read.subject.type} locale={locale} />
  );
  const platformOverview =
    overview &&
    read?.subject.type === 'rezics:Platform' &&
    !page.account &&
    !read.account &&
    read.subject.context === factsContext ? (
      <PlatformOverview
        subject={read.subject}
        related={read.related}
        definitions={vocabulary}
        locale={locale}
        link={ContextLink}
      />
    ) : null;
  const chapterOverview = chapter && (
    <ChapterOverview
      title={subjectPageTitle(page, locale)}
      preferencesPending={readerPreferencesPending}
      subject={chapter}
      actions={
        <ChapterSubjectActions
          id={chapter.id}
          title={subjectPageTitle(page, locale)}
          locale={locale as Locale}
          discussion={
            inlineThreads && page.community?.regions.discussion?.state === 'ready' ? undefined : viewHref('discussion')
          }
          returnTo={actions ? (currentHref ?? workAddress?.href) : undefined}
        />
      }
      scope={{
        id: chapter.id,
        context: chapter.context,
        realm,
        locale,
        spoiler: publicationReader.spoilerLevel,
      }}
      origin={visitReturn}
      workReturn={finiteWorkRegionAddress ?? workReturn}
      editor={(placement, allowUnqualified) => (
        <HostedChapterEditor
          placement={placement}
          allowUnqualified={allowUnqualified}
          id={chapter.id}
          type={chapter.type}
          label={subjectPageTitle(page, locale)}
          context={chapter.context}
          realm={realm}
          locale={locale}
        />
      )}
    />
  );
  const assetReading =
    overview &&
    !framed &&
    read &&
    !page.account &&
    !read.account &&
    workReturn &&
    isAssetProfile(read.subject.type) &&
    read.subject.context === factsContext
      ? projectAsset({
          subject: read.subject,
          related: read.related,
          definitions: vocabulary ?? zoneVocabulary,
          locale,
          reader: publicationReader,
          readerPreferencesPending,
          link: ContextLink,
          realm,
          viewer: page.requestedReader,
        })
      : undefined;
  const assetReturn =
    assetReading?.inspect && visitReturn?.startsWith(`/${locale}/subjects/`) ? visitReturn : undefined;
  const zoneAsset =
    detailTop && geographyZone && read && isAssetShelf(read.subject.type)
      ? assetDetail(assetReading, viewHref('gallery'), () => select('overview'))
      : undefined;
  const MoreActions = watch && requestVideoRating ? VideoMoreActions : SubjectMoreActions;
  const PageLayout = watch ? WatchLayout : 'div';
  const detailLead =
    detailTop && read && !bookTop
      ? {
          family: chapter ? 'chapter' : family,
          compactWatch,
          video: watch
            ? (caption: ReactNode, menu: ReactNode, description: ReactNode) => (
                <VideoOverview {...watch} caption={caption} menu={menu} description={description} />
              )
            : undefined,
          asset: zoneAsset,
          inspection:
            chapterOverview ||
            (!zoneAsset && assetReading?.inspect && (
              <AssetLead key={detailScope} reading={assetReading} showOverview={() => select('overview')} />
            )),
          eventPlaces:
            music && !page.account && !read.account && read.subject.context === factsContext
              ? eventPlaces(read, page.catalogue, publicationReader, locale, realm)
              : null,
          typeLabel: !readingDomain ? workTypeLabel : undefined,
          workPublication: softwareFacts?.kind === 'release' ? softwareOverviewFacts : workPublication,
          audience,
          follow: !!peopleFamily && !!actions,
          showScore:
            presentation.rating === 'primary' &&
            !chapterOverview &&
            (!!workVisit || placesType(composition.remaining.content, 'RatingSummary')),
          showLibrary:
            presentation.library !== 'secondary' ||
            readingOverview ||
            !!software ||
            !!softwareFacts ||
            !!mangaSubject ||
            !!showcaseWork ||
            read.subject.type === gameReleaseType ||
            isAssetProfile(read.subject.type),
          creditsHref: viewHref('credits'),
          reviewCount,
          showRatings: () => select('overview'),
          menu: actions && (
            <>
              {videoWork && <VideoCommentButton locale={locale} />}
              <MoreActions
                key={requestVideoRating ? detailScope : undefined}
                {...(requestVideoRating ? { requestVideoRating } : {})}
                placement="detail-lead"
                bookActions={bookActions}
                showFollow={!peopleFamily}
                favoriteMode={chapter ? 'none' : undefined}
                extraEntries={
                  video
                    ? videoTools(video)
                    : claimable
                      ? [
                          {
                            type: 'link',
                            label: m.agentclaim_claim({}, { locale: locale as never }),
                            href: `/${locale}/accounts?claimSubject=${encodeURIComponent(read.subject.id)}`,
                          },
                        ]
                      : []
                }
                id={read.subject.id}
                canonicalHref={subjectHref({ id: read.subject.id, label: subjectPageTitle(page, locale) }, locale).href}
                verification={verification}
                getCoverReport={() => catalogueCoverReport(read.subject, read.summary)}
              />
            </>
          ),
          summary: peopleFamily ? (
            <PeopleProfileContext locale={locale} detailsHref={profileDetails}>
              {claimable && (
                <PublicClaims key={read.subject.id} scope={{ subjectId: read.subject.id }} locale={locale} />
              )}
              {peopleProfiles}
            </PeopleProfileContext>
          ) : (
            <CompositionRender
              document={summaryDocument}
              definitions={pageDefinitions}
              components={pageComponents(framed)}
              root={CompositionRoot}
            />
          ),
          tags: tagDestination ? overviewTags : null,
          destinations: peopleFamily ? (
            inlineViews ? (
              factLinks
            ) : (
              overviewHistory
            )
          ) : (
            <>
              {platformOverview}
              {referenceVocabulary && (
                <ReferenceFacts
                  subject={read.subject}
                  related={read.related}
                  definitions={referenceVocabulary}
                  title={subjectPageTitle(page, locale)}
                  locale={locale}
                  link={ContextLink}
                  detailsHref={viewHref('details')}
                  returnHref={workReturn}
                  realm={realm}
                  zone={geographyZone}
                />
              )}
              {read.subject.type === gameReleaseType && <GameReleasePackages />}
              {ratingTarget && (read.subject.type === gameReleaseType || read.subject.type === 'rezics:GameEdition') && (
                <ReleaseRatings
                  target={{
                    ...ratingTarget,
                    type: read.subject.type,
                    facts: gameRatingFacts(composedSubjectRead(read).subject, locale),
                  }}
                />
              )}
              {benchmarkEntry}
              {!chapter && factLinks}
              {videoWork && viewNavigation && (
                <ReadingCommunity
                  {...viewNavigation}
                  linksOnly
                  community={page.community}
                  queryKey={communityQueryKey}
                  hasReviewSection={videoReviews}
                  labels={{
                    ...viewNavigation.labels,
                    names: {
                      ...viewNavigation.labels.names,
                      discussion: m.video_watch_topics({}, { locale: locale as never }),
                      reviews: m.video_watch_reviews({}, { locale: locale as never }),
                    },
                  }}
                />
              )}
            </>
          ),
        }
      : undefined;
  const subjectContextNavigation = (
    <>
      {!page.account && (
        <ContextNavigation
          context={page.context}
          shelf={shelf}
          {...(realm !== undefined ? { realm } : {})}
          href={subjectUrlForView(
            subjectHref({ id: page.subject ?? '', label: subjectLabel ?? subjectPageTitle(page, locale) }, locale),
            view,
          )}
          locale={locale}
        />
      )}
    </>
  );
  const workTitles =
    overview && read && !page.account && workAddress ? (
      <WorkNamesEntry
        subject={read.subject}
        ancestors={read.summary?.types}
        source={page}
        locale={locale}
        context={page.context?.id ?? null}
        release={page.catalogue?.state === 'released' ? page.catalogue.definitions : undefined}
        releaseDigest={page.catalogue?.digest}
        termsAuthority={publicOverview ? undefined : page.termsAuthority}
        expectedReader={publicOverview ? undefined : page.requestedReader}
        link={ContextLink}
        sourcesHref={contextHref(`${workAddress.href}/sources`, realm)}
      />
    ) : null;
  const aboutOwner =
    detailTop && read && !page.account && !read.account
      ? { kind: 'subject' as const, id: read.subject.id, context: read.subject.context }
      : undefined;
  const introduction = useMemo(
    () =>
      detailTop && read && !read.account ? subjectIntroduction(page, read.subject, locale, contentLanguage) : undefined,
    [detailTop, page, read?.subject, read?.account, locale, contentLanguage],
  );
  const aboutArticle = aboutOwner && introduction && (
    <AboutPost
      owner={aboutOwner}
      title={
        readingDomain === 'game'
          ? m.game_reader_overview_title({}, { locale: locale as never })
          : m.subject_about_article({ title: subjectPageTitle(page, locale) }, { locale: locale as never })
      }
    />
  );
  const gameGalleryHref = viewHref('gallery');
  const gameOverview =
    readingDomain === 'game' && read && semanticProfiles?.gameReader ? (
      <GameOverview
        readerPreferencesPending={readerPreferencesPending}
        release={releasedDefinitions}
        compact
        source={page}
        reader={page.requestedReader ?? null}
        id={read.subject.id}
        type={read.subject.type}
        context={page.context?.id ?? read.subject.context}
        locale={locale}
        {...(realm !== undefined ? { realm } : {})}
        spoiler={reader && reader !== defaultReader ? reader.spoilerLevel : undefined}
        {...(returnCheck?.selection ? { returnSelection: returnCheck.selection } : {})}
        {...(gameInitial ? { initial: gameInitial } : {})}
        lead={overviewHeader}
        panel={renderDetailPanels}
        about={aboutArticle}
        community={readingCommunity}
        visitHref={currentHref}
        media={
          gameGalleryHref
            ? gameOverviewMedia({
                subject: read.subject,
                related: read.related,
                realm,
                definitions: releasedDefinitions,
                reader: reader ?? defaultReader,
                locale,
                href: gameGalleryHref,
              })
            : null
        }
        destinations={{
          contents: viewHref('contents'),
          editions: viewHref('editions'),
          characters: charactersHref,
          credits: viewHref('credits'),
          relations: viewHref('relations'),
          details: viewHref('details'),
          gallery: gameGalleryHref,
          requirements: viewHref('requirements'),
        }}
      />
    ) : null;
  // Keep the parent sequence above subject-keyed detail panels. Each episode owns its discussion.
  const episodeOverview = compactWatch && readingDomain === 'screen' && presentation.layout === 'episode';
  const screenOverview =
    readingDomain === 'screen' && read ? (
      <ScreenProfileOverview
        currentHref={currentHref}
        contentsHref={viewHref('contents')}
        galleryHref={viewHref('gallery')}
        detailsHref={viewHref('details')}
        creditsHref={viewHref('credits')}
        charactersHref={charactersHref}
        characterPreview={characterPreview}
        sourcesHref={workAddress ? contextHref(`${workAddress.href}/sources`, realm) : undefined}
        afterEpisodes={<Fragment key={panelScope}>{readingCommunity}</Fragment>}
        compact
        locale={locale}
        public={composedSubjectRead(read)}
        bounds={profileRelationPages(page).bounds}
        link={ContextLink}
        {...(page.context?.id ? { context: page.context.id } : {})}
        {...(realm ? { realm } : {})}
        viewerKey={page.requestedReader ?? null}
        {...(reader && reader !== defaultReader
          ? { readerSpoilerLevel: reader.spoilerLevel, suitability: reader.suitability }
          : {})}
      />
    ) : null;
  // Standalone links serve templates without the standard actions and Realm overviews without Contribute.
  const standaloneReview = overview && !(readingLayout && editorialActions);
  const contextReview =
    standaloneReview && workAddress && factsContext ? (
      <a
        className={reviewLink}
        href={`${subjectUrlForView(workAddress, 'context-review')}?${new URLSearchParams({ context: factsContext, ...(realm ? { realm } : {}) })}`}
      >
        {m.context_title({}, { locale: locale as never })}
      </a>
    ) : null;
  const relationEdit =
    standaloneReview && workAddress && read?.subject.context === candidateContext && !realm ? (
      <a className={reviewLink} href={subjectUrlForView(workAddress, 'relation-edit')}>
        {m.relation_title({}, { locale: locale as never })}
      </a>
    ) : null;
  const editorialReview = (
    <>
      {curation}
      {(contextReview || relationEdit) && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {contextReview}
          {relationEdit}
        </div>
      )}
    </>
  );
  const literaryReading =
    literarySubject &&
    ((!bookOverview && overview) || view === 'contents' || (view === 'editions' && pageStreamHeading === undefined)) ? (
      <LiteraryReaderEntry
        work={literarySubject}
        related={bookRead!.related}
        source={page}
        locale={locale}
        context={page.context}
        definitions={literaryDefinitions}
        descriptorState={literaryCatalogue?.state}
        digest={literaryDefinitions ? literaryCatalogue?.digest : undefined}
        directions={literaryDefinitions ? literaryCatalogue?.directions : undefined}
        windows={profileRelationWindows(page, { includeAliases: true })}
        reader={reader ?? defaultReader}
        view={view}
        compactContents={view === 'contents'}
        directoryNodes={
          view === 'contents' && (detailIdentity || page.streams?.selected)
            ? page.streams?.entries.map(({ node }) => node)
            : undefined
        }
        pageOwnsTitle={framed && view === 'editions' && pageStreamHeading === undefined}
        {...(realm !== undefined ? { realm } : {})}
        continuation={page.continuation}
        selectedNode={selectedNode}
        selectedStreamProperty={selectedStreamProperty}
        selectedStreamDirection={selectedStreamDirection}
        viewer={page.requestedReader ?? null}
      />
    ) : null;
  const mangaReading =
    mangaSubject && (view === 'overview' || view === 'contents' || view === 'editions') ? (
      <MangaReaderEntry
        source={page}
        subject={mangaSubject}
        returnSeries={seriesOrigin?.id}
        related={bookRead!.related}
        label={subjectPageTitle(page, locale)}
        locale={locale}
        view={view}
        context={page.context?.id ?? mangaSubject.context ?? null}
        {...(realm !== undefined ? { realm } : {})}
        continuation={page.continuation}
        viewer={page.requestedReader ?? null}
        admission={readingAdmission}
        {...(currentHref !== undefined ? { currentHref } : {})}
        release={page.catalogue?.state === 'released' ? page.catalogue.definitions : undefined}
        propertyLabels={page.catalogue?.state === 'released' ? page.catalogue.definitions?.properties : undefined}
        definitions={relations ?? EMPTY_RELATION_DEFINITIONS}
        windows={profileRelationWindows(page)}
        reader={reader ?? defaultReader}
        link={ContextLink}
      />
    ) : null;
  const afterHeader = overview ? (
    <>
      {!detailTop && bar}
      {!readingLayout && !software && overviewTags}
      {invite}
    </>
  ) : null;
  const contents = detailTop && (bookTop || !!mangaSubject) && viewHref('contents');
  const discoveryLinks = (visible: boolean) =>
    overview &&
    !page.account &&
    read && (
      <div className="flex min-w-0 flex-wrap gap-2">
        {!detailTop && benchmarkEntry}
        {!framed && !read.account && (
          <FicLink
            id={read.subject.id}
            type={read.subject.type}
            types={read.summary?.types}
            context={read.subject.context}
            realm={realm}
            locale={locale}
          />
        )}
        <a
          href={atlasListHref({ scope: 'public', subjectId: read.subject.id })}
          className={buttonVariants({
            variant: 'outline',
            size: 'sm',
            className: 'ui-control-sm',
          })}
        >
          {m.atlas_entry_subject()}
        </a>
        {visible && (!vocabulary || !['schema:Place', 'schema:AdministrativeArea'].includes(read.subject.type)) && (
          <Exposure operation="geo.query">
            <SubjectGeographyEntry subjectId={read.subject.id} locale={locale} zone={geographyZone} />
          </Exposure>
        )}
        {!read.account && !isAssetProfile(read.subject.type) && read.subject.context === factsContext && (
          <AssetDiscovery
            subject={read.subject}
            locale={locale}
            realm={realm}
            definitions={subjectCatalogueTagDefinitions(read.subject, page.catalogue)}
          />
        )}
      </div>
    );
  const arcOverview =
    overview && !readingOverview && read && !page.account ? (
      <StoryArcOverview
        address={currentAddress}
        subject={read.subject}
        definitions={vocabulary}
        source={page}
        reader={page.requestedReader ?? null}
        settings={reader}
        id={read.subject.id}
        context={page.context?.id ?? read.subject.context}
        locale={locale}
        {...(realm !== undefined ? { realm } : {})}
      />
    ) : null;
  const afterViewing = compactWatch || presentation.layout === 'program';
  const comparison = overview &&
    !framed &&
    !readerPreferencesPending &&
    read &&
    !page.account &&
    !read.account &&
    !page.requestedBoard &&
    read.subject.id === page.subject &&
    read.subject.context === factsContext &&
    (factsRealm || (!realm && factsContext === candidateContext)) && (
      <SubjectComparison
        source={page}
        queryKey={communityQueryKey}
        id={read.subject.id}
        title={subjectPageTitle(page, locale)}
        context={read.subject.context}
        realm={factsRealm}
        reader={page.requestedReader ?? null}
        locale={locale}
      />
    );
  function renderDetailPanels(gameBody?: ReactNode, gameTools?: ReactNode): ReactNode {
    // The first preference read can retire spoiler-sensitive content while a contributor
    // already has a menu open. Keep the tools mounted for the same reader and Subject.
    const overviewTools = readingLayout ? (
      <>
        <ReadingOverviewTools
          locale={locale}
          discovery={(open) => (
            <Fragment key={panelScope}>
              {gameTools}
              {discoveryLinks(open)}
            </Fragment>
          )}
        >
          <Fragment key={panelScope}>
            {compactWatch && (
              <>
                {classification && (
                  <NativeDisclosure label={m.subject_classification({}, { locale: locale as never })}>
                    {classification}
                  </NativeDisclosure>
                )}
                {arcOverview}
                {subjectQuotes}
                {workTitles}
                {comparison}
                {workConnections}
              </>
            )}
            {detailTop && citationExport}
            {!software && !peopleFamily && !readingOverview && (
              <CharacterAssociationBridge source={page}>{connections}</CharacterAssociationBridge>
            )}
            {detailLead && read && (
              <SubjectCoverCorrection read={read} title={subjectPageTitle(page, locale)} locale={locale} />
            )}
            {!bookOverview && supplementaryActions}
            {detailLead && !detailLead.showLibrary && existingActions}
            {bookParts && (
              <CompositionRender
                document={bookParts.related}
                definitions={pageDefinitions}
                components={pageComponents(framed)}
                root={PageRoot}
              />
            )}
            {detailTop && read && (
              <SubjectPurchaseSlot
                context={{ subjectId: read.subject.id, subjectType: read.subject.type, locale }}
                region={detailLead && (!detailLead.showLibrary || compactWatch) ? 'both' : 'private'}
              />
            )}
            {literarySubject && (
              <LiteraryOverviewGaps
                work={literarySubject}
                related={read!.related}
                catalogue={page.catalogue}
                reader={reader ?? defaultReader}
                locale={locale}
              />
            )}

            {!tagDestination && !peopleFamily && overviewTags}
          </Fragment>
          {realm ? literaryCorrection && <div className="min-w-0 py-2">{literaryCorrection}</div> : editorialActions}
          {editorialReview}
        </ReadingOverviewTools>
        <SubjectSources key={panelScope} />
      </>
    ) : null;
    return (
      <SubjectDetailTabs
        // Profiles have no private detail panels. Keep navigation and retry mounted while the response
        // scope resets each cover, spoiler and media disclosure.
        key={
          page.account
            ? JSON.stringify([page.account.id, page.account.handle, locale, view, page.subject])
            : readingLayout && detailTop
              ? detailScope
              : panelScope
        }
        overview={page}
        overviewTools={overviewTools}
        panelScope={panelScope}
        navigation={detailTop ? tabNavigation : undefined}
        bar={bar}
        classification={classification}
        selection={selected}
        chaptersRequested={!!selection?.request}
        select={select}
        render={(panel) => (
          <SubjectPage
            key={panel.view === 'contents' ? (selection?.request ?? 0) : panel.view}
            {...panel}
            framed
            locale={locale}
            messages={messages}
            reader={reader ?? defaultReader}
            readingAdmission={readingAdmission}
            readerPreferencesPending={readerPreferencesPending}
            subjectLabel={subjectPageTitle(page, locale)}
            {...(verification ? { verification } : {})}
            {...(link ? { link } : {})}
            {...(relations || panel.relations ? { relations: { ...relations, ...panel.relations } } : {})}
            renderJsonLd={false}
          />
        )}
      >
        {gameBody}
        {chapter && detailTop && factLinks}
        {!gameBody && !bookParts && aboutArticle}
        {!header && gameBody && (
          <>
            {bar}
            {invite}
          </>
        )}
        {overview && recipeReturnInput.kind !== 'absent' && (
          <RecipeCurrentVisitReturn
            locale={locale}
            address={currentAddress}
            {...(recipeReturn ? { intent: recipeReturn } : {})}
            {...(recipeReturnState ? { state: recipeReturnState } : {})}
            {...(recipeReturnInput.kind === 'invalid' ? { invalid: true } : {})}
            {...(recipeRestartHref ? { restartHref: recipeRestartHref } : {})}
          />
        )}
        {read && !page.account && read.subject.type === 'schema:MusicAlbum' && (
          <AlbumCurrentVisitReturn
            locale={locale}
            current={albumCurrent}
            validateAddress={validateAlbumReturnAddress}
          />
        )}
        {!overview && heading && (
          <header className="min-w-0 space-y-1" data-slot="view-heading">
            <p className="text-sm break-words">
              <a className={`${linkClass} ${linkColor}`} href={contextHref(heading.href, realm)}>
                {heading.title}
              </a>
            </p>
            <h1 className="font-sans text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              {heading.label}
            </h1>
          </header>
        )}
        {!detailLead && chapterOverview}
        {view === 'contents' &&
          bookRead &&
          !page.account &&
          !framed &&
          (bookRead.subject.type === 'schema:TVSeries' || bookRead.subject.type === 'schema:TVSeason') && (
            <ScreenPartEntry
              id={bookRead.subject.id}
              type={bookRead.subject.type}
              label={subjectLabel ?? pageText(bookRead.subject.labels, locale).text}
              locale={locale}
              context={bookRead.subject.context}
              realm={realm}
            />
          )}
        {view === 'contents' && bookRead && (literarySubject || mangaSubject) ? (
          <BookContentsFormats
            page={page}
            preferencesPending={readerPreferencesPending}
            key={JSON.stringify([
              bookRead.subject.id,
              chapterFocus(currentAddress),
              page.context?.id,
              realm,
              readingAdmission,
              returningToBookChapters,
            ])}
            subjectId={bookRead.subject.id}
            locale={locale}
            book={bookRead.subject}
            label={subjectLabel ?? pageText(bookRead.subject.labels, locale).text}
            chapterFocus={chapterFocus(currentAddress)}
            spoiler={publicationReader.spoilerLevel}
            workReturn={bookContentsReturn}
            onlineFirst={returningToBookChapters}
            locate={
              !chapterFocus(currentAddress) &&
              (returningToBookChapters || currentAddress.endsWith(bookContentsFragment))
            }
            onlineOnly={
              ['schema:Book', 'schema:PublicationVolume', 'bf:Instance'].includes(bookRead.subject.type) &&
              profileRelationWindows(page).every(
                ({ status, rows, next }) => status === 200 && rows.length === 0 && !next,
              )
            }
            kind={
              mangaSubject
                ? 'manga'
                : literaryGrain(bookRead.subject.type, literaryDefinitions) === 'series'
                  ? 'series'
                  : 'book'
            }
          >
            {literaryReading}
            {mangaReading}
          </BookContentsFormats>
        ) : (
          <>
            {literaryReading}
            {mangaReading}
          </>
        )}
        {assetReading && (
          <AssetOverview
            reading={assetReading}
            galleryHref={viewHref('gallery')}
            lead={detailTop}
            inspected={!!zoneAsset}
          />
        )}
        {!detailTop && platformOverview}
        {detailTop && vocabulary && read && read.subject.type === 'schema:Recipe' ? (
          <RecipeMethod
            address={currentAddress}
            realm={realm}
            subject={read.subject}
            related={read.related}
            definitions={vocabulary}
            locale={locale}
            documents={read.documents}
            link={ContextLink}
          />
        ) : overview && read && !page.account && recipeReading ? (
          <PublicationOverlayView
            reading={{ kind: 'recipe', fields: recipeReading.fields }}
            subject={read.subject}
            related={read.related}
            locale={locale}
            link={ContextLink}
            {...(read.documents !== undefined ? { documents: read.documents } : {})}
          />
        ) : null}
        {overview && read && !page.account && releaseReading && (!detailTop || !referenceVocabulary) ? (
          <PublicationOverlayView
            reading={{ kind: 'release', fields: releaseReading.fields }}
            subject={read.subject}
            related={read.related}
            locale={locale}
            link={ContextLink}
          />
        ) : null}
        {!readingContext && subjectContextNavigation}
        {!readingLayout && workTitles}
        {overview && !readingOverview && read && !page.account && showcaseWork && workReturn ? (
          <WorkFranchiseOverview
            subject={read.subject}
            windows={workWindows}
            related={read.related}
            definitions={relations ?? EMPTY_RELATION_DEFINITIONS}
            locale={locale}
            returnTo={workReturn}
            {...(currentHref !== undefined ? { currentHref } : {})}
            {...(workRelationsHref ? { relationsHref: workRelationsHref } : {})}
            {...(reader && reader !== defaultReader ? { readerSpoiler: reader.spoilerLevel } : {})}
            link={ContextLink}
          />
        ) : null}
        {!overview &&
        read &&
        !page.account &&
        finiteWorkRegionRequested &&
        workReturn &&
        workSelection &&
        FiniteWorkRegionReader ? (
          <FiniteWorkRegionReader
            page={page}
            selection={workSelection}
            reading={read}
            definitions={relations ?? EMPTY_RELATION_DEFINITIONS}
            locale={locale}
            returnTo={workReturn}
            {...(currentHref !== undefined ? { currentHref } : {})}
            {...(workRelationsHref ? { relationsHref: workRelationsHref } : {})}
            {...(reader && reader !== defaultReader ? { readerSpoiler: reader.spoilerLevel } : {})}
            link={ContextLink}
            {...(onWorkContinue ? { onContinue: onWorkContinue } : {})}
          />
        ) : null}
        {visitReturn &&
        !shelf &&
        !framed &&
        !screenReturn &&
        !collectionVisit &&
        !seriesOrigin &&
        !profileReturn &&
        !assetReturn &&
        !(read?.subject.type === 'schema:Chapter' && chapterFocus(visitReturn)) ? (
          softwareFacts?.kind === 'release' &&
          softwareFacts.application &&
          read &&
          visitReturn.startsWith(`/${locale}/subjects/${softwareFacts.application.id}/`) &&
          visitReturn.endsWith('#software-releases') ? (
            <SoftwareHistoryReturn
              href={visitReturn}
              locale={locale}
              release={read.subject.id}
              membership={softwareFacts.application.membership}
            />
          ) : (
            <p>
              <a
                className={`${linkClass} ${linkColor} inline-flex items-center underline underline-offset-4`}
                href={visitReturn}
                onClick={
                  volumeReturn
                    ? returnToSeries
                    : visitReturn.endsWith('#software-releases')
                      ? returnToFilePair
                      : returnToNativeRelease
                }
              >
                {volumeReturn
                  ? m.literary_series_return({}, { locale: locale as never })
                  : visitReturn.endsWith('/library/import-vndb#vndb-current-library')
                    ? m.library_vndb_browse_back({}, { locale: locale as never })
                    : zoneVisitReturn(visitReturn, locale)
                      ? m.zone_return({}, { locale: locale as never })
                      : m.recording_reader_return({}, { locale: locale as never })}
              </a>
            </p>
          )
        ) : null}
        {overview && read && !page.account && returnSource && returnSource !== read.subject.id ? (
          <CatalogueFileReturnLink
            id={returnSource}
            locale={locale}
            {...(currentHref !== undefined ? { currentHref } : {})}
            link={ContextLink}
          />
        ) : null}
        {overview && read && !page.account ? (
          <CatalogueFileOverview
            page={page}
            public={composedSubjectRead(read)}
            locale={locale}
            link={ContextLink}
            returning={returnSource === read.subject.id}
            readerSpoiler={reader && reader !== defaultReader ? reader.spoilerLevel : undefined}
            {...(currentHref !== undefined ? { currentHref } : {})}
            recoverCurrentPage={recoverCatalogueFileReader}
          />
        ) : null}
        {!overview && bar}
        {view === 'details' && softwareReading && overviewTags}
        {overview && !header && !gameOverview && afterHeader}
        {!compactWatch && arcOverview}
        {overview && gameReturnStatus ? (
          <div className="space-y-2" data-game-return-status="">
            <p role="status">{gameReturnMessage(gameReturnStatus, locale)}</p>
            {gameRestart?.href ? (
              <a
                data-game-return-restart=""
                className={`${linkClass} ${linkColor} inline-flex items-center underline underline-offset-4`}
                href={gameRestart.href}
              >
                {m.game_visit_return({}, { locale: locale as never })}
              </a>
            ) : null}
          </div>
        ) : null}
        {overview && read && !page.account && !semanticProfiles?.gameReader && gameReading ? (
          <PublicationOverlayView
            reading={{ kind: 'game', fields: gameReading.fields }}
            subject={read.subject}
            related={read.related}
            locale={locale}
            link={ContextLink}
          />
        ) : null}
        {overview &&
        read &&
        !page.account &&
        read.subject.type !== 'schema:Person' &&
        read.subject.type !== 'schema:Organization' &&
        agentReading ? (
          <PublicationOverlayView
            reading={{ kind: 'agent', fields: agentReading.fields }}
            subject={read.subject}
            related={read.related}
            locale={locale}
            link={ContextLink}
          />
        ) : null}
        {video && !watch && <VideoOverview {...video} />}
        {video && !watch && video.subject.type === videoType && <VideoDiscussion {...video} />}
        {overview && read && !page.account && read.subject.type === 'schema:MusicAlbum' ? (
          <>
            <AlbumTrackOverview
              source={page}
              reader={page.requestedReader ?? null}
              id={read.subject.id}
              context={page.context?.id ?? read.subject.context}
              locale={locale}
              {...(realm !== undefined ? { realm } : {})}
            />
            <MusicAlbumOverview
              source={page}
              reader={page.requestedReader ?? null}
              locale={locale}
              public={composedSubjectRead(read)}
              release={releasedDefinitions}
              bounds={profileRelationPages(page).bounds}
              link={ContextLink}
            />
          </>
        ) : null}
        {overview && read && !page.account && musicReleaseEntry(read.subject.type, read.summary?.types) ? (
          <MusicReleaseOverview
            recoverCurrentPage={recoverMusicReleaseReader}
            source={page}
            reader={page.requestedReader ?? null}
            id={read.subject.id}
            context={page.context?.id ?? read.subject.context}
            locale={locale}
            {...(realm !== undefined ? { realm } : {})}
          />
        ) : null}
        {overview && read && !page.account && read.subject.type === recordingType ? (
          <RecordingOverview
            locale={locale}
            public={composedSubjectRead(read)}
            bounds={profileRelationPages(page).bounds}
            {...(page.context ? { context: page.context } : {})}
            {...(visitReturn ? { returnTo: visitReturn } : {})}
            {...(currentHref ? { currentHref } : {})}
            link={ContextLink}
          />
        ) : null}
        {overview &&
        read &&
        !page.account &&
        !read.account &&
        !framed &&
        read.subject.context === factsContext &&
        vocabulary?.types[read.subject.type]?.properties.includes(
          read.subject.type === 'schema:MusicRecording' ? 'schema:recordingOf' : 'schema:track',
        ) &&
        ['schema:MusicAlbum', 'schema:MusicRelease', 'schema:MusicRecording'].includes(read.subject.type) ? (
          <CataloguePartEditor
            label={subjectPageTitle(page, locale)}
            id={read.subject.id}
            type={read.subject.type}
            locale={locale}
            context={page.context?.id ?? read.subject.context}
            realm={realm ?? factsRealm}
          />
        ) : null}
        {overview &&
        read &&
        !page.account &&
        !read.account &&
        vocabulary &&
        read.subject.context === factsContext &&
        (read.subject.type === 'schema:MusicComposition' || read.subject.type === 'schema:MusicRecording') ? (
          <MusicRelatedOverview
            source={page}
            reader={page.requestedReader ?? null}
            locale={locale}
            public={composedSubjectRead(read)}
            release={vocabulary}
            link={ContextLink}
          />
        ) : null}
        {overview && read && !page.account && musicLocationEntry(read.subject.type, read.summary?.types) ? (
          <MusicLocationOverview
            currentHref={currentAddress}
            source={page}
            reader={page.requestedReader ?? null}
            subject={composedSubjectRead(read)}
            context={page.context?.id ?? read.subject.context}
            locale={locale}
            {...(realm !== undefined ? { realm } : {})}
          />
        ) : null}

        {!afterViewing && comparison}
        {!afterViewing && !bookWorkOverview && !directory && workConnections}
        <SubjectCommunityRefreshContext.Provider value={refreshCommunityAdvice}>
          <SubjectCommunityContext.Provider
            value={page.community ? { ...page.community, queryKey: communityQueryKey } : undefined}
          >
            <SubjectCommunityVerificationContext.Provider value={verification}>
              {compactWatch && !readingOverview && watchDiscussion}
              {software && read && (
                <SoftwareOverview
                  reading={software}
                  locale={locale}
                  related={read.related}
                  reader={reader}
                  destinations={detailTop ? null : factLinks}
                  afterAbout={softwareOverviewFacts}
                />
              )}
              {!software && detailTop && softwareFacts?.kind === 'application' && softwareOverviewFacts}
              {peopleFamily ? (
                <div
                  data-slot="people-overview"
                  data-people-family={peopleFamily}
                  className="min-w-0 space-y-8 sm:space-y-10"
                >
                  {!detailTop && <PeopleProfileContext descriptions={read!.subject.descriptions} locale={locale} />}
                  {!detailTop && factLinks}
                  <CharacterAssociationBridge source={page}>
                    {!detailTop && claimable && read && (
                      <>
                        <PublicClaims key={read.subject.id} scope={{ subjectId: read.subject.id }} locale={locale} />
                        <a
                          className="ui-control inline-flex items-center text-sm underline"
                          href={`/${locale}/accounts?claimSubject=${encodeURIComponent(read.subject.id)}`}
                        >
                          {m.agentclaim_claim({}, { locale: locale as never })}
                        </a>
                      </>
                    )}
                    {!detailTop && peopleProfiles}
                    <CompositionRender
                      document={peopleParts.exploration}
                      definitions={pageDefinitions}
                      components={pageComponents(framed)}
                      root={PageRoot}
                    />
                    {connections &&
                      (profileLead !== 'person' || !titleOnly || currentAddress.includes('#connections')) && (
                        <ProfileConnections
                          key={
                            titleOnly === undefined
                              ? JSON.stringify([page.subject, currentAddress.includes('#connections')])
                              : undefined
                          }
                          label={m.subject_connections_title({}, { locale: locale as never })}
                          open={currentAddress.includes('#connections')}
                        >
                          {connections}
                        </ProfileConnections>
                      )}
                  </CharacterAssociationBridge>
                  <CompositionRender
                    document={peopleParts.discussion}
                    definitions={pageDefinitions}
                    components={pageComponents(framed)}
                    root={PageRoot}
                  />
                </div>
              ) : readingOverview ? (
                <BookOverviewSections>
                  {editionRating}
                  {bookOverview &&
                    !framed &&
                    read &&
                    (read.subject.type === 'schema:Book' || read.subject.type === 'bf:Instance') && (
                      <ReadingSignalsPanel
                        key={read.subject.id}
                        subjectId={read.subject.id}
                        title={subjectPageTitle(page, locale)}
                        edition={bookEdition}
                        returnTo={
                          currentAddress ||
                          subjectHref({ id: read.subject.id, label: subjectPageTitle(page, locale) }, locale).href
                        }
                        credits={
                          realm
                            ? []
                            : (read.subject.statements['schema:author'] ?? []).flatMap((statement) => {
                                if (
                                  statement.rank === 'deprecated' ||
                                  spoilerLevel(statement) > 0 ||
                                  statement.value.type !== 'value' ||
                                  typeof statement.value.content !== 'string' ||
                                  !statement.qualifiers.every(
                                    ({ property, value }) =>
                                      value.type === 'value' &&
                                      (readingBylineProperty(property.id) || property.id === 'rezics:spoilerLevel'),
                                  )
                                )
                                  return [];
                                const related = read.related[statement.value.content];
                                const name = pageText(related?.labels, locale).text;
                                return name ? [{ id: statement.id, name }] : [];
                              })
                        }
                      />
                    )}
                  {bookParts ? (
                    <>
                      {aboutArticle}
                      {bookRead?.subject.type === 'schema:BookSeries' && (
                        <LiterarySeriesPreview
                          page={page}
                          locale={locale}
                          reader={reader ?? defaultReader}
                          link={link ?? PlainLink}
                          returnTo={visitReturn}
                        />
                      )}
                      {bookParts.authorNode && <BookOverviewAuthor node={bookParts.authorNode} />}
                      {characterPreview}
                      {bookParts.relatedNode && (
                        <BookRelatedWorks node={bookParts.relatedNode} href={viewHref('relations')} />
                      )}
                    </>
                  ) : (
                    !detailTop && !gameOverview && readingLead
                  )}
                  {!bookParts && readingDomain === 'book' && characterPreview}
                  {bookWorkOverview && workConnections}
                  {!detailTop && !bookParts && factLinks}
                  {!episodeOverview && (screenOverview ?? (gameOverview ? null : readingCommunity))}
                  {!bookParts && literaryFocus}
                </BookOverviewSections>
              ) : (
                <OverviewSummaryContext.Provider
                  value={summaryNode ? { id: summaryNode, facts: summaryFacts } : undefined}
                >
                  {!summaryNode && summaryFacts}
                  {view === 'relations' && detailIdentity && !composition.remaining.content.length && (
                    <p role="status">{m.subject_relation_empty_page({}, { locale: locale as never })}</p>
                  )}
                  {directory && !page.streams?.selected ? (
                    <BookRelatedWorks node={directory} directory={page.streams ?? { entries: [] }} href={currentHref} />
                  ) : preparingChoices ? (
                    <p role="status">{m.subject_relation_loading({}, { locale: locale as never })}</p>
                  ) : hasGameContents && gameInitial?.ok ? (
                    <GameContents
                      release={releasedDefinitions}
                      visitHref={currentHref}
                      page={gameInitial}
                      source={page}
                      reader={page.requestedReader ?? null}
                      locale={locale}
                      realm={realm}
                      spoiler={publicationReader.spoilerLevel}
                    >
                      {detailSections()}
                    </GameContents>
                  ) : (
                    detailSections()
                  )}
                  {directory && (
                    <>
                      {!!page.streams?.entries.length && (
                        <NativeDisclosure label={m.book_related_browse({}, { locale: locale as never })}>
                          <SubjectStreamDirectory
                            streams={page.streams}
                            baseHref={currentHref}
                            document={page.document}
                            locale={locale}
                            relations={relations}
                          />
                        </NativeDisclosure>
                      )}
                      {workConnections}
                    </>
                  )}
                </OverviewSummaryContext.Provider>
              )}
            </SubjectCommunityVerificationContext.Provider>
          </SubjectCommunityContext.Provider>
        </SubjectCommunityRefreshContext.Provider>
        {presentation.layout === 'program' && (
          <>
            {comparison}
            {!directory && workConnections}
          </>
        )}
        {!readingOverview && !compactWatch && subjectQuotes}
        {!compactWatch && detailCommunity && viewNavigation && (
          <ReadingCommunity
            {...viewNavigation}
            community={page.community}
            queryKey={communityQueryKey}
            hasReviewSection={typeof reviewNode === 'string'}
          />
        )}
        {knowledge && <div className="grid min-w-0 gap-4">{knowledge}</div>}
        {readingLayout && !compactWatch && workTitles}
        {!readingLayout && (
          <>
            {discoveryLinks(true)}
            {!software && editorialReview}
            {(overview || view === 'details') && (software || !placesType(page.document.content, 'Sources')) && (
              <SubjectSources />
            )}
          </>
        )}
      </SubjectDetailTabs>
    );
  }
  const surface = (
    <DefaultReaderProvider>
      <SubjectArtworkSession locale={locale}>
        <ReadingDomainContext.Provider value={readingDomain}>
          <WorkPublicationProvider
            subject={detailTop ? read?.subject : undefined}
            related={read?.related}
            page={page}
            reader={publicationReader}
            locale={locale}
          >
            <SubjectDetailContext.Provider value={detailTop}>
              <BookOverviewContext.Provider value={readingOverview || detailTop}>
                <PageHost
                  actions={
                    page.account ? (
                      <>
                        {renderedActions}
                        {accountActions}
                      </>
                    ) : null
                  }
                  afterHeader={header ? afterHeader : null}
                >
                  <PageData
                    pageSource={page}
                    propertyLabels={
                      page.catalogue?.state === 'released'
                        ? page.catalogue.definitions?.properties
                        : (assetReading?.definitions.properties ?? zoneVocabulary?.properties)
                    }
                    editionTranslator={editionTranslator}
                    bookLead={bookLead}
                    locale={locale}
                    readingView={view}
                    readerPreferencesPending={readerPreferencesPending}
                    reviewNode={page.continuation?.node ?? (typeof reviewNode === 'string' ? reviewNode : undefined)}
                    reviewsHref={viewHref('reviews')}
                    charactersHref={charactersHref}
                    software={software}
                    detailsHref={bookOverview ? undefined : viewHref('details')}
                    detailLead={detailLead}
                    {...(contentLanguage ? { contentLanguage } : {})}
                    subject={page.subject}
                    subjectType={detailIdentity?.subject.type ?? read?.subject.type}
                    {...(currentHref !== undefined ? { currentHref } : {})}
                    listTarget={
                      page.account
                        ? { account: page.account.handle, ...(view ? { view } : {}) }
                        : page.subject
                          ? {
                              subject: page.subject,
                              ...(view ? { view } : {}),
                              ...(page.context?.population.kind === 'realm'
                                ? { realm: page.context.population.id }
                                : {}),
                            }
                          : undefined
                    }
                    pageTarget={
                      page.account
                        ? { account: page.account.handle, ...(view ? { view } : {}) }
                        : page.subject
                          ? {
                              subject: page.subject,
                              ...(view ? { view } : {}),
                              ...(realm ? { realm } : {}),
                            }
                          : undefined
                    }
                    {...(subjectLabel !== undefined ? { subjectLabel } : {})}
                    {...(read ? { subjectLabel: subjectPageTitle(page, locale) } : {})}
                    {...(page.account ? { account: page.account } : {})}
                    accountProfile={page.accountProfileSource ? pageProfile(page) : undefined}
                    {...(operator ? { operator } : {})}
                    {...(base ? { base } : {})}
                    document={page.document}
                    selectedStream={page.streams?.selected}
                    streamDocument={
                      view === 'relations' && detailIdentity
                        ? renderedDocument
                        : page.streams?.selected
                          ? selectedDocument
                          : undefined
                    }
                    reads={page.reads}
                    context={page.context}
                    {...(realm !== undefined ? { realm } : {})}
                    {...(page.viewer && 'state' in page.viewer ? { viewer: page.viewer } : {})}
                    {...(page.catalogue?.digest ? { releaseDigest: page.catalogue.digest } : {})}
                    cacheReader={page.requestedReader}
                    continuation={page.continuation}
                    messages={messages}
                    link={ContextLink}
                    {...(reader ? { reader } : {})}
                    {...(typeLabel ? { typeLabel } : {})}
                    {...(ratio ? { ratio } : {})}
                    {...(relations ? { relations } : {})}
                    {...(page.catalogue?.directions !== undefined ? { directions: page.catalogue.directions } : {})}
                    {...(!page.account && {
                      designation,
                      headerActions: (
                        <>
                          {renderedActions}
                          {!detailTop && citationExport}
                        </>
                      ),
                    })}
                  >
                    <PageLayout
                      {...(watch
                        ? {
                            more: renderDetailPanels(),
                            recommendations: videoWork && read && (
                              <>
                                {!readerPreferencesPending && (
                                  <VideoRecommendations {...videoWork} related={read.related} link={ContextLink} />
                                )}
                              </>
                            ),
                          }
                        : {})}
                      data-subject-layout={overview && !page.account ? presentation.layout : undefined}
                      data-shell-layout={software || gameOverview || watch ? 'wide' : undefined}
                      data-software-layout={software ? '' : undefined}
                      className={cn(
                        'flex w-full flex-col gap-8',
                        chapter && 'mx-auto max-w-3xl gap-5',
                        watch && 'mx-auto max-w-[71rem] px-3 sm:px-6',
                        (gameOverview || software) && 'mx-auto max-w-[78rem] px-4 sm:px-6 sm:pt-2',
                      )}
                    >
                      {readingContext && (
                        <div className="-mb-5 min-w-0">
                          {subjectContextNavigation}
                          <RealmReadingNote />
                        </div>
                      )}
                      {assetReturn && (
                        <div className="-mb-6 min-w-0">
                          <SubjectVisitLink href={assetReturn}>
                            {m.recording_reader_return({}, { locale: locale as never })}
                          </SubjectVisitLink>
                        </div>
                      )}
                      {profileReturn && (
                        <div className="-mb-6 min-w-0">
                          <SubjectVisitLink href={profileReturn}>
                            {profileCredit
                              ? m.rwcreditorigin_return({}, { locale: locale as never })
                              : m.literary_visit_return({}, { locale: locale as never })}
                          </SubjectVisitLink>
                        </div>
                      )}
                      {collectionVisit ? (
                        <div className="-mb-6 min-w-0">
                          <CollectionVisitLink href={collectionVisit} locale={locale} />
                        </div>
                      ) : null}
                      {gameOverview || episodeOverview || (chapter && inlineThreads) ? (
                        <SubjectCommunityRefreshContext.Provider value={refreshCommunityAdvice}>
                          <SubjectCommunityContext.Provider
                            value={page.community ? { ...page.community, queryKey: communityQueryKey } : undefined}
                          >
                            <SubjectCommunityVerificationContext.Provider value={verification}>
                              {gameOverview || (
                                <>
                                  {overviewHeader}
                                  {episodeOverview ? (
                                    screenOverview
                                  ) : (
                                    <section data-slot="chapter-comments" className="min-w-0 border-t pt-4">
                                      {inlineThreads}
                                    </section>
                                  )}
                                </>
                              )}
                            </SubjectCommunityVerificationContext.Provider>
                          </SubjectCommunityContext.Provider>
                        </SubjectCommunityRefreshContext.Provider>
                      ) : overview &&
                        read?.subject.type === gameReleaseType &&
                        !page.account &&
                        !read.account &&
                        read.subject.context === factsContext &&
                        releasedDefinitions &&
                        page.catalogue?.digest ? (
                        <GameReleaseLinks
                          visitHref={currentAddress}
                          source={page}
                          reader={page.requestedReader ?? null}
                          realm={realm}
                          spoiler={reader && reader !== defaultReader ? reader.spoilerLevel : undefined}
                          subject={read.subject}
                          related={read.related}
                          locale={locale}
                          digest={page.catalogue.digest}
                          definitions={releasedDefinitions}
                        >
                          {overviewHeader}
                        </GameReleaseLinks>
                      ) : (
                        overviewHeader
                      )}
                      {videoWork && (
                        <VideoComments
                          subjectId={videoWork.subject.id}
                          placeId={videoWork.realm ?? PAGE_GLOBAL_CONTEXT}
                          title={subjectPageTitle(page, locale)}
                          locale={locale}
                          incarnation={detailScope}
                          readerId={page.requestedReader ?? null}
                          returnTo={currentHref}
                        />
                      )}
                      {page.account && accountReading}
                      {!watch && !gameOverview && renderDetailPanels()}
                    </PageLayout>
                  </PageData>
                </PageHost>
              </BookOverviewContext.Provider>
            </SubjectDetailContext.Provider>
          </WorkPublicationProvider>
        </ReadingDomainContext.Provider>
        {renderJsonLd && jsonLd !== undefined && (
          <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: jsonLd }} />
        )}
      </SubjectArtworkSession>
    </DefaultReaderProvider>
  );
  const readingReturn =
    bookEdition && bookTop && !selectedNode && literaryReturn
      ? literaryReturn.replace(/#literary-reader$/, editionReadingFragment)
      : (literaryReturn ?? mangaReturn);
  const readingSurface =
    contents && read && actions ? (
      <BookReadActionProvider
        subjectId={read.subject.id}
        locale={locale}
        workReturn={seriesOrigin?.href ?? readingReturn}
        contents={contents + bookContentsChaptersFragment}
        openContents={() => {
          select('chapters');
          const tab = contentsTab.current;
          tab?.focus({ preventScroll: true });
          tab?.scrollIntoView({ block: 'start' });
        }}
      >
        {surface}
      </BookReadActionProvider>
    ) : (
      surface
    );
  const scopedSurface = readingContext ? (
    <RealmReading.Provider value={readingContext}>{readingSurface}</RealmReading.Provider>
  ) : (
    readingSurface
  );
  return (
    <ReviewSummarySelection.Provider value={reviewSummary}>
      <AboutPostProvider value={introduction}>
        {workVisit && !bookEdition && page.context?.population.kind !== 'realm' ? (
          <BookRatingProvider {...workVisit}>{scopedSurface}</BookRatingProvider>
        ) : editionRating && ratingTarget ? (
          <BookPrivacyRatingContext.Provider
            value={{ subjectId: ratingTarget.id, subjectType: 'bf:Instance', locale, editor: editionRating }}
          >
            {scopedSurface}
          </BookPrivacyRatingContext.Provider>
        ) : (
          scopedSurface
        )}
      </AboutPostProvider>
    </ReviewSummarySelection.Provider>
  );
}
