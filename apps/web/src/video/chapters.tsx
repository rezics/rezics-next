import { videoPreviewName, type VideoChapter, type VideoPreview } from '@rezics/definitions/video';
import { useEffect, useRef, useState } from 'react';
import { videoTime } from './links';
import css from './chapters.module.css';

export function chapterAt(chapters: VideoChapter[] | undefined, ms: number) {
  return chapters?.findLast((chapter) => chapter.startMs <= ms);
}

type Props = {
  chapters: VideoChapter[];
  sheet: VideoPreview | undefined;
  video: HTMLVideoElement | undefined;
  seek: (seconds: number) => void;
  strip?: boolean;
  page?: boolean;
  visible?: boolean;
};

function chapterImage(sheet: VideoPreview | undefined, ms: number) {
  if (!sheet || !/^\/media\/video\/play\/[A-Za-z0-9_-]{1,4096}\/$/u.test(sheet.baseUrl)) return;
  if (![sheet.trackId, sheet.intervalMs, sheet.count].every((n) => Number.isSafeInteger(n) && n > 0)) return;
  return sheet.baseUrl + videoPreviewName(sheet, ms);
}

/** The chapter index belongs to one selected cut. Its horizontal and vertical views share one clock. */
export function Chapters({ chapters, sheet, video, seek, strip, page, visible = true }: Props) {
  const [active, setActive] = useState<number>();
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const update = () =>
      setActive(video ? chapterAt(chapters, Math.round(video.currentTime * 1000))?.startMs : undefined);
    update();
    if (!video) return;
    video.addEventListener('timeupdate', update);
    video.addEventListener('seeking', update);
    return () => {
      video.removeEventListener('timeupdate', update);
      video.removeEventListener('seeking', update);
    };
  }, [chapters, video]);
  useEffect(() => {
    const button = selected.current;
    const list = button?.parentElement;
    if (!visible || !button || !list || strip || list.matches(':focus-within, :hover')) return;
    const top = button.offsetTop;
    if (top < list.scrollTop || top + button.clientHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = top - (list.clientHeight - button.clientHeight) / 2;
  }, [active, strip, visible]);
  return (
    <div
      className={strip ? css.strip : css.list}
      data-slot={strip ? 'chapter-strip' : 'chapter-list'}
      data-page={page || undefined}
    >
      {chapters.map(({ startMs, title }) => {
        const current = active === startMs;
        const src = chapterImage(sheet, startMs);
        return (
          <button
            key={startMs}
            ref={current ? selected : undefined}
            className={css.chapter}
            type="button"
            aria-current={current ? 'time' : undefined}
            onClick={(event) => {
              seek(startMs / 1000);
              if (strip)
                event.currentTarget.closest('[data-slot="video-activation"]')?.scrollIntoView({ block: 'start' });
            }}
          >
            {src && (
              <img
                key={src}
                src={src}
                loading="lazy"
                alt=""
                onError={(event) => {
                  event.currentTarget.hidden = true;
                }}
              />
            )}
            <time dir="ltr">{videoTime(startMs)}</time>
            <bdi>{title}</bdi>
          </button>
        );
      })}
    </div>
  );
}
