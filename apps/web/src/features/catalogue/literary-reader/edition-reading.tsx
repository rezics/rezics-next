import { useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { BookOpen, ChevronDown } from 'lucide-react';
import { useSubjectBookAction } from '../../../books/reader/subject-action';
import { hostedBookSubjectHref } from '../../../books/reader/address';
import { contentsEstimate } from '../../../books/reader/estimates';
import { readingHref } from '../../../books/reader/reading-destination';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';

type Reading = { edition: string; locale: Locale; returnTo: string };

export function EditionReadingOptions({
  titleId,
  infoId,
  open,
  toggle,
  ...reading
}: Reading & { titleId: string; infoId: string; open: boolean; toggle(): void }) {
  const [attempt, retry] = useState(0);
  const panel = titleId + '-reading';
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className="ui-control-sm max-w-full justify-self-start whitespace-normal"
        aria-expanded={open}
        aria-controls={panel}
        aria-describedby={titleId + ' ' + infoId}
        onClick={toggle}
      >
        {m.literary_edition_reading({}, { locale: reading.locale })}
        <ChevronDown aria-hidden="true" className={open ? 'rotate-180' : undefined} />
      </Button>
      <div id={panel} hidden={!open} className="min-w-0 sm:col-span-2">
        {open && <EditionReading key={attempt} {...reading} retry={() => retry(attempt + 1)} />}
      </div>
    </>
  );
}

/** The Edition owns the checkpoint. The Work owns the window and statement to return to. */
function EditionReading({ edition, locale, returnTo, retry }: Reading & { retry(): void }) {
  const action = useSubjectBookAction(edition, locale, { includeEstimates: true });
  const o = { locale };
  if (!action)
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p role="status" className="text-sm text-muted-foreground wrap-anywhere">
          {action === undefined ? m.subject_relation_loading({}, o) : m.literary_edition_unconfirmed({}, o)}
        </p>
        {action === null && (
          <Button type="button" variant="link" onClick={retry}>
            {m.book_reader_retry({}, o)}
          </Button>
        )}
      </div>
    );

  return (
    <div className="flex flex-wrap items-center gap-2">
      {action.estimates && (
        <p role="status" className="w-full text-sm tabular-nums wrap-anywhere">
          {m.book_reader_here({}, o)} · {contentsEstimate(action.estimates, locale)}
          <span className="block text-muted-foreground">{m.literary_edition_estimate_scope({}, o)}</span>
        </p>
      )}
      {action.chapter && (
        <a
          href={readingHref(action.chapter, edition, locale, returnTo)}
          className={cn(buttonVariants(), 'ui-control max-w-full whitespace-normal')}
        >
          <BookOpen aria-hidden="true" />
          {action.resume ? m.book_reader_checkpoint_resume({}, o) : m.book_subject_read({}, o)}
        </a>
      )}
      <a
        href={hostedBookSubjectHref(edition, locale, undefined, returnTo)}
        className={cn(
          buttonVariants({ variant: action.chapter ? 'outline' : 'default' }),
          'ui-control max-w-full whitespace-normal',
        )}
      >
        {m.literary_edition_online_contents({}, o)}
      </a>
    </div>
  );
}
