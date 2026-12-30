import { Button } from '@rezics/ui/shadcn/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { BookChapterPage } from './source';
import type { useContinuousReading } from './continuous-reading';

/** Viewport progress is local to the chapter. Moving this slider never changes the saved position. */
export function ChapterProgress({
  page,
  locale,
  flow,
  contents,
  paged,
  rtl,
  offline,
}: {
  page: BookChapterPage;
  locale: string;
  flow: ReturnType<typeof useContinuousReading>;
  contents: ReactNode;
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
        <div className="flex min-w-0 flex-1 items-center" dir={rtl ? 'rtl' : 'ltr'}>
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
