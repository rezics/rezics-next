import { forwardCreditReturn } from './forward-credit-return';
import { CollectionVisitLink } from './collection-visit-link';
import { subjectBody } from './subject-read';
import { subjectPageRealm } from './subject-page-summary';
import { subjectCatalogueTagDefinitions } from './subject-catalogue-metadata/index';
import { BookReviewsContext } from './subject-community-view';
import { AnchoredDisclosure } from '../anchored-disclosure';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { isMangaReaderType } from '../catalogue/manga-reader/model';
import { useNativeReleaseReturn } from '../catalogue/native-release-visit';
import { literaryGrain } from '../catalogue/literary-reader/model';
import { literaryReaderType, relatedWorkDirectory } from '@rezics/composition';
import { CreditRoleDirectory, SubjectStreamDirectory, subjectStreamHref } from './subject-streams';
import { LiteraryProfileEntry } from '../catalogue/literary-profile-entry';
import { gameReaderEntry } from '../catalogue/game-reader/model';
import { GameProfileEntry } from '../catalogue/game-profile-entry';
import { EditorialEntry } from '../catalogue/editorial-entry';
import { AddonProfileEntry } from '../catalogue/addon-profile-entry';
import { SubjectFactsEntry } from '../catalogue/subject-facts-entry';
import { SubjectChangesLink } from '../catalogue/subject-changes-link';
import { CreateSubjectEntry } from '../catalogue/create-subject-entry';
import { AuthoredFieldEntry } from '../catalogue/authored-field-entry';
import { encyclopediaFieldForFragment } from '../catalogue/encyclopedia-sections';
import { SubjectTermsEntry } from '../catalogue/subject-terms-entry';
import { WorkPartsEntry } from '../catalogue/work-parts-entry';
import { PublicationEditorEntry } from '../catalogue/publication-editor-entry';
import { RecipeEditorEntry } from '../catalogue/recipe-editor-entry';
import { CharacterProfileEntry } from '../catalogue/character-profile-entry';
import { CharacterRelationshipsEntry } from '../catalogue/character-relationships/entry';
import { ScreenProfileEntry } from '../catalogue/screen-profile-entry';
import { isScreenType } from '../catalogue/contract/media-types';
import { StoryArcProfileEntry } from '../catalogue/story-arc-profile-entry';
import { MangaProfileEntry } from '../catalogue/manga-profile-entry';
import { PeopleProfileEntry } from '../catalogue/people-profile-entry';
import { ProducerHistoryEntry } from '../catalogue/producer-history/entry';
import {
  CatalogueFileSlot,
  OrganizationHistorySlot,
  ReleaseFidelitySlot,
  SubjectConceptTags,
  SubjectExploreSlot,
} from './subject-slots';
import { KnowledgeDiscoverySlot } from '../../knowledge/subject-discovery';
import { AlbumProfileEntry } from '../catalogue/album-profile-entry';
import { ReleaseFidelityEntry } from '../catalogue/release-fidelity/entry';
import { candidateContext } from '../../subject/candidates';
import { conceptPublicReturnHref, mangaObservedOrigin } from './subject-page-composition';
import type { AuthoredPublicOrigin } from './semantic-render-port';
import { VIEWS, type View } from '@rezics/composition';
import { SubjectListFrame, SubjectListHeading } from './subject-list-heading';
import { useContext, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { ArrowLeft, ChevronDown, Ellipsis, MessagesSquare } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Cover, type CoverLabels, type CoverRatio } from '@rezics/ui/cover';
import { MetaLine } from '@rezics/ui/meta-line';
import { m } from '../../paraglide/messages.js';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { defaultReader, type Reader } from '../../subject/reader';
import { keepSearch, subjectHref } from '../../subject/subject-href';
import { linkClass, linkColor, isRecord, PlainLink, type PageLink } from './shared';
import { SubjectPage } from './subject';
import { DetailContext } from './subject-encyclopedia';
import type { ViewNavigation } from './view-tabs';
import { typeExtends } from '@rezics/definitions/contract';
import { isSeriesReturn } from '../catalogue/literary-reader/navigation';
import { GalleryReturn, useGalleryOverviewHref } from '../catalogue/subject-gallery/reading';
import { catalogueDetailView, SubjectCatalogueDetail } from './catalogue-detail-view';
import { withZoneListReturn } from '../../zones/visit';
import { SubjectViewDirectory, viewNavigationHref, type ViewTabLabels } from './view-tabs';
import { profileRelationWindows } from './profile-relation-windows';
import type { ViewTab } from './views';
import { CreditOrder, CreditOrderSelect } from './credit-directory';
import type { PageOrder } from '../page-order';
import { contextHref } from './context-navigation';
import { subjectDestination } from './graph-browser/public-address';
import { withSubjectVisitReturn, workTagOriginatingReturn, zoneVisitReturn } from './subject-visit-navigation';
import { PageStreamHeadingContext, ViewHeadingActions } from './view-heading';
import { useLocation } from '@tanstack/react-router';
import type { SubjectFrameData } from './subject-identity-frame';
export { loadViewPages, subjectFrame } from './subject-frame-model';
export type { SubjectFrameData } from './subject-identity-frame';
export type { ViewPagesLoad } from './subject-frame-model';
export { ViewHeading, ViewHeadingActions } from './view-heading';

function withCurrent(tabs: readonly ViewTab[], view: View): readonly ViewTab[] {
  if (tabs.some((tab) => tab.view === view)) return tabs;
  const order = (tab: ViewTab) => VIEWS.indexOf(tab.view);
  return [...tabs, { view }].sort((a, b) => order(a) - order(b));
}

/** Named views lead with a linked identity. */
export function SubjectFrame({
  frame,
  locale,
  link: Link = PlainLink,
  reader = defaultReader,
  coverLabels,
  unlabelled,
  typeLabel,
  ratio,
  tabs,
  tabLabels,
  view,
  activeTab,
  base: tabBase,
  zoneListReturn,
  geographyZone,
  realm,
  returnTo,
  navigationOwnsReturn,
  context,
  navigation,
  library,
}: {
  frame: SubjectFrameData;
  locale: string;
  link?: PageLink;
  reader?: Reader;
  coverLabels?: Partial<CoverLabels>;
  unlabelled: string;
  typeLabel?: string;
  ratio?: CoverRatio;
  tabs: readonly ViewTab[];
  tabLabels: ViewTabLabels;
  view: View;
  activeTab?: 'questions';
  /** Optional companion-view navigation, retaining the shared compact subject header. */
  navigation?: ReactNode;
  /** The existing Library leaf, supplied only by a successful ordinary subject reader. */
  library?: ReactNode;
  /** The page-view address when this subject is embedded in a routed Zone. */
  base?: string;
  /** The issuing list admitted by the Zone shell for this Subject. */
  zoneListReturn?: string | undefined;
  /** Zone identity from the admitted Zone page, when this Subject is read inside one. */
  geographyZone?: string | undefined;
  realm?: string | undefined;
  returnTo?: string | undefined;
  /** A companion page can already name the issuing shelf while the title still carries that return. */
  navigationOwnsReturn?: boolean;
  /** A companion review route may select a Context independently of its public overview read. */
  context?: string | undefined;
}) {
  const list = useContext(SubjectListHeading);
  const returnToRelease = useNativeReleaseReturn();
  const location = useLocation();
  const title = frame.title.text || unlabelled;
  const base = subjectHref({ id: frame.id, label: title }, locale).href;
  const viewBase = tabBase ?? base;
  const observedContext = context ?? frame.context;
  // A direct named view has no inbound return. Validate its own public window at the quotation entry.
  const quotationReturn =
    returnTo ??
    (view !== 'overview' && subjectDestination.exec(location.publicHref?.split(/[?#]/u, 1)[0] ?? '')?.[2] === view
      ? location.publicHref
      : undefined);
  const conceptReturnHref = observedContext
    ? conceptPublicReturnHref(base, frame.id, locale, observedContext, realm)
    : undefined;
  const releaseOrigin = `${location.pathname}${observedContext ? `?${new URLSearchParams({ context: observedContext })}` : ''}`;
  const factsOrigin = observedContext
    ? {
        subject: frame.id,
        context: observedContext,
        ...(realm ? { realm } : {}),
        returnHref: contextHref(base, realm),
      }
    : undefined;
  const termsReturn = new URL(contextHref(base, realm), 'https://rezics.invalid');
  if (observedContext) termsReturn.searchParams.set('context', observedContext);
  termsReturn.hash = 'connections';
  const termsOrigin = observedContext
    ? {
        subject: frame.id,
        context: observedContext,
        ...(realm ? { realm } : {}),
        locale,
        returnHref: `${termsReturn.pathname}${termsReturn.search}${termsReturn.hash}`,
      }
    : undefined;
  const detailFragment = view === 'details' ? keepSearch('', '', location.hash) : '';
  const authoredReturn = contextHref(view === 'details' ? `${base}/details` : base, realm);
  const authoredOrigin: AuthoredPublicOrigin | undefined = observedContext
    ? {
        subject: frame.id,
        context: observedContext,
        ...(realm ? { realm } : {}),
        locale,
        returnHref: encyclopediaFieldForFragment(detailFragment) ? authoredReturn + detailFragment : authoredReturn,
      }
    : undefined;
  const authoredEntry = <AuthoredFieldEntry id={frame.id} title={title} locale={locale} origin={authoredOrigin} />;
  const book = literaryReaderType(frame.type, frame.summary?.types) || isMangaReaderType(frame.type);
  const editionReviews = view === 'reviews' && frame.type === 'bf:Instance';
  const facts = [typeLabel, editionReviews ? undefined : frame.date].filter((fact): fact is string => !!fact);
  const libraryActions = library ? (
    <div
      data-slot="subject-library"
      className="min-w-0 [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal [&_a]:wrap-anywhere"
    >
      {book && <p className="mb-2 text-sm font-medium">{m.library_subject_heading({}, { locale: locale as never })}</p>}
      {library}
    </div>
  ) : null;

  const overviewHref = useGalleryOverviewHref(
    withZoneListReturn(
      contextHref(withSubjectVisitReturn(viewBase, returnTo ?? '', locale), realm),
      locale,
      zoneListReturn,
    ),
  );
  const destinations = {
    base: viewBase,
    locale,
    realm,
    returnTo,
    zoneListReturn,
    labels: tabLabels,
    tabs: withCurrent(tabs, view),
  };
  const questions = activeTab === 'questions';
  const collectionVisit = returnTo?.startsWith(`/${locale}/collections/`) ? returnTo : undefined;
  const toolsLabel = (list ? m.literary_edition_work_options : m.rw_subject_nav_tools)({}, { locale: locale as never });
  return (
    <div
      data-slot="subject-frame"
      data-view-page={activeTab ?? view}
      className={cn('@container relative min-w-0 border-b border-border', list ? 'pb-1.5' : 'pb-3')}
    >
      {collectionVisit ? <CollectionVisitLink href={collectionVisit} locale={locale} /> : null}
      <div className={list ? 'flex min-w-0 items-end gap-x-1' : 'contents'}>
        <header
          data-slot="subject-header"
          className={cn('flex min-h-11 min-w-0 items-center gap-[10px]', list ? 'flex-1' : 'pe-[52px]')}
        >
          {!list && (
            <Cover
              subject={coverSubject(frame.id, title, frame.summary ?? undefined, frame.type)}
              cover={coverOf(frame.summary ?? undefined)}
              size="xs"
              src={coverSrc}
              suitability={reader.suitability}
              decorative
              {...(coverLabels ? { labels: coverLabels } : {})}
              ratio={ratio ?? '5:7'}
            />
          )}
          <div className="min-w-0 flex-1">
            <div id="subject-heading" tabIndex={-1}>
              <Link
                href={overviewHref}
                className={cn(
                  linkClass,
                  frame.title.text ? linkColor : 'text-muted-foreground',
                  'flex min-h-11 w-fit max-w-full items-center gap-[8px] font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  list
                    ? 'min-h-6 text-[13px] font-medium text-muted-foreground sm:text-sm'
                    : book && 'font-work-title text-lg',
                )}
                {...(frame.title.lang ? { lang: frame.title.lang } : {})}
              >
                <ArrowLeft aria-hidden="true" className="size-[16px] shrink-0 rtl:rotate-180" />
                <span className={cn('min-w-0 whitespace-normal wrap-anywhere', !editionReviews && 'line-clamp-2')}>
                  {title}
                </span>
              </Link>
              {list && (
                <div data-slot="view-heading" className="flex min-w-0 flex-wrap items-baseline gap-x-3">
                  <h1 className="text-lg font-semibold tracking-tight wrap-anywhere sm:text-xl">{list.label}</h1>
                  <span
                    ref={list.setCount}
                    className="text-sm text-muted-foreground tabular-nums empty:hidden max-sm:sr-only"
                  />
                </div>
              )}
              {editionReviews && frame.date && <p className="ms-6 text-sm text-muted-foreground">{frame.date}</p>}
            </div>
            {questions && (
              <a
                data-slot="subject-discussion-return"
                href={viewNavigationHref(destinations, 'discussion')}
                className="inline-flex ui-touch-target min-h-9 max-w-full items-center gap-2 text-sm font-medium wrap-anywhere text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <MessagesSquare aria-hidden="true" className="size-4 shrink-0" />
                {tabLabels.names.discussion}
              </a>
            )}
          </div>
          {list && (
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 self-end empty:hidden">
              {list.actions}
              <div ref={list.setControls} className="empty:hidden" />
            </div>
          )}
        </header>
        <AnchoredDisclosure
          key={JSON.stringify([viewBase, activeTab ?? view, realm, observedContext])}
          data-slot="subject-tools"
          className={cn('group/tools z-30', list ? 'max-w-[42%] shrink-0' : 'absolute end-0 top-0')}
          summaryClassName={cn(
            'flex list-none items-center justify-center no-underline marker:content-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring group-open/tools:bg-muted',
            list
              ? 'ui-touch-target gap-1 rounded-md px-1.5 text-[13px] text-muted-foreground sm:text-sm'
              : 'size-[44px] rounded-full text-foreground',
          )}
          title={toolsLabel}
          label={
            list ? (
              <>
                <span className="min-w-0 wrap-anywhere">{toolsLabel}</span>
                <ChevronDown aria-hidden className="size-3.5 shrink-0 group-open/tools:rotate-180" />
              </>
            ) : (
              <>
                <Ellipsis aria-hidden="true" className="size-[20px]" />
                <span className="sr-only">{toolsLabel}</span>
              </>
            )
          }
          panelClassName="@container end-0 top-full w-[min(100cqi,34rem)] space-y-4"
        >
          <div className="min-w-0 space-y-1 text-sm wrap-anywhere text-muted-foreground">
            <bdi className="block font-semibold text-foreground" lang={frame.title.lang ?? undefined}>
              {title}
            </bdi>
            {frame.original && (
              <span lang={frame.original.lang} className="block">
                {frame.original.text}
              </span>
            )}
            {facts.length > 0 && <MetaLine items={facts} />}
          </div>
          {list && <div ref={list.setTools} className="space-y-2 empty:hidden" />}
          {!navigation && !(book && (view === 'contents' || view === 'reviews' || view === 'relations')) && (
            <SubjectViewDirectory {...destinations} active={activeTab ?? view} />
          )}
          {libraryActions}
          {!realm && (
            <div data-slot="actions">
              <EditorialEntry id={frame.id} label={title} locale={locale} context={observedContext} realm={realm}>
                {frame.type === 'wd:Q209163' ? (
                  <AddonProfileEntry id={frame.id} label={title} locale={locale} />
                ) : (
                  <AddonProfileEntry
                    locale={locale}
                    {...(frame.type === 'schema:VideoGame' ? { work: frame.id } : {})}
                  />
                )}
                {view === 'editions' && <PublicationEditorEntry work={frame.id} locale={locale} />}
                {(frame.type === 'schema:Person' || frame.type === 'schema:Organization') && (
                  <PeopleProfileEntry id={frame.id} label={title} locale={locale} />
                )}
                {frame.type === 'schema:Organization' && observedContext && (
                  <ProducerHistoryEntry
                    id={frame.id}
                    label={title}
                    locale={locale}
                    context={observedContext}
                    realm={realm}
                    currentHref={location.publicHref}
                  />
                )}
                {view === 'credits' && <PeopleProfileEntry work={frame.id} locale={locale} />}
                <GameProfileEntry id={frame.id} type={frame.type} label={title} locale={locale} />
                {(frame.type === 'schema:Book' || frame.type === 'schema:BookSeries') && (
                  <LiteraryProfileEntry id={frame.id} label={title} type={frame.type} locale={locale} />
                )}
                <CreateSubjectEntry locale={locale} />
                {frame.type === 'wd:Q2620972' && (
                  <StoryArcProfileEntry id={frame.id} label={title} locale={locale} realm={realm} />
                )}
                {frame.type === 'wd:Q95074' && (
                  <>
                    <CharacterProfileEntry
                      id={frame.id}
                      label={title}
                      context={observedContext}
                      via={returnTo}
                      locale={locale}
                    />
                    <CharacterRelationshipsEntry id={frame.id} label={title} locale={locale} />
                  </>
                )}
                {(view === 'characters' || view === 'credits') && frame.type !== 'wd:Q95074' && (
                  <CharacterProfileEntry work={frame.id} locale={locale} />
                )}
                {authoredEntry}
                <SubjectFactsEntry id={frame.id} label={title} locale={locale} origin={factsOrigin} />
                {frame.type === 'schema:Recipe' && (
                  <RecipeEditorEntry
                    id={frame.id}
                    label={title}
                    locale={locale}
                    context={observedContext}
                    previous={returnTo}
                  />
                )}
                {isScreenType(frame.type) && <ScreenProfileEntry id={frame.id} label={title} locale={locale} />}
                {(frame.type === 'schema:ComicSeries' || frame.type === 'schema:PublicationVolume') && (
                  <MangaProfileEntry
                    id={frame.id}
                    label={title}
                    locale={locale}
                    origin={
                      (context ?? frame.context)
                        ? mangaObservedOrigin({
                            subject: frame.id,
                            type: frame.type as 'schema:ComicSeries' | 'schema:PublicationVolume',
                            context: (context ?? frame.context)!,
                            ...(realm ? { realm } : {}),
                            returnHref: `${contextHref(base, realm)}#manga-reader`,
                          })
                        : undefined
                    }
                  />
                )}
                {!realm && observedContext === candidateContext && frame.type === 'schema:MusicAlbum' && (
                  <AlbumProfileEntry id={frame.id} label={title} locale={locale} />
                )}
                <SubjectTermsEntry id={frame.id} label={title} locale={locale} origin={termsOrigin} />
                <ReleaseFidelityEntry
                  id={frame.id}
                  type={frame.type}
                  label={title}
                  locale={locale}
                  context={observedContext}
                  returnHref={releaseOrigin}
                />
                {view === 'contents' && (
                  <WorkPartsEntry id={frame.id} label={title} locale={locale} context={observedContext} realm={realm} />
                )}
                <SubjectChangesLink id={frame.id} title={title} locale={locale} />
              </EditorialEntry>
            </div>
          )}
          {realm && view === 'details' && authoredOrigin && (
            <div data-slot="actions">
              <EditorialEntry
                id={frame.id}
                label={title}
                locale={locale}
                context={observedContext}
                realm={realm}
                includeDefaultEntries={false}
              >
                {authoredEntry}
              </EditorialEntry>
            </div>
          )}
          {realm && view === 'contents' && (
            <WorkPartsEntry id={frame.id} label={title} locale={locale} context={observedContext} realm={realm} />
          )}
          <div className="grid min-w-0 gap-4 empty:hidden">
            <OrganizationHistorySlot subjectId={frame.id} subjectType={frame.type} label={title} locale={locale} />
            <KnowledgeDiscoverySlot subjectId={frame.id} locale={locale} visitHref={location.publicHref} />
            <SubjectExploreSlot
              subjectId={frame.id}
              subjectTypes={frame.summary?.types}
              quotationSource={frame.quotationSource && observedContext === frame.context}
              subjectType={frame.type}
              label={title}
              locale={locale}
              geographyZone={geographyZone}
              context={observedContext}
              realm={realm}
              returnTo={quotationReturn}
              publicReturnHref={conceptReturnHref}
              musicReturnTo={location.publicHref}
            />
            <ReleaseFidelitySlot
              subjectId={frame.id}
              subjectType={frame.type}
              label={title}
              locale={locale}
              context={observedContext}
              returnHref={releaseOrigin}
            />
            <CatalogueFileSlot subjectId={frame.id} subjectType={frame.type} label={title} locale={locale} />
          </div>
        </AnchoredDisclosure>
      </div>
      {navigation}
      {returnTo && !collectionVisit && !navigationOwnsReturn ? (
        <a
          href={returnTo}
          onClick={returnToRelease}
          className={`${linkClass} ${linkColor} inline-flex items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}
        >
          {isSeriesReturn(returnTo)
            ? m.literary_series_return({}, { locale: locale as never })
            : frame.type === 'schema:Person' && returnTo.endsWith('#literary-reader')
              ? m.literary_visit_return({}, { locale: locale as never })
              : zoneVisitReturn(returnTo, locale)
                ? m.zone_return({}, { locale: locale as never })
                : m.recording_reader_return({}, { locale: locale as never })}
        </a>
      ) : null}
    </div>
  );
}

/** A view served by the view route: the frame, the view's heading, then the view's own document. */
type SubjectViewPageProps = Omit<ComponentProps<typeof SubjectPage>, 'heading' | 'tabs' | 'tabLabels' | 'actions'> & {
  frame: ReactNode;
  label: string;
  actions?: ReactNode;
  nextHref?: string;
  bookReviews?: boolean;
  detailNavigation?: ViewNavigation | undefined;
};

export function SubjectViewPage({
  frame,
  label,
  actions,
  nextHref,
  bookReviews = false,
  detailNavigation,
  ...page
}: SubjectViewPageProps) {
  // A focused section of Details reuses the same read, disclosure scope and Concept return address.
  const tagged =
    page.view === 'details' && workTagOriginatingReturn(page.currentHref, page.locale)
      ? subjectBody(page.page)
      : undefined;
  const vocabulary = tagged && subjectCatalogueTagDefinitions(tagged.subject, page.page.catalogue);
  if (
    tagged &&
    !tagged.account &&
    !page.page.account &&
    (literaryReaderType(tagged.subject.type, tagged.summary?.types) ||
      literaryGrain(tagged.subject.type, vocabulary) ||
      (vocabulary && typeExtends(vocabulary, tagged.subject.type, 'schema:CreativeWork')))
  ) {
    return (
      <div className="flex min-w-0 flex-col gap-6">
        {frame}
        <SubjectConceptTags
          standalone
          subject={tagged.subject}
          related={tagged.related}
          definitions={subjectCatalogueTagDefinitions(tagged.subject, page.page.catalogue)}
          locale={page.locale}
          spoilerThreshold={(page.reader ?? defaultReader).spoilerLevel}
          realm={subjectPageRealm(page.page)}
          currentHref={page.readerPreferencesPending ? undefined : page.currentHref}
        />
      </div>
    );
  }
  const catalogueDetail = catalogueDetailView(page.page, page.view);
  // Full-page stream leaves already own their title and continuation. Multi-group documents still need a page title.
  const streams: { type: string; props: Record<string, unknown> }[] = [];
  function visit(nodes: readonly unknown[]) {
    for (const node of nodes) {
      if (!isRecord(node) || !isRecord(node.props)) continue;
      if (
        node.props.paged === true &&
        [
          'SubjectList',
          'RelationGroups',
          'OutgoingRelations',
          'Appearances',
          'Credits',
          'ReviewList',
          'ThreadList',
        ].includes(String(node.type))
      )
        streams.push({ type: String(node.type), props: node.props });
      for (const child of Object.values(node.props)) if (Array.isArray(child)) visit(child);
    }
  }
  visit(page.page.document.content);
  const type = page.detailIdentity?.subject.type;
  const bookContents =
    page.view === 'contents' &&
    type !== undefined &&
    (literaryReaderType(type, page.detailIdentity?.summary?.types) || isMangaReaderType(type));
  const credits = page.view === 'credits';
  const windows = credits || bookContents ? profileRelationWindows(page.page, { includeAliases: true }) : [];
  const emptyRoles = new Set(
    windows
      .filter(
        (window) =>
          window.valid &&
          window.complete &&
          !window.rows.length &&
          !window.count?.value &&
          !window.cursor &&
          window.caughtUp !== false,
      )
      .map((window) => window.node),
  );
  const directory =
    (credits || bookContents) && page.page.streams
      ? {
          ...page.page.streams,
          entries: page.page.streams.entries.filter(
            (entry) => !emptyRoles.has(entry.node) || (bookContents && entry.node === page.page.streams?.selected),
          ),
        }
      : page.page.streams;
  const visibleStreams = page.page.streams?.selected
    ? streams.filter(({ props }) => props.id === page.page.streams?.selected)
    : streams;
  const gameContents =
    page.view === 'contents' && type !== undefined && gameReaderEntry(type, page.detailIdentity?.summary?.types);
  const catalogue = page.page.catalogue;
  // Without a released vocabulary the ordinary list still owns its rows and heading.
  const generalEditions =
    page.view === 'editions' &&
    !page.selectedNode &&
    (catalogue?.state !== 'released' || catalogue.type !== type || !catalogue.definitions) &&
    visibleStreams.length === 1 &&
    profileRelationWindows(page.page, { includeAliases: true }).some(
      (window) => window.node === visibleStreams[0]!.props.id && window.valid && window.rows.length > 0,
    );
  const literaryEditions =
    !generalEditions &&
    page.view === 'editions' &&
    type !== undefined &&
    (literaryReaderType(type, page.detailIdentity?.summary?.types) ||
      (catalogue?.state === 'released' && catalogue.type === type && literaryGrain(type, catalogue.definitions)));
  // The literary reader replaces the configured Editions stream and keeps a section focus target.
  const showOrder = windows.some((window) => window.rows.length > 1 || !!window.next);
  const emptyCredits =
    credits &&
    (streams.length > 0
      ? visibleStreams.every(({ props }) => emptyRoles.has(String(props.id)))
      : !page.page.document.content.length);
  const ownHeading =
    !credits && visibleStreams.length === 1 && !bookContents && !gameContents && !literaryEditions && !catalogueDetail;
  const ownContinuation = streams.length > 0 && catalogueDetail !== 'requirements';
  const bookRelations = relatedWorkDirectory(page.page.document);
  const streamDirectory = (
    <SubjectStreamDirectory
      streams={directory}
      document={page.page.document}
      locale={page.locale}
      relations={page.relations}
    />
  );
  const personRoles =
    page.view === 'works' &&
    catalogue?.state === 'released' &&
    catalogue.type === 'schema:Person' &&
    directory &&
    directory.entries.length > 1;
  const content = (
    <div
      className={cn(
        'flex w-full min-w-0 flex-col',
        literaryEditions
          ? 'mx-auto max-w-[49rem] gap-2 lg:has-[[data-filter-rail]]:max-w-[65rem]'
          : page.view === 'reviews' || bookContents
            ? 'gap-4'
            : 'gap-8',
      )}
    >
      {frame}
      {!catalogueDetail &&
        !bookContents &&
        !credits &&
        (bookRelations ? (
          directory?.selected &&
          page.currentHref && (
            <a
              href={subjectStreamHref(page.currentHref, bookRelations)}
              className="ui-touch-target font-medium underline"
            >
              {m.book_related_all({}, { locale: page.locale as never })}
            </a>
          )
        ) : personRoles ? (
          <NativeDisclosure
            key={directory.selected}
            label={m.subject_credit_role({}, { locale: page.locale as never })}
          >
            {streamDirectory}
          </NativeDisclosure>
        ) : (
          streamDirectory
        ))}
      {!credits &&
        !literaryEditions &&
        (ownHeading ? (
          actions ? (
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal [&_a]:wrap-anywhere">
              {actions}
            </div>
          ) : null
        ) : (
          <ViewHeadingActions label={label} actions={actions} />
        ))}
      {bookContents && streamDirectory}
      {catalogueDetail ? (
        <SubjectCatalogueDetail
          page={page.page}
          view={catalogueDetail}
          locale={page.locale}
          reader={page.reader}
          currentHref={page.currentHref}
          cursor={page.selectedCursor}
          realm={page.page.context?.population.kind === 'realm' ? page.page.context.population.id : undefined}
        />
      ) : (
        <PageStreamHeadingContext value={ownHeading ? String(visibleStreams[0]!.props.id) : undefined}>
          {credits ? (
            <CreditsPage
              key={JSON.stringify([page.page.subject, page.page.context?.id, page.locale, directory?.selected])}
              label={label}
              locale={page.locale}
              actions={actions}
              showOrder={showOrder}
              context={page.page.context?.id ?? PAGE_GLOBAL_CONTEXT}
              href={page.currentHref}
            >
              <CreditRoleDirectory
                streams={directory}
                document={page.page.document}
                locale={page.locale}
                relations={page.relations}
                definitions={catalogue?.state === 'released' ? catalogue.definitions : undefined}
              />
              {emptyCredits && (
                <p role="status">{m.subject_relation_empty_page({}, { locale: page.locale as never })}</p>
              )}
              <SubjectPage {...page} framed />
            </CreditsPage>
          ) : (
            <BookReviewsContext value={bookReviews}>
              <DetailContext value={{ navigation: detailNavigation, catalogue: page.page.catalogue }}>
                <SubjectPage {...page} framed />
              </DetailContext>
            </BookReviewsContext>
          )}
        </PageStreamHeadingContext>
      )}
      {nextHref && !ownContinuation ? (
        <a
          data-slot="next-page"
          href={nextHref}
          rel="next"
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'ui-control focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring',
          )}
        >
          {m.subject_view_continue({ label }, { locale: page.locale as never })}
        </a>
      ) : null}
    </div>
  );
  if (literaryEditions)
    return (
      <SubjectListFrame label={label} actions={actions}>
        {content}
      </SubjectListFrame>
    );
  return catalogueDetail === 'gallery' ? (
    <GalleryReturn key={page.currentHref} currentHref={page.currentHref}>
      {content}
    </GalleryReturn>
  ) : (
    content
  );
}

function CreditsPage({
  context,
  href,
  label,
  actions,
  showOrder,
  locale,
  children,
}: {
  context: string;
  href: string | undefined;
  label: string;
  locale: string;
  actions?: ReactNode;
  showOrder: boolean;
  children: ReactNode;
}) {
  const [order, change] = useState<PageOrder>('original');
  const boundary = useRef<HTMLDivElement>(null);
  const [changed, setChanged] = useState(false);
  useLayoutEffect(() => {
    let frame = 0;
    const restore = () => {
      window.cancelAnimationFrame(frame);
      const position = forwardCreditReturn(window.location.hash);
      const node = new URLSearchParams(window.location.search).get('node');
      if (!position || !node || !/^[A-Za-z0-9_-]{1,64}$/.test(node)) {
        setChanged(false);
        return;
      }
      change(position.order);
      const stream = boundary.current?.querySelector<HTMLElement>(`[data-credit-stream][data-node="${node}"]`);
      const link = position.context === context && stream?.querySelector<HTMLAnchorElement>(
        `[data-statement="${position.statement}"][data-credit-target="${position.target}"] a[href]`,
      );
      setChanged(!link);
      // Reordering can move the anchor. Focus it once the requested ordering has committed.
      frame = window.requestAnimationFrame(() => {
        const destination = link || boundary.current?.querySelector<HTMLElement>('[data-credit-change]') || stream;
        if (!destination?.isConnected) return;
        destination.focus({ preventScroll: true });
        destination.scrollIntoView?.({ block: 'center' });
      });
    };
    restore();
    window.addEventListener('hashchange', restore);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('hashchange', restore);
    };
  }, [context, href]);
  return (
    <CreditOrder value={order}>
      <div ref={boundary} className="min-w-0 space-y-4">
        <ViewHeadingActions
          label={label}
          order={showOrder && <CreditOrderSelect locale={locale} order={order} change={change} />}
          actions={actions}
        />
        {changed && (
          <p role="status" data-credit-change="" tabIndex={-1}>
            {m.relation_credit_changed({}, { locale: locale as never })}
          </p>
        )}
        {children}
      </div>
    </CreditOrder>
  );
}
