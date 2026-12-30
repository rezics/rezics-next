import { Button } from '@rezics/ui/shadcn/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { BookChapterAddress, BookChapterPage } from './source';
import type { useContinuousReading } from './continuous-reading';

/** Viewport progress is local to the chapter. Moving this slider never changes the saved position. */
export function ChapterProgress({
  page,
  locale,
  flow,
  contents,
  href,
  visit,
  paged,
  rtl,
  offline,
}: {
  page: BookChapterPage;
  locale: string;
  flow: ReturnType<typeof useContinuousReading>;
  contents: ReactNode;
  href: (address: BookChapterAddress) => string | null;
  visit: (address: BookChapterAddress, keyboard: boolean) => void;
  paged: boolean;
  rtl: boolean;
  offline: boolean;
}) {
  const options = { locale: locale as never };
  const label = m.book_reader_chapter_position({}, options);
  const link = (forward: boolean) => {
    const step = forward ? page.next : page.previous;
    const Icon = forward !== rtl ? ChevronRight : ChevronLeft;
    const inside = paged && (forward ? flow.index < flow.count - 1 : flow.index > 0);
    if (offline && !paged) return null;
    const title = paged
      ? forward
        ? m.book_reader_turn_next({}, options)
        : m.book_reader_turn_previous({}, options)
      : forward
        ? m.book_reader_next({}, options)
        : m.book_reader_previous({}, options);
    if (!paged && step.state === 'available') {
      const url = href(step.address);
      const label = (
        <>
          <Icon aria-hidden className="size-4" />
          <span className="sr-only">{title}</span>
          <bdi className="sr-only"> {step.title}</bdi>
        </>
      );
      const props = {
        className: 'ui-control-sm flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-muted',
        title: title + ' · ' + step.title,
      };
      return url ? (
        <a
          {...props}
          href={url}
          onClick={(event) => {
            if (
              event.defaultPrevented ||
              event.metaKey ||
              event.ctrlKey ||
              event.altKey ||
              event.shiftKey ||
              event.button !== 0
            )
              return;
            event.preventDefault();
            visit(step.address, event.detail === 0);
          }}
        >
          {label}
        </a>
      ) : (
        <button type="button" {...props} onClick={(event) => visit(step.address, event.detail === 0)}>
          {label}
        </button>
      );
    }
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 shrink-0"
        title={title}
        aria-label={title}
        disabled={!inside && (offline || step.state !== 'available')}
        onClick={() => flow.step(forward)}
      >
        <Icon aria-hidden className="size-4" />
      </Button>
    );
  };
  const value = paged ? flow.index + 1 + ' / ' + flow.count : flow.progress + '%';
  return (
    <footer data-slot="chapter-footer" data-book-reader-tools>
      <div className="reading-progress resting-progress" aria-hidden="true">
        <bdi className="truncate">{page.title}</bdi>
        <span dir="ltr">{value}</span>
      </div>
      <div className="reading-progress reading-navigation">
        {contents}
        <div
          role={offline ? undefined : 'navigation'}
          data-slot={offline ? undefined : 'chapter-steps'}
          aria-label={offline ? undefined : m.book_reader_navigation({}, options)}
          className="flex min-w-0 flex-1 items-center"
          dir={rtl ? 'rtl' : 'ltr'}
        >
          {link(false)}
          <input
            data-slot="chapter-scroll-progress"
            type="range"
            min={paged ? 1 : 0}
            max={paged ? flow.count : 100}
            aria-label={label}
            aria-valuetext={value}
            value={paged ? flow.index + 1 : flow.progress}
            onChange={(event) => flow.seek(event.currentTarget.valueAsNumber * (paged ? 100 / flow.count : 1))}
            style={{ '--read': flow.progress + '%' } as CSSProperties}
          />
          {link(true)}
        </div>
        <span className="shrink-0 text-xs tabular-nums" dir="ltr">
          {value}
        </span>
      </div>
    </footer>
  );
}
