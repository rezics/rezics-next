import { BookReviewsContext } from './subject-community-view';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { isMangaReaderType } from '../catalogue/manga-reader/model';
import { literaryReaderType } from '../catalogue/literary-reader/model';
import { SubjectStreamDirectory } from './subject-streams';
import { LiteraryProfileEntry } from '../catalogue/literary-profile-entry';
import { GameProfileEntry } from '../catalogue/game-profile-entry';
import { EditorialEntry } from '../catalogue/editorial-entry';
import { AddonProfileEntry } from '../catalogue/addon-profile-entry';
import { SubjectFactsEntry } from '../catalogue/subject-facts-entry';
import { SubjectChangesLink } from '../catalogue/subject-changes-link';
import { CreateSubjectEntry } from '../catalogue/create-subject-entry';
import { AuthoredFieldEntry } from '../catalogue/authored-field-entry';
import { SubjectTermsEntry } from '../catalogue/subject-terms-entry';
import { WorkPartsEntry } from '../catalogue/work-parts-entry';
import { PublicationEditorEntry } from '../catalogue/publication-editor-entry';
import { RecipeEditorEntry } from '../catalogue/recipe-editor-entry';
import { CharacterProfileEntry } from '../catalogue/character-profile-entry';
import { CharacterRelationshipsEntry } from '../catalogue/character-relationships/entry';
import { ScreenProfileEntry } from '../catalogue/screen-profile-entry';
import { isScreenType } from '../catalogue/screen-profile';
import { StoryArcProfileEntry } from '../catalogue/story-arc-profile-entry';
import { MangaProfileEntry } from '../catalogue/manga-profile-entry';
import { PeopleProfileEntry } from '../catalogue/people-profile-entry';
import { ProducerHistoryEntry } from '../catalogue/producer-history/entry';
import {
  CatalogueFileSlot,
  OrganizationHistorySlot,
  ReleaseFidelitySlot,
  SubjectExploreSlot,
  SubjectKnowledgeSlot,
} from './subject-slots';
import { AlbumProfileEntry } from '../catalogue/album-profile-entry';
import { ReleaseFidelityEntry } from '../catalogue/release-fidelity/entry';
import { CatalogueFileProfileEntry } from '../catalogue/catalogue-file-profile/entry';
import { candidateContext } from '../../subject/candidates';
import { conceptPublicReturnHref, mangaObservedOrigin } from './subject-page-composition';
import type { AuthoredPublicOrigin } from './semantic-render-port';
import { VIEWS, type View } from '@rezics/composition';
import type { ComponentProps, ReactNode } from 'react';
import { ChevronDown, Compass } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Cover, type CoverLabels, type CoverRatio } from '@rezics/ui/cover';
import { MetaLine } from '@rezics/ui/meta-line';
import { m } from '../../paraglide/messages.js';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { defaultReader, type Reader } from '../../subject/reader';
import { subjectHref } from '../../subject/subject-href';
import { linkClass, linkColor, isRecord, PlainLink, type PageLink } from './shared';
import { SubjectPage } from './subject';
import { literaryGrain } from '../catalogue/literary-reader/model';
import { catalogueDetailView, SubjectCatalogueDetail } from './catalogue-detail-view';
import { ViewTabs, type ViewTabLabels } from './view-tabs';
import type { ViewTab } from './views';
import { contextHref } from './context-navigation';
import { withSubjectVisitReturn, zoneVisitReturn } from './subject-visit-navigation';
import { PageStreamHeadingContext, ViewHeadingActions } from './view-heading';
import { useLocation } from '@tanstack/react-router';
import type { SubjectFrameData } from './subject-frame-model';
export { loadViewPages, subjectFrame } from './subject-frame-model';
export type { SubjectFrameData, ViewPagesLoad } from './subject-frame-model';
export { ViewHeading, ViewHeadingActions } from './view-heading';

function withCurrent(tabs: readonly ViewTab[], view: View): readonly ViewTab[] {
  if (tabs.some((tab) => tab.view === view)) return tabs;
  const order = (tab: ViewTab) => VIEWS.indexOf(tab.view);
  return [...tabs, { view }].sort((a, b) => order(a) - order(b));
}

/**
 * The compact header every subject view starts with, and the view tabs under it: which subject the reader is on, and
 * the way to every other view. Ordinary reader hosts may supply the shared Library leaf; companion editors omit it.
 */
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
  geographyZone,
  realm,
  returnTo,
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
  /** Zone identity from the admitted Zone page, when this Subject is read inside one. */
  geographyZone?: string | undefined;
  realm?: string | undefined;
  returnTo?: string | undefined;
  /** A companion review route may select a Context independently of its public overview read. */
  context?: string | undefined;
}) {
  const location = useLocation();
  const title = frame.title.text || unlabelled;
  const base = subjectHref({ id: frame.id, label: title }, locale).href;
  const viewBase = tabBase ?? base;
  const observedContext = context ?? frame.context;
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
  const authoredOrigin: AuthoredPublicOrigin | undefined = observedContext
    ? {
        subject: frame.id,
        context: observedContext,
        ...(realm ? { realm } : {}),
        locale,
        returnHref: contextHref(base, realm),
      }
    : undefined;
  const book = literaryReaderType(frame.type, frame.summary?.types) || isMangaReaderType(frame.type);
  const facts = [typeLabel, frame.date].filter((fact): fact is string => !!fact);
  const libraryActions = library ? (
    <div
      data-slot="subject-library"
      className="min-w-0 [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal [&_a]:wrap-anywhere [&_button]:h-auto [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:wrap-anywhere"
    >
      {library}
    </div>
  ) : null;

  return (
    <div data-slot="subject-frame" className={cn('flex min-w-0 flex-col gap-4', book && 'gap-5')}>
      <header
        data-slot="subject-header"
        className={cn(
          'flex min-w-0 flex-wrap items-center gap-3',
          book && 'rounded-xl border border-border/70 bg-muted/35 px-4 py-3 sm:px-5',
        )}
      >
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
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="flex min-w-0 flex-wrap items-baseline gap-x-3">
            <span
              id="subject-heading"
              tabIndex={-1}
              className={`${linkClass} ${frame.title.text ? linkColor : 'text-muted-foreground'} min-w-0 max-w-full text-lg font-semibold wrap-anywhere ${book ? 'font-work-title sm:text-xl' : 'font-sans'}`}
            >
              <Link
                href={contextHref(withSubjectVisitReturn(viewBase, returnTo ?? '', locale), realm)}
                className="inline-flex max-w-full items-center whitespace-normal wrap-anywhere focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
                {...(frame.title.lang ? { lang: frame.title.lang } : {})}
              >
                {title}
              </Link>
            </span>
            {frame.original && (
              <span
                lang={frame.original.lang}
                className="min-w-0 max-w-full text-sm wrap-anywhere text-muted-foreground"
              >
                {frame.original.text}
              </span>
            )}
          </p>
          {facts.length > 0 && (
            <p className="text-sm text-muted-foreground">
              <MetaLine items={facts} />
            </p>
          )}
        </div>
        {!realm && (
          <div data-slot="actions">
            <EditorialEntry id={frame.id} label={title} locale={locale} context={observedContext} realm={realm}>
              {frame.type === 'wd:Q209163' ? (
                <AddonProfileEntry id={frame.id} label={title} locale={locale} />
              ) : (
                <AddonProfileEntry locale={locale} {...(frame.type === 'schema:VideoGame' ? { work: frame.id } : {})} />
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
                  <CharacterProfileEntry id={frame.id} label={title} locale={locale} />
                  <CharacterRelationshipsEntry id={frame.id} label={title} locale={locale} />
                </>
              )}
              {(view === 'characters' || view === 'credits') && frame.type !== 'wd:Q95074' && (
                <CharacterProfileEntry work={frame.id} locale={locale} />
              )}
              <AuthoredFieldEntry id={frame.id} title={title} locale={locale} origin={authoredOrigin} />
              <SubjectFactsEntry id={frame.id} label={title} locale={locale} origin={factsOrigin} />
              {frame.type === 'schema:Recipe' && <RecipeEditorEntry id={frame.id} label={title} locale={locale} />}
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
              <CatalogueFileProfileEntry id={frame.id} type={frame.type} label={title} locale={locale} />
              {view === 'contents' && (
                <WorkPartsEntry id={frame.id} label={title} locale={locale} context={observedContext} realm={realm} />
              )}
              <SubjectChangesLink id={frame.id} title={title} locale={locale} />
            </EditorialEntry>
          </div>
        )}
        {realm && view === 'contents' && (
          <WorkPartsEntry id={frame.id} label={title} locale={locale} context={observedContext} realm={realm} />
        )}
      </header>
      <details className="group/explore min-w-0 border-y border-border/70">
        <NativeDisclosureSummary className="no-underline flex min-h-10 cursor-pointer list-none items-center gap-2 py-2 text-sm font-medium marker:content-none focus-visible:outline-2 focus-visible:outline-ring">
          <Compass aria-hidden="true" className="size-4 text-muted-foreground" />
          {m.literary_reader_explore({}, { locale: locale as never })}
          <ChevronDown
            aria-hidden="true"
            className="ms-auto size-4 text-muted-foreground group-open/explore:rotate-180"
          />
        </NativeDisclosureSummary>
        <div className="grid min-w-0 gap-4 border-t border-border/60 py-4">
          <OrganizationHistorySlot subjectId={frame.id} subjectType={frame.type} label={title} locale={locale} />
          <SubjectKnowledgeSlot
            subjectId={frame.id}
            locale={locale}
            visitHref={`${location.pathname}${location.searchStr}${location.hash}`}
          />
          <SubjectExploreSlot
            subjectId={frame.id}
            subjectType={frame.type}
            label={title}
            locale={locale}
            geographyZone={geographyZone}
            context={observedContext}
            realm={realm}
            returnTo={returnTo}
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
      </details>
      {book && libraryActions ? (
        <details className="group/library min-w-0">
          <NativeDisclosureSummary className="no-underline flex min-h-9 w-fit cursor-pointer list-none items-center gap-2 rounded-sm text-sm font-medium marker:content-none focus-visible:outline-2 focus-visible:outline-ring">
            {m.library_subject_heading({}, { locale: locale as never })}
            <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground group-open/library:rotate-180" />
          </NativeDisclosureSummary>
          <div className="pt-3">{libraryActions}</div>
        </details>
      ) : (
        libraryActions
      )}
      {navigation ?? (
        <ViewTabs
          tabs={withCurrent(tabs, view)}
          active={activeTab ?? view}
          book={book}
          locale={locale}
          base={viewBase}
          labels={tabLabels}
          realm={realm}
          {...(returnTo ? { returnTo } : {})}
        />
      )}
      {returnTo ? (
        <a
          href={returnTo}
          className={`${linkClass} ${linkColor} inline-flex items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}
        >
          {zoneVisitReturn(returnTo, locale)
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
};

export function SubjectViewPage({
  frame,
  label,
  actions,
  nextHref,
  bookReviews = false,
  ...page
}: SubjectViewPageProps) {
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
  const visibleStreams = page.page.streams?.selected
    ? streams.filter(({ props }) => props.id === page.page.streams?.selected)
    : streams;
  const type = page.detailIdentity?.subject.type;
  const bookContents =
    page.view === 'contents' &&
    type !== undefined &&
    (literaryReaderType(type, page.detailIdentity?.summary?.types) || isMangaReaderType(type));
  const catalogue = page.page.catalogue;
  const literaryEditions =
    page.view === 'editions' &&
    type !== undefined &&
    (literaryReaderType(type, page.detailIdentity?.summary?.types) ||
      (catalogue?.state === 'released' && catalogue.type === type && literaryGrain(type, catalogue.definitions)));
  // The literary reader replaces the configured Editions stream and keeps a section focus target.
  const ownHeading = visibleStreams.length === 1 && !bookContents && !literaryEditions && !catalogueDetail;
  const ownContinuation = streams.length > 0 && catalogueDetail !== 'requirements';
  return (
    <div className="flex w-full min-w-0 flex-col gap-8">
      {frame}
      {!catalogueDetail && (
        <SubjectStreamDirectory
          streams={page.page.streams}
          document={page.page.document}
          locale={page.locale}
          relations={page.relations}
        />
      )}
      {ownHeading ? (
        actions ? (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal [&_a]:wrap-anywhere [&_button]:h-auto [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:wrap-anywhere">
            {actions}
          </div>
        ) : null
      ) : (
        <ViewHeadingActions label={label} actions={actions} />
      )}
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
          <BookReviewsContext value={bookReviews}>
            <SubjectPage {...page} framed />
          </BookReviewsContext>
        </PageStreamHeadingContext>
      )}
      {nextHref && !ownContinuation ? (
        <a
          data-slot="next-page"
          href={nextHref}
          rel="next"
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'hitbox-[9px] h-auto min-h-7 min-w-7 max-w-full whitespace-normal wrap-anywhere focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring',
          )}
        >
          {m.subject_view_continue({ label }, { locale: page.locale as never })}
        </a>
      ) : null}
    </div>
  );
}
