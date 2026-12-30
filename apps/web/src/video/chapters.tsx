import { videoPreviewName, type VideoChapter, type VideoPreview } from '@rezics/definitions/video';
import { useEffect, useState } from 'react';
import { videoTime } from './links';
import { MediaSequence } from '../media/sequence';
import { m } from '../paraglide/messages.js';

export function chapterAt(chapters: VideoChapter[] | undefined, ms: number) {
  return chapters?.findLast((chapter) => chapter.startMs <= ms);
}

type Props = {
  locale: string;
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
export function Chapters({ locale, chapters, sheet, video, seek, strip, page, visible = true }: Props) {
  const [active, setActive] = useState<number>();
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
  return (
    <MediaSequence
      items={chapters}
      locale={locale}
      label={m.video_player_chapters({}, { locale: locale as never })}
      slot={strip ? 'chapter-strip' : 'chapter-list'}
      strip={!!strip}
      overlay={!page && !strip}
      visible={visible}
      strategy={({ startMs, title }) => {
        const src = chapterImage(sheet, startMs);
        return {
          key: startMs,
          title,
          current: active === startMs ? 'time' : undefined,
          action: { select: () => seek(startMs / 1000) },
          marker: <time dir="ltr">{videoTime(startMs)}</time>,
          thumbnail: src && (
            <img
              key={src}
              src={src}
              loading="lazy"
              alt=""
              onError={(event) => {
                event.currentTarget.hidden = true;
              }}
            />
          ),
        };
      }}
    />
  );
}
