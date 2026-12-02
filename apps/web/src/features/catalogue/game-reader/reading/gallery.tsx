import type { ComponentProps } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { galleryCopy } from '../../subject-gallery/copy';
import { projectSubjectGallery } from '../../subject-gallery/model';
import { SubjectGallery } from '../../subject-gallery/view';
import { GameDestination } from './presentation';

type Media = Omit<ComponentProps<typeof SubjectGallery>, 'messages'> & { href: string };

/** Only the admitted overview media participates in the lead. The exact Gallery keeps the full reading. */
export function gameOverviewMedia({ href, ...props }: Media) {
  const admitted = projectSubjectGallery(props);
  if (!admitted.length) return null;
  const messages = galleryCopy(props.locale);
  const images = admitted.filter((entry) => entry.kind === 'image');
  const trailers = admitted.filter((entry) => entry.kind === 'video' && entry.source.provider === 'youtube');
  const subject =
    trailers.length || admitted.some((entry) => entry.kind === 'video')
      ? { ...props.subject, statements: { ...props.subject.statements, 'rezics:galleryVideo': [] } }
      : props.subject;
  return (
    <div className="min-w-0 space-y-2" data-slot="game-gallery-stage">
      {images.length ? (
        <div className="min-w-0 [&_[data-slot=gallery]]:grid-cols-1 [&_[data-slot=gallery]>div]:col-start-1 [&_[data-slot=gallery]>div:first-child:not([role=group])]:row-start-2 [&_[data-slot=gallery]>div[role=group]]:row-start-1 [&_[data-slot=subject-artwork]:not(:has(img))]:grid [&_[data-slot=subject-artwork]:not(:has(img))]:aspect-video [&_[data-slot=subject-artwork]:not(:has(img))]:place-content-center [&_[data-slot=subject-artwork]:not(:has(img))]:justify-items-center [&_[data-slot=subject-artwork]:not(:has(img))]:rounded-lg [&_[data-slot=subject-artwork]:not(:has(img))]:bg-muted [&_[data-slot=subject-artwork]:not(:has(img))]:px-4 [&_[data-slot=subject-artwork]:not(:has(img))]:text-center">
          <SubjectGallery {...props} subject={subject} messages={messages} />
        </div>
      ) : null}
      {trailers.map((entry) =>
        entry.source.provider === 'youtube' ? (
          <GameDestination
            key={entry.id}
            href={`https://www.youtube.com/watch?v=${entry.source.id}`}
            target="_blank"
            rel="noopener noreferrer"
            lang={entry.lang}
          >
            {entry.title ?? messages.watchOnYouTube}
          </GameDestination>
        ) : null,
      )}
      <GameDestination href={href}>{m.subject_gallery({}, { locale: props.locale as never })}</GameDestination>
    </div>
  );
}
