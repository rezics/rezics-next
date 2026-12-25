import { Images } from 'lucide-react';
import { galleryCopy } from '../../subject-gallery/copy';
import { galleryItemHref, subjectGalleryFilmstrip } from '../../subject-gallery/view';

type Media = Omit<Parameters<typeof subjectGalleryFilmstrip>[0], 'messages'> & { href: string };

/** Without admitted media, leave the game lead free to display its cover. */
export function gameOverviewMedia({ href, ...props }: Media) {
  const messages = galleryCopy(props.locale);
  return subjectGalleryFilmstrip({ ...props, messages }, (id) => (
    <a
      href={galleryItemHref(href, id)}
      className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
    >
      <Images className="size-4" aria-hidden="true" />
      {messages.label}
    </a>
  ));
}
