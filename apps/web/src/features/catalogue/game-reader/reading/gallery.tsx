import type { ComponentProps } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { galleryCopy } from '../../subject-gallery/copy';
import { projectSubjectGallery } from '../../subject-gallery/model';
import { SubjectGallery } from '../../subject-gallery/view';
import { GameDestination } from './presentation';
import style from './gallery.module.css';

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
    <div className={`min-w-0 space-y-2 ${style.stage}`} data-slot="game-gallery-stage">
      {images.length ? (
        <div className="min-w-0">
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
