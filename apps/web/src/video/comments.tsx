import { Button } from '@rezics/ui/shadcn/button';
import { MessageCircle } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { useMemo, type ComponentProps } from 'react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { siteLink } from '../paths/site-link';
import { subjectHref } from '../subject/subject-href';
import { VideoCommentList } from '../threads/video-comments';
import { momentReference, readVideoLink, videoHref, videoTime } from './links';
import { useWatchTime } from './watch-layout';

export function VideoCommentButton({ locale }: { locale: string }) {
  const label = m.video_comments_heading({}, { locale: locale as never });
  return (
    <Button
      type="button"
      className="ui-control hidden rounded-full bg-muted md:inline-flex"
      variant="ghost"
      size="icon-lg"
      aria-label={label}
      title={label}
      aria-controls="video-comments"
      onClick={(event) => {
        const comments = event.currentTarget.ownerDocument.getElementById('video-comments');
        comments?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
        comments?.scrollIntoView({ block: 'start' });
      }}
    >
      <MessageCircle aria-hidden />
    </Button>
  );
}

export function VideoComments(props: Omit<ComponentProps<typeof VideoCommentList>, 'timeLink'>) {
  const time = useWatchTime();
  const { subjectId, placeId, title, locale } = props;
  const timeLink = useMemo(() => {
    if (!time || !Number.isFinite(time.duration) || time.duration <= 0) return;
    const realm = placeId === PAGE_GLOBAL_CONTEXT ? '' : '?' + new URLSearchParams({ realm: placeId });
    const href = 'https://rezics.com' + subjectHref({ id: subjectId, label: title }, locale).href + realm;
    return {
      current() {
        const seconds = Math.min(Math.floor(time.current()), Math.ceil(time.duration) - 1);
        if (!Number.isSafeInteger(seconds) || seconds < 0) return;
        const start = seconds * 1000;
        return {
          label: videoTime(start),
          href: videoHref(href, momentReference({ subjectId, timelineId: time.timelineId }, start)),
        };
      },
      resolve(url: string, label: string) {
        const target = siteLink(url, globalThis.location?.origin ?? 'https://rezics.com');
        if (
          !target ||
          target.parts[0] !== 'subjects' ||
          target.parts[1] !== subjectId ||
          target.parts.length > 3 ||
          (target.search.size ? '?' + target.search : '') !== realm
        )
          return;
        const destination = readVideoLink(subjectId, target.hash);
        if (destination?.sourceId) return;
        const reference = destination?.reference;
        if (
          reference?.subjectId !== subjectId ||
          reference.timelineId !== time.timelineId ||
          reference.sourceId ||
          reference.packageRevisionId ||
          reference.endMs !== undefined ||
          reference.startMs === undefined ||
          reference.startMs >= time.duration * 1000 ||
          label !== videoTime(reference.startMs)
        )
          return;
        return reference.startMs / 1000;
      },
      seek: (seconds: number) => time.seek(seconds, 'comment'),
    };
  }, [time, subjectId, placeId, title, locale]);
  return (
    <div id="video-comments" className="min-w-0 scroll-mt-24">
      <VideoCommentList {...props} timeLink={timeLink} />
    </div>
  );
}
