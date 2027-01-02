import { useRouter } from '@tanstack/react-router';
import { bookContentsFragment, bookContentsChaptersFragment } from '../../books/reader/book-link';
import { useContext, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import { appearanceSelection, restoreChapterSearch, type DiscoveryVisit } from '../../books/reader/chapter-discovery';
import { ChapterSearch } from '../../books/reader/chapter-search';
import { CatalogueContents, useChapterViewer } from '../../books/reader/catalogue-contents';
import { chapterMembership } from '../../books/reader/catalogue-chapters';
import type { Subject } from '../../subject/read-contract';
import { CataloguePartEditor } from './subject-page-application';
import { subjectPageRealm } from './subject-page-summary';
import type { SubjectPageData } from './page-model';
import { NativeContentsActive, NativeContentsContext } from '../../books/reader/native-contents';
import { BookReadActionContext } from '../../books/reader/book-read-action-context';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { HostedSubjectContents } from '../../books/reader/subject-contents';
import { m } from '../../paraglide/messages.js';

export type BookContentsFormat = 'book' | 'series' | 'manga';

type Props = {
  page: SubjectPageData;
  preferencesPending: boolean;
  book: Subject;
  label: string;
  chapterFocus?: string | undefined;
  spoiler: 0 | 1 | 2;
  subjectId: string;
  locale: string;
  kind: BookContentsFormat;
  onlineFirst?: boolean;
  locate?: boolean;
  onlineOnly?: boolean;
  workReturn?: string | undefined;
  children: ReactNode;
};

const subscribe = () => () => {};

export function BookContentsFormats(props: Props) {
  const browser = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const { viewer, ready, generation, unavailable } = useChapterViewer();
  const admitted = (ready || unavailable) && !props.preferencesPending;
  const key = JSON.stringify([
    props.subjectId,
    props.book.context,
    props.chapterFocus,
    props.locale,
    props.spoiler,
    viewer,
    ready,
    generation,
    browser,
  ]);
  const contents = useRef<HTMLElement>(null);
  // Reader admission may replace the initial tabs after the fragment was located.
  // Keep focus on the replacement without scrolling a reader back from a later chapter.
  const located = useRef(false);
  useLayoutEffect(() => {
    if (!props.locate) {
      located.current = false;
      return;
    }
    if (!browser || !ready) return;
    const frame = requestAnimationFrame(() => {
      const region = contents.current;
      if (!region || region.closest('[hidden], [inert]')) return;
      const active = region.ownerDocument.activeElement;
      if (active !== region.ownerDocument.body && active !== region && active !== region.closest('main')) return;
      const selected = region.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!selected) return;
      if (located.current) {
        const bounds = selected.getBoundingClientRect();
        if (bounds.bottom <= 0 || bounds.top >= window.innerHeight) return;
      }
      selected.focus({ preventScroll: true });
      if (!located.current) region.scrollIntoView({ block: 'start' });
      located.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [browser, ready, props.locate, key]);
  return (
    <section
      ref={contents}
      id={(props.onlineFirst ? bookContentsChaptersFragment : bookContentsFragment).slice(1)}
      data-slot="book-contents-formats"
      aria-busy={!admitted}
      className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-5"
    >
      {appearanceSelection(props.chapterFocus)?.beginRecap && (!ready || !browser) ? (
        <p role="status">{unavailable ? m.subject_section_failed() : m.discovery_loading()}</p>
      ) : (
        <Formats
          key={key}
          {...props}
          admitted={admitted}
          reader={ready && browser ? viewer : undefined}
          generation={generation}
        />
      )}
    </section>
  );
}

function Formats({
  admitted,
  reader,
  generation,
  page,
  book,
  label,
  chapterFocus,
  spoiler,
  subjectId,
  locale,
  kind,
  onlineFirst = false,
  onlineOnly = false,
  workReturn,
  children,
}: Props & { admitted: boolean; reader: string | null | undefined; generation: number }) {
  const router = useRouter({ warn: false });
  const reading = useContext(BookReadActionContext);
  const catalogue = ['schema:Book', 'bf:Instance', 'schema:PublicationVolume', 'schema:ComicSeries'].includes(
    book.type,
  );
  const hasChapters = !!book.relationCounts?.[chapterMembership] || !!book.statements[chapterMembership]?.length;
  const scope = { id: subjectId, context: book.context, locale, realm: subjectPageRealm(page), spoiler };
  const holder = { ...scope, label };
  const [visit] = useState<DiscoveryVisit | undefined>(() =>
    reader === undefined
      ? undefined
      : restoreChapterSearch(holder, reader, chapterFocus, router?.history.location.state.__TSR_key),
  );
  const start = appearanceSelection(chapterFocus);
  const discovery = reader !== undefined ? { book: holder, viewer: reader, generation } : undefined;
  const showOnline = onlineFirst || (!chapterFocus && !hasChapters && kind === 'book' && !!reading);
  const catalogueFirst =
    catalogue && (chapterFocus || (hasChapters && book.type !== 'schema:ComicSeries') || onlineOnly);
  const [format, setFormat] = useState(
    visit
      ? visit.source.kind === 'hosted'
        ? 'chapters'
        : visit.source.kind
      : showOnline
        ? 'chapters'
        : catalogueFirst
          ? 'catalogue'
          : 'volumes',
  );
  const visited = useVisitedTabs(format);
  // A catalogue row or search visit belongs to the other list. Hosted search results
  // supply their own return token, while the ordinary outline returns to its tab.
  let outlineReturn = workReturn;
  if (workReturn && chapterFocus) {
    const url = new URL(workReturn, 'https://rezics.invalid');
    url.searchParams.delete('focus');
    outlineReturn = url.pathname + url.search + url.hash;
  }
  const chapters = (
    <HostedSubjectContents
      subjectId={subjectId}
      locale={locale}
      workReturn={outlineReturn}
      discovery={discovery && { ...discovery, visit: visit?.source.kind === 'hosted' ? visit : undefined }}
    />
  );
  const options = { locale: locale as never };
  const published =
    kind === 'manga'
      ? m.book_contents_manga_volumes({}, options)
      : kind === 'series'
        ? m.book_contents_published_volumes({}, options)
        : m.manga_reader_parts({}, options);
  const online = kind === 'manga' ? m.book_contents_manga_chapters({}, options) : m.book_contents_web({}, options);

  return (
    <Tabs
      value={format}
      onValueChange={(value) => {
        if (value === 'chapters' || value === 'volumes' || value === 'catalogue') setFormat(value);
      }}
      className="min-w-0 gap-5"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <TabsList
          aria-label={m.subject_contents({}, options)}
          className="group-data-horizontal/tabs:h-auto max-w-full flex-wrap justify-start p-1"
        >
          {catalogue && (
            <TabsTrigger
              value="catalogue"
              className="h-auto min-h-9 max-w-full flex-auto whitespace-normal wrap-anywhere"
            >
              {m.book_catalogue_records({}, options)}
            </TabsTrigger>
          )}
          {!onlineOnly && (
            <TabsTrigger
              value="volumes"
              className="h-auto min-h-9 max-w-full flex-auto whitespace-normal wrap-anywhere"
            >
              {published}
            </TabsTrigger>
          )}
          <TabsTrigger value="chapters" className="h-auto min-h-9 max-w-full flex-auto whitespace-normal wrap-anywhere">
            {catalogue ? m.book_catalogue_read({}, options) : online}
          </TabsTrigger>
        </TabsList>
        {catalogue && (format === 'catalogue' || format === 'chapters') && (
          <CataloguePartEditor
            id={subjectId}
            type={book.type}
            label={label}
            context={book.context}
            realm={scope.realm}
            locale={locale}
          />
        )}
      </div>
      {catalogue && (
        <TabsContent keepMounted={visited.includes('catalogue')} value="catalogue" className="min-w-0 space-y-2">
          <CatalogueContents
            scope={scope}
            label={label}
            focus={visit ? undefined : chapterFocus}
            discovery={
              discovery && {
                ...discovery,
                source: { kind: 'catalogue' },
                start,
                visit: visit?.source.kind === 'catalogue' ? visit : undefined,
              }
            }
          />
        </TabsContent>
      )}
      <TabsContent keepMounted={visited.includes('volumes')} value="volumes" className="min-w-0">
        <ChapterSearch
          entry={
            discovery && kind !== 'book'
              ? {
                  ...discovery,
                  source: { kind: 'volumes' },
                  start: catalogue ? undefined : start,
                  visit: visit?.source.kind === 'volumes' ? visit : undefined,
                }
              : undefined
          }
        >
          <NativeContentsActive value={admitted && format === 'volumes'}>
            <NativeContentsContext value={page}>{children}</NativeContentsContext>
          </NativeContentsActive>
        </ChapterSearch>
      </TabsContent>
      <TabsContent keepMounted={visited.includes('chapters')} value="chapters" className="min-w-0">
        {chapters}
      </TabsContent>
    </Tabs>
  );
}
