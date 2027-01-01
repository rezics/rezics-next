import { PostReadingBody } from '../../threads/hosted-reading-body';
import { freePassage } from '../../narrata/free-passage';
import { renderBookAtlas } from './atlas';
import { ChapterManuscriptDetails } from './book-subjects';
import { BookReaderSurface, type HostedBookReaderProps } from './book-reader-surface';

export type { BookDestination, HostedBookReaderProps } from './book-reader-surface';

const online = { PostReadingBody, freePassage, renderBookAtlas, ChapterManuscriptDetails };

export function HostedBookReader(props: HostedBookReaderProps) {
  return <BookReaderSurface {...props} online={online} />;
}
