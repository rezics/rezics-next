import { ContentItem } from '@rezics/ui/content-item';
import { Cover, type CoverSummary } from '@rezics/ui/cover';
import { CoverCard } from '@rezics/ui/cover-card';
import { coverSrc } from '../media/cover-src';

export type BookCardWork = {
  id: string;
  title: string;
  author: string;
  cover: CoverSummary | null;
};

export function BookCard({
  book,
  href,
  layout = 'cover',
  note,
}: {
  book: BookCardWork;
  href?: string | undefined;
  layout?: 'cover' | 'compact' | undefined;
  note?: string | undefined;
}) {
  const link = href === undefined ? {} : { href };
  const cover = {
    subject: { id: book.id, title: book.title, byline: book.author, types: ['schema:Book'] },
    cover: book.cover,
    src: coverSrc,
    ratio: '5:7',
  } as const;
  if (layout === 'compact') {
    return (
      <ContentItem
        as="div"
        {...link}
        title={book.title}
        headingLevel={3}
        visual={<Cover {...cover} size="xs" decorative />}
        metadata={book.author}
        preview={note}
      />
    );
  }
  return <CoverCard {...link} cover={cover} density="large" title={book.title} secondary={book.author} />;
}
