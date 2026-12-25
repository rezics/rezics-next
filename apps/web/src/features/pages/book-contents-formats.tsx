import { useContext, useState, type ReactNode } from 'react';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import { CatalogueContents } from '../../books/reader/catalogue-contents';
import { chapterMembership } from '../../books/reader/catalogue-chapters';
import type { Subject } from '../../subject/types';
import { CataloguePartEditor } from './subject-page-application';
import { subjectPageRealm } from './subject-page-summary';
import type { SubjectPageData } from './page-model';
import { NativeContentsContext } from '../../books/reader/native-contents';
import { BookReadActionContext } from '../../books/reader/book-read-action-context';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { HostedSubjectContents } from '../../books/reader/subject-contents';
import { m } from '../../paraglide/messages.js';

export type BookContentsFormat = 'book' | 'series' | 'manga';

export function BookContentsFormats({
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
}: {
  page: SubjectPageData;
  book: Subject;
  label: string;
  chapterFocus?: string | undefined;
  spoiler: 0 | 1 | 2;
  subjectId: string;
  locale: string;
  kind: BookContentsFormat;
  onlineFirst?: boolean;
  onlineOnly?: boolean;
  workReturn?: string | undefined;
  children: ReactNode;
}) {
  const reading = useContext(BookReadActionContext);
  const catalogue = ['schema:Book', 'bf:Instance', 'schema:PublicationVolume', 'schema:ComicSeries'].includes(
    book.type,
  );
  const hasChapters = !!book.relationCounts?.[chapterMembership] || !!book.statements[chapterMembership]?.length;
  const scope = { id: subjectId, context: book.context, locale, realm: subjectPageRealm(page), spoiler };
  const showOnline = onlineFirst || (!chapterFocus && !hasChapters && kind === 'book' && !!reading);
  const catalogueFirst =
    catalogue && (chapterFocus || (hasChapters && book.type !== 'schema:ComicSeries') || onlineOnly);
  const [format, setFormat] = useState(showOnline ? 'chapters' : catalogueFirst ? 'catalogue' : 'volumes');
  const visited = useVisitedTabs(format);
  const chapters = <HostedSubjectContents subjectId={subjectId} locale={locale} workReturn={workReturn} />;
  const options = { locale: locale as never };
  const published =
    kind === 'manga'
      ? m.book_contents_manga_volumes({}, options)
      : kind === 'series'
        ? m.book_contents_published_volumes({}, options)
        : m.manga_reader_parts({}, options);
  const online = kind === 'manga' ? m.book_contents_manga_chapters({}, options) : m.book_contents_web({}, options);

  return (
    <section data-slot="book-contents-formats" className="min-w-0 space-y-5">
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
                {m.book_contents_chapters({}, options)}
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
            <TabsTrigger
              value="chapters"
              className="h-auto min-h-9 max-w-full flex-auto whitespace-normal wrap-anywhere"
            >
              {catalogue ? m.book_catalogue_read({}, options) : online}
            </TabsTrigger>
          </TabsList>
          {format === 'catalogue' && (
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
            <CatalogueContents scope={scope} label={label} focus={chapterFocus} />
          </TabsContent>
        )}
        <TabsContent keepMounted={visited.includes('volumes')} value="volumes" className="min-w-0">
          <NativeContentsContext value={page}>{children}</NativeContentsContext>
        </TabsContent>
        <TabsContent keepMounted={visited.includes('chapters')} value="chapters" className="min-w-0">
          {chapters}
        </TabsContent>
      </Tabs>
    </section>
  );
}
