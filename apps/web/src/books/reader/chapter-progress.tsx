import { Progress, ProgressValue } from '@rezics/ui/shadcn/progress';
import { useEffect, useRef, useState, type RefObject } from 'react';

type ChapterProgressProps = {
  article: RefObject<HTMLElement | null>;
  label: string;
};

/** The viewport position in the current article is separate from saved reading progress. */
export function ChapterProgress({ article, label }: ChapterProgressProps) {
  const track = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState<number | null>(null);

  useEffect(() => {
    const body = article.current;
    const marker = track.current;
    const viewport = body?.ownerDocument.defaultView;
    if (!body || !marker || !viewport) return;

    const footer = marker.closest('[data-slot="chapter-footer"]') ?? marker;
    let frame: number | undefined;
    const measure = () => {
      frame = undefined;
      const bounds = body.getBoundingClientRect();
      const bottom = Math.min(viewport.innerHeight, footer.getBoundingClientRect().top);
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
    observer?.observe(footer);
    viewport.addEventListener('scroll', schedule, { capture: true, passive: true });
    viewport.addEventListener('resize', schedule);
    schedule();

    return () => {
      observer?.disconnect();
      viewport.removeEventListener('scroll', schedule, true);
      viewport.removeEventListener('resize', schedule);
      if (frame !== undefined) viewport.cancelAnimationFrame(frame);
    };
  }, [article]);

  return (
    <div ref={track} title={label} className="min-w-0 flex-1" data-slot="chapter-scroll-progress">
      <Progress
        aria-label={label}
        aria-hidden={value === null}
        value={value ?? 0}
        className="min-w-0 flex-nowrap items-center gap-2 [&>[data-slot=progress-track]]:h-0.5 [&_[data-slot=progress-indicator]]:bg-foreground/60 [&_[data-slot=progress-indicator]]:transition-none"
      >
        {value !== null ? <ProgressValue className="order-last ms-0 min-w-[5ch] text-end text-xs" /> : null}
      </Progress>
    </div>
  );
}
