import { Progress, ProgressValue } from '@rezics/ui/shadcn/progress';
import { useEffect, useRef, useState, type RefObject } from 'react';

type ChapterProgressProps = {
  article: RefObject<HTMLElement | null>;
  label: string;
  pinned: boolean;
};

/** The viewport position in the current article is separate from saved reading progress. */
export function ChapterProgress({ article, label, pinned }: ChapterProgressProps) {
  const track = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState<number | null>(null);

  useEffect(() => {
    const body = article.current;
    const marker = track.current;
    const viewport = body?.ownerDocument.defaultView;
    if (!body || !marker || !viewport) return;

    let frame: number | undefined;
    const measure = () => {
      frame = undefined;
      const bounds = body.getBoundingClientRect();
      const viewportBottom = viewport.innerHeight;
      const bottom = pinned ? Math.min(viewportBottom, marker.getBoundingClientRect().top) : viewportBottom;
      if (bounds.height <= 0) {
        setValue(null);
        return;
      }
      const fraction = (bottom - bounds.top) / bounds.height;
      setValue(Math.floor(Math.max(0, Math.min(1, fraction)) * 100));
    };
    const schedule = () => {
      frame ??= viewport.requestAnimationFrame(measure);
    };
    const observer = typeof viewport.ResizeObserver === 'function' ? new viewport.ResizeObserver(schedule) : undefined;
    observer?.observe(body);
    observer?.observe(marker.parentElement ?? marker);
    viewport.addEventListener('scroll', schedule, { capture: true, passive: true });
    viewport.addEventListener('resize', schedule);
    schedule();

    return () => {
      observer?.disconnect();
      viewport.removeEventListener('scroll', schedule, true);
      viewport.removeEventListener('resize', schedule);
      if (frame !== undefined) viewport.cancelAnimationFrame(frame);
    };
  }, [article, pinned]);

  return (
    <div ref={track} className="col-span-full flex min-w-0 items-center gap-3 border-t pt-1" data-slot="chapter-scroll-progress">
      <span className="max-w-[45%] text-xs text-muted-foreground" aria-hidden="true">
        {label}
      </span>
      <Progress
        aria-label={label}
        aria-hidden={value === null}
        value={value ?? 0}
        className="min-w-0 flex-1 flex-nowrap items-center gap-2 [&>[data-slot=progress-track]]:h-1 [&_[data-slot=progress-indicator]]:transition-none"
      >
        {value !== null ? <ProgressValue className="order-last ms-0 min-w-[5ch] text-end text-xs" /> : null}
      </Progress>
    </div>
  );
}
