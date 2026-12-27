import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowLeft, ArrowRight, ChevronDown } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEventHandler, type Ref } from 'react';
import { Cover } from '@rezics/ui/cover';
import { coverSrc } from '../../media/cover-src';
import { lookupSubjectPreviews, type SubjectPreviewRecord } from '../../subject/preview-lookup';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { HostedDiscoveryPage } from './discovery';

type Publication = HostedDiscoveryPage['items'][number];
type PublicationAction =
  | { kind: 'link'; href: string; onClick: MouseEventHandler<HTMLAnchorElement> }
  | { kind: 'browse'; onClick: MouseEventHandler<HTMLButtonElement> }
  | { kind: 'select'; selected: boolean; onClick: () => void };

// One bibliographic work can have several publications. Its cover identifies the work as a whole.
export function PublicationHeading({
  subjectId,
  label,
  locale,
  heading,
}: {
  subjectId?: string | undefined;
  label: string | undefined;
  locale: Locale;
  heading: Ref<HTMLHeadingElement>;
}) {
  const [work, setWork] = useState<SubjectPreviewRecord>();
  useEffect(() => {
    if (!subjectId) return;
    const controller = new AbortController();
    void lookupSubjectPreviews([subjectId], controller.signal).then(
      (rows) => {
        const row = rows.get(subjectId);
        if (!controller.signal.aborted && row?.id === subjectId) setWork(row);
      },
      () => {},
    );
    return () => controller.abort();
  }, [subjectId]);
  return (
    <header
      className={cn('flex min-w-0 items-center gap-5 pb-2 sm:gap-7', subjectId && 'min-h-[7.5rem] sm:min-h-[10.3rem]')}
    >
      {work ? (
        <div className="w-20 shrink-0 sm:w-28">
          <Cover subject={work} cover={work.cover} size="fill" ratio="5:7" src={coverSrc} priority decorative />
        </div>
      ) : null}
      <div className="min-w-0 space-y-2">
        <h1
          ref={heading}
          tabIndex={-1}
          className={cn(
            'font-work-title leading-tight font-semibold tracking-tight wrap-anywhere',
            work && work.title.length > 60 ? 'text-xl sm:text-2xl' : 'text-[1.75rem] sm:text-4xl',
          )}
        >
          {work ? <bdi>{work.title}</bdi> : (label ?? m.rw_home_books({}, { locale }))}
        </h1>
        {work && label ? <p className="text-sm text-muted-foreground">{label}</p> : null}
      </div>
    </header>
  );
}

const rowClass =
  'flex min-h-14 w-full min-w-0 items-center gap-3 rounded-md px-2 py-3 text-start text-base hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring';

export function BookPublicationsList({
  items,
  locale,
  actionFor,
}: {
  items: readonly Publication[];
  locale: Locale;
  actionFor: (item: Publication) => PublicationAction;
}) {
  const names = new Map<string, number>();
  for (const item of items) {
    const name = item.title?.trim();
    if (name) names.set(name, (names.get(name) ?? 0) + 1);
  }
  const mixed = items.some((item) => item.threadId) && items.some((item) => !item.threadId);
  return (
    <ol role="list" className="grid min-w-0 divide-y divide-border border-y">
      {items.map((item, index) => {
        const action = actionFor(item);
        const name = item.title?.trim();
        const duplicate = name && (names.get(name) ?? 0) > 1;
        const fallback = m.book_reader_publication({ number: index + 1 }, { locale });
        const title = (
          <span className="grid min-w-0 flex-1 gap-1 wrap-anywhere">
            <bdi className="font-medium">{name || fallback}</bdi>
            {duplicate || mixed ? (
              <span className="text-sm text-muted-foreground">
                {[
                  duplicate && fallback,
                  mixed &&
                    (item.threadId
                      ? m.book_reader_publication_discussion({}, { locale })
                      : m.book_reader_publication_manuscript({}, { locale })),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            ) : null}
          </span>
        );
        return (
          <li key={item.catalogueId} className="min-w-0">
            {!item.sourceRevisionId ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2 px-2 py-3 text-muted-foreground">
                {title}
                <span className="text-sm">{m.book_reader_step_unavailable({}, { locale })}</span>
              </div>
            ) : action.kind === 'link' ? (
              <a
                className={rowClass}
                data-book-catalogue={item.catalogueId}
                href={action.href}
                onClick={action.onClick}
              >
                {title}
                <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
              </a>
            ) : (
              <button
                type="button"
                className={cn(rowClass, 'cursor-pointer aria-pressed:bg-muted')}
                aria-pressed={action.kind === 'select' ? action.selected : undefined}
                onClick={action.onClick}
              >
                {title}
                {action.kind === 'browse' ? (
                  <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                ) : (
                  <ChevronDown
                    aria-hidden="true"
                    className={cn('size-4 shrink-0 text-muted-foreground', action.selected && 'rotate-180')}
                  />
                )}
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Keep discovery mounted behind the selected publication, including its continuation and focus target. */
export function PublicationChoices({
  items,
  selected,
  locale,
  choose,
  more,
}: {
  items: Publication[];
  selected: Publication | undefined;
  locale: Locale;
  choose: (item: Publication | undefined) => void;
  more: boolean;
}) {
  const back = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const previous = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const target = selected ? back.current : previous.current;
    target?.focus();
    target?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  const o = { locale };
  const number = selected ? items.indexOf(selected) + 1 : 0;
  return (
    <div className="min-w-0">
      {selected && (
        <div className="grid min-w-0 gap-2 border-b pb-2">
          <Button
            ref={back}
            type="button"
            variant="ghost"
            size="sm"
            className="ui-control-sm justify-self-start"
            onClick={() => {
              moved.current = true;
              choose(undefined);
            }}
          >
            <ArrowLeft aria-hidden className="rtl:rotate-180" />
            {m.book_reader_catalogues_heading({}, o)}
          </Button>
          <h3 className="px-2 font-medium wrap-anywhere">
            <bdi>{selected.title?.trim() || m.book_reader_publication({ number }, o)}</bdi>
            {selected.title?.trim() &&
              items.some((item) => item !== selected && item.title?.trim() === selected.title?.trim()) && (
                <span className="text-sm text-muted-foreground"> · {m.book_reader_publication({ number }, o)}</span>
              )}
          </h3>
        </div>
      )}
      <div hidden={!!selected}>
        {items.length ? (
          <BookPublicationsList
            items={items}
            locale={locale}
            actionFor={(item) => ({
              kind: 'browse',
              onClick: (event) => {
                previous.current = event.currentTarget;
                moved.current = true;
                choose(item);
              },
            })}
          />
        ) : !more ? (
          <p role="status" className="py-2 text-sm">
            {m.book_reader_try_empty({}, o)}
          </p>
        ) : null}
      </div>
    </div>
  );
}
