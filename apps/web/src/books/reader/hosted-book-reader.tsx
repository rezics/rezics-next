import { renderBookAtlas } from './atlas';
import { ChapterManuscriptDetails } from './book-subjects';
import { BookReaderSurface, type HostedBookReaderProps } from './book-reader-surface';

export type { BookDestination, HostedBookReaderProps } from './book-reader-surface';

const online = { renderBookAtlas, ChapterManuscriptDetails };

export function HostedBookReader(props: HostedBookReaderProps) {
  return <BookReaderSurface {...props} online={online} />;
}
