import { useContext, useState, type ReactNode } from 'react';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import type { SubjectPageData } from './page-model';
import { NativeContentsContext } from '../../books/reader/native-contents';
import { BookReadActionContext } from '../../books/reader/book-read-action-context';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { HostedSubjectContents } from '../../books/reader/subject-contents';
import { m } from '../../paraglide/messages.js';

export type BookContentsFormat = 'book' | 'series' | 'manga';

export function BookContentsFormats({
  page,
  subjectId,
  locale,
  kind,
  onlineFirst = false,
  onlineOnly = false,
  workReturn,
  children,
}: {
  page: SubjectPageData;
  subjectId: string;
  locale: string;
  kind: BookContentsFormat;
  onlineFirst?: boolean;
  onlineOnly?: boolean;
  workReturn?: string | undefined;
  children: ReactNode;
}) {
  const reading = useContext(BookReadActionContext);
  const showChapters = onlineFirst || onlineOnly || (kind === 'book' && !!reading);
  const [format, setFormat] = useState(showChapters ? 'chapters' : 'volumes');
  const visited = useVisitedTabs(format);
  const chapters = <HostedSubjectContents subjectId={subjectId} locale={locale} workReturn={workReturn} />;
  if (onlineOnly && kind === 'book') return chapters;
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
          if (value === 'chapters' || value === 'volumes') setFormat(value);
        }}
        className="min-w-0 gap-5"
      >
        <TabsList
          aria-label={m.subject_contents({}, options)}
          className="group-data-horizontal/tabs:h-auto max-w-full flex-wrap justify-start p-1"
        >
          <TabsTrigger value="volumes" className="h-auto min-h-9 max-w-full flex-auto whitespace-normal wrap-anywhere">
            {published}
          </TabsTrigger>
          <TabsTrigger value="chapters" className="h-auto min-h-9 max-w-full flex-auto whitespace-normal wrap-anywhere">
            {online}
          </TabsTrigger>
        </TabsList>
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
