import { clubLabels } from '../club-labels';
import { useRouter } from '@tanstack/react-router';
import { productAnchor } from '../../../product-entry-navigation';
import { Button } from '@rezics/ui/shadcn/button';
import { CalendarDays } from 'lucide-react';
import { useEffect, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import { discussionHref } from '../reading-discussion';
import { readingDate, type ReadingTarget } from '../reading-schedule';

export function ReadingAssignment({ target, entry }: { target: ReadingTarget; entry?: string | null | undefined }) {
  const router = useRouter({ warn: false });
  const { chapter, day, prompt, discussion } = target;
  return (
    <div className="min-w-0 max-w-prose text-sm wrap-anywhere" data-reading-assignment>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
        <p className="min-w-0 font-semibold text-foreground">{chapter}</p>
        <time dateTime={day} className="text-muted-foreground">
          {m.collection_lists_reading_by({ date: readingDate(day, getLocale()) })}
        </time>
      </div>
      {entry && (
        <a
          className="ui-control inline-flex max-w-full items-center font-medium underline underline-offset-4"
          href={entry}
        >
          {target.challenge ? clubLabels().club : discussion ? clubLabels().chapter : clubLabels().open}
          <span className="sr-only"> · {chapter}</span>
        </a>
      )}
      {entry === undefined && discussion && (
        <details key={JSON.stringify(discussion)}>
          <LibraryDisclosureSummary className="font-medium">{clubLabels().chapter}</LibraryDisclosureSummary>
          <p className="text-muted-foreground">{clubLabels().spoiler}</p>
          <a
            className="ui-control inline-flex max-w-full items-center underline underline-offset-4"
            href={productAnchor(router, discussionHref(discussion, getLocale()))}
          >
            {m.collection_lists_agenda_discussion()}
            <span className="sr-only"> · {chapter}</span>
          </a>
        </details>
      )}
      {prompt.trim() && <ReadingPrompt key={JSON.stringify(target)} chapter={chapter} prompt={prompt} />}
    </div>
  );
}

// Keep the discussion out of browser find results until this occurrence is opened.
function ReadingPrompt({ chapter, prompt }: Pick<ReadingTarget, 'chapter' | 'prompt'>) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <LibraryDisclosureSummary className="text-primary">
        {open ? m.subject_spoiler_hide() : m.collection_lists_reading_reveal()}
        <span className="sr-only"> · {chapter}</span>
      </LibraryDisclosureSummary>
      {open && (
        <p data-slot="collection-member-note" className="border-s-2 ps-3 text-base leading-relaxed whitespace-pre-wrap">
          {prompt}
        </p>
      )}
    </details>
  );
}

// Day-only deadlines follow the reader's calendar. Never infer progress or scan a continuation.
export function NextReading({
  targets,
  jump,
}: {
  targets: readonly (ReadingTarget | undefined)[];
  jump: (position: number) => void;
}) {
  const [today, setToday] = useState('');
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      const now = new Date();
      const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
      setToday(local.toISOString().slice(0, 10));
      const midnight = new Date(now).setHours(24, 0, 0, 0);
      clearTimeout(timer);
      timer = setTimeout(refresh, midnight - now.getTime());
    }
    refresh();
    window.addEventListener('pageshow', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', refresh);
    };
  }, []);
  let next: { day: string; position: number } | undefined;
  for (const [position, target] of targets.entries()) {
    if (today && target && target.day >= today && (!next || target.day < next.day)) {
      next = { day: target.day, position };
    }
  }
  if (!next) return null;
  const { day, position } = next;
  return (
    <Button
      type="button"
      variant="link"
      className="ui-control h-auto max-w-full px-0 text-start whitespace-normal"
      onClick={() => jump(position)}
    >
      <CalendarDays aria-hidden />
      {m.collection_lists_reading_jump({ date: readingDate(day, getLocale()) })}
    </Button>
  );
}
