import { useContext, useEffect, useRef, useState, type ComponentProps } from 'react';
import { ChevronLeft, ChevronRight, Images } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { coverSrc } from '../../../../media/cover-src';
import { m } from '../../../../paraglide/messages.js';
import { galleryCopy } from '../../subject-gallery/copy';
import { projectSubjectGallery, type SubjectGalleryEntry } from '../../subject-gallery/model';
import type { SubjectGallery } from '../../subject-gallery/view';
import { ArtworkReaderContext } from '../../subject-artwork/session';
import { SubjectArtwork, SubjectArtworkBoundary } from '../../subject-artwork/view';
import { GameDestination } from './presentation';
import style from './gallery.module.css';

type Media = Omit<ComponentProps<typeof SubjectGallery>, 'messages'> & { href: string };
type ImageEntry = Extract<SubjectGalleryEntry, { kind: 'image' }>;

function Thumbnail({ entry, approved }: { entry: ImageEntry; approved: boolean }) {
  const authority = useContext(ArtworkReaderContext);
  const marker = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    const node = marker.current;
    const { read, current } = authority;
    if (!node || !read || !approved) return;
    let active = true;
    const observer = new IntersectionObserver(
      ([entrySeen]) => {
        if (!entrySeen?.isIntersecting) return;
        observer.disconnect();
        if (current?.() === false) return;
        void read(entry.mediaId).then((result) => {
          if (!active || current?.() === false || result.kind !== 'ready') return;
          const variant = result.image.variants.reduce<(typeof result.image.variants)[number] | undefined>(
            (smallest, candidate) => (!smallest || candidate.width < smallest.width ? candidate : smallest),
            undefined,
          );
          if (variant) setSrc(coverSrc(result.image.id, variant.format, variant.width));
        });
      },
      { root: node.closest('[data-slot="game-media-track"]'), threshold: 0.5 },
    );
    observer.observe(node);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [approved, entry.mediaId, authority.read]);
  return (
    <span ref={marker} className={style.thumbnail}>
      {approved && src ? <img src={src} alt="" decoding="async" onError={() => setSrc(undefined)} /> : null}
    </span>
  );
}

function MediaStage({ images, subject, locale, reader, href }: Omit<Media, 'definitions'> & { images: ImageEntry[] }) {
  const copy = galleryCopy(locale);
  const track = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(0);
  const active = images[selected]!;
  const title = active.title ?? copy.entryTitle('screenshot', selected + 1);
  const choose = (index: number) => {
    setSelected(index);
    const rail = track.current;
    const control = rail?.children[index];
    if (control) control.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  return (
    <section aria-label={copy.label} data-slot="game-media-stage" className={style.stage}>
      <div className={style.frame}>
        <SubjectArtwork
          subject={subject.id}
          statement={active.statement}
          title={title}
          propertyLabel={copy.imageLabel(active.purpose ?? 'image')}
          locale={locale}
          suitability={reader.suitability}
          preview
          stage
        />
      </div>
      {images.length > 1 && (
        <div className={style.controls}>
          <Button
            className="ui-touch-target shrink-0"
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={copy.previous}
            disabled={selected === 0}
            onClick={() => choose(selected - 1)}
          >
            <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
          </Button>
          <div ref={track} data-slot="game-media-track" className={style.track} role="group" aria-label={copy.choose}>
            {images.map((entry, index) => (
              <Button
                key={entry.id}
                type="button"
                variant="outline"
                aria-label={entry.title ?? copy.entryTitle('screenshot', index + 1)}
                aria-pressed={index === selected}
                title={entry.title}
                className={style.choice}
                onClick={() => choose(index)}
              >
                <Thumbnail entry={entry} approved={reader.suitability === 'show'} />
                <span className={style.number}>{index + 1}</span>
              </Button>
            ))}
          </div>
          <Button
            className="ui-touch-target shrink-0"
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={copy.next}
            disabled={selected === images.length - 1}
            onClick={() => choose(selected + 1)}
          >
            <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
          </Button>
        </div>
      )}
      <div className="flex min-w-0 items-center justify-between gap-3 pt-1 text-sm">
        <span aria-live="polite" lang={active.lang} className="min-w-0 truncate text-muted-foreground">
          {title}
        </span>
        <a
          href={href}
          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Images className="size-4" aria-hidden="true" />
          {m.subject_gallery({}, { locale: locale as never })}
        </a>
      </div>
    </section>
  );
}

function GameGallery({ images, ...props }: Media & { images: ImageEntry[] }) {
  const authority = useContext(ArtworkReaderContext);
  const scope = JSON.stringify([
    props.subject.id,
    props.subject.context,
    props.subject.release,
    props.subject.revision,
    authority.incarnation,
    props.locale,
    props.reader,
  ]);
  const copy = galleryCopy(props.locale);
  return (
    <SubjectArtworkBoundary
      source={props.subject}
      identity={props.subject.id}
      preferences={props.reader}
      label={copy.label}
    >
      <MediaStage
        key={scope}
        images={images}
        href={props.href}
        subject={props.subject}
        locale={props.locale}
        reader={props.reader}
      />
    </SubjectArtworkBoundary>
  );
}

/** Reuse the admitted catalogue and native artwork lifetime. The full Gallery retains its own address. */
export function gameOverviewMedia({ href, ...props }: Media) {
  const admitted = projectSubjectGallery(props);
  if (!admitted.length) return null;
  const copy = galleryCopy(props.locale);
  const images = admitted.filter((entry) => entry.kind === 'image');
  return (
    <div className="min-w-0 space-y-1" data-slot="game-gallery-stage">
      {images.length > 0 && <GameGallery {...props} href={href} images={images} />}
      {admitted.map((entry) =>
        entry.kind === 'video' && entry.source.provider === 'youtube' ? (
          <GameDestination
            key={entry.id}
            href={`https://www.youtube.com/watch?v=${entry.source.id}`}
            target="_blank"
            rel="noopener noreferrer"
            lang={entry.lang}
          >
            {entry.title ?? copy.watchOnYouTube}
          </GameDestination>
        ) : null,
      )}
      {!images.length && (
        <GameDestination href={href}>{m.subject_gallery({}, { locale: props.locale as never })}</GameDestination>
      )}
    </div>
  );
}
