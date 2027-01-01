import { type ReactNode, type Ref, useImperativeHandle, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowDown, BookOpen, ChevronDown } from 'lucide-react';
import { useSubjectBookAction } from '../../../books/reader/subject-action';
import { SavedChapterLink } from '../../../books/reader/saved-chapter-link';
import { hostedBookSubjectHref } from '../../../books/reader/address';
import { contentsEstimate } from '../../../books/reader/estimates';
import { readingHref } from '../../../books/reader/reading-destination';
import { useChapterEntry } from '../../../books/reader/reading-link';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { pillClass } from '../../feed/pill-class';
import { EditionIdentity, type EditionIdentityScope } from './edition-identity';

type Reading = { edition: string; locale: Locale; returnTo: string };

export function EditionReadingOptions({
  identity,
  actions,
  titleId,
  infoId,
  ref,
  next,
  ...reading
}: Omit<Reading, 'edition'> & {
  identity: EditionIdentityScope;
  actions?: ReactNode;
  titleId: string;
  infoId: string;
  ref: Ref<() => void>;
  next: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [attempt, retry] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  // Check next edition moves focus even when this row is already open.
  useImperativeHandle(
    ref,
    () => () => {
      setOpen(true);
      trigger.current?.focus({ preventScroll: true });
      trigger.current?.scrollIntoView({ block: 'center' });
    },
    [],
  );
  const panel = titleId + '-reading';
  const row = [titleId, infoId].filter(Boolean).join(' ');
  const details = panel + '-identity';
  const options = (
    <EditionReading
      edition={identity.row.id}
      inList
      key={attempt}
      {...reading}
      row={row + ' ' + details}
      retry={() => retry(attempt + 1)}
    />
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(pillClass, 'h-auto max-w-full justify-start whitespace-normal')}
          ref={trigger}
          aria-expanded={open}
          aria-controls={panel}
          aria-describedby={row}
          onClick={() => setOpen(!open)}
        >
          <BookOpen aria-hidden="true" />
          {m.literary_edition_reading({}, { locale: reading.locale })}
          <ChevronDown aria-hidden="true" className={open ? 'rotate-180' : undefined} />
        </Button>
        {actions}
      </div>
      <div id={panel} hidden={!open} className="flex min-w-0 basis-full flex-wrap items-center gap-x-3 gap-y-1 pt-1">
        {open && (
          <>
            <EditionIdentity id={details} scope={identity} locale={reading.locale}>
              {identity.row.statement ? undefined : () => options}
            </EditionIdentity>
            {identity.row.statement && options}
            {next && (
              <Button
                type="button"
                variant="link"
                className="ui-control-sm ms-auto max-w-full gap-1 px-0 whitespace-normal text-muted-foreground"
                onClick={next}
              >
                <ArrowDown aria-hidden />
                {m.literary_edition_check_next({}, { locale: reading.locale })}
              </Button>
            )}
          </>
        )}
      </div>
    </>
  );
}

/** The Edition owns the checkpoint. The Work owns the window and statement to return to. */
export function EditionReading({
  edition,
  locale,
  returnTo,
  row,
  retry,
  inList,
}: Reading & { row: string; retry(): void; inList?: boolean }) {
  const action = useSubjectBookAction(edition, locale, { includeEstimates: true });
  const openChapter = useChapterEntry(locale, edition);
  const o = { locale };
  if (!action)
    return (
      <div className={inList ? 'contents' : 'flex flex-wrap items-center gap-x-3 gap-y-1'}>
        <p role="status" className="text-sm text-muted-foreground wrap-anywhere">
          {action === undefined ? m.subject_relation_loading({}, o) : m.literary_edition_unconfirmed({}, o)}
        </p>
        {action === null && (
          <Button
            type="button"
            className="ui-control-sm px-0 underline underline-offset-4"
            variant="link"
            aria-describedby={row}
            onClick={retry}
          >
            {m.subject_section_retry({}, o)}
          </Button>
        )}
      </div>
    );

  const href = action.chapter && readingHref(action.chapter, edition, locale, returnTo);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {action.estimates && (
        <p role="status" className="w-full text-sm tabular-nums wrap-anywhere">
          {m.book_reader_here({}, o)} · {contentsEstimate(action.estimates, locale)}
          <span className="block text-muted-foreground">{m.literary_edition_estimate_scope({}, o)}</span>
        </p>
      )}
      {!href && <p className="text-sm text-muted-foreground">{m.literary_edition_contents_hint({}, o)}</p>}
      {href &&
        (action.resume ? (
          <SavedChapterLink editionRow={row} href={href} saved={action.saved} locale={locale} />
        ) : (
          <a
            href={href}
            aria-describedby={row}
            onClick={openChapter}
            className={cn(buttonVariants(), 'ui-control max-w-full whitespace-normal')}
          >
            <BookOpen aria-hidden="true" />
            {m.book_subject_read({}, o)}
          </a>
        ))}
      <a
        aria-describedby={row}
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
