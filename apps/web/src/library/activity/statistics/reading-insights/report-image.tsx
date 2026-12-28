import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type MouseEvent } from 'react';
import { DownloadIcon, ExternalLinkIcon, ImageIcon } from 'lucide-react';
import {
  readingReportImage,
  readingReportImageSize,
  type ReadingReportImageData,
  type ReadingReportImageFields,
  type ReadingReportImageLabels,
  type ReadingReview,
} from '@rezics/client/reading-report';
import { identityPeers } from '@rezics/ui/short-identifier';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { CataloguePageNavigation } from '../../../../search/catalogue-page-navigation';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { clickDownloadLink, rasterizePoster } from '../../../../shell/local-download';
import { languageName } from '../../../../subject/language';
import { subjectHref } from '../../../../subject/subject-href';

type Report = ReadingReportImageData & { current: () => boolean };

type BookReview = {
  entries: ReadingReview['entries'];
  excluded: ReadonlySet<string>;
  onChange: (ids: ReadonlySet<string>) => void;
};

export function ReportImage({ review, ...report }: Report & { review?: BookReview | undefined }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const visible = open && report.current();
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className="ui-control"
        aria-haspopup="dialog"
        onClick={() => setOpen(report.current())}
      >
        <ImageIcon data-icon="inline-start" />
        {m.library_book_image_open()}
      </Button>
      <ResponsiveDialog
        open={visible}
        onOpenChange={setOpen}
        title={m.library_book_image_dialog()}
        description={m.library_book_image_private()}
        closeLabel={m.library_destination_close()}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-3xl"
      >
        {visible && <ImageEditor report={report} review={review} />}
      </ResponsiveDialog>
    </>
  );
}

/** Only a choice made in this open dialog can authorize a preview of that exact scope.
 * The owner returns the same exclusion set together with the recomputed amounts. */
function ImageEditor({ report, review }: { report: Report; review: BookReview | undefined }) {
  const [choice, accept] = useState<Pick<BookReview, 'entries' | 'excluded'> & { revision: number }>();
  const { year, month, filtered, books, pages, seconds, streak, breakdown } = report;
  const confirmed = review && choice?.entries === review.entries && choice.excluded === review.excluded;
  const selected = confirmed ? review.entries.length - review.excluded.size : 0;
  const scope = JSON.stringify([
    choice?.revision,
    getLocale(),
    year,
    month,
    filtered,
    books,
    pages,
    seconds,
    streak,
    breakdown?.title,
    breakdown?.rows.slice(0, 3),
  ]);
  return (
    <div className="@container/image">
      <div className="grid min-w-0 items-start gap-4 @min-[34rem]/image:grid-cols-2">
        {review && (
          <BookChoices
            entries={review.entries}
            current={report.current}
            excluded={confirmed ? review.excluded : undefined}
            selected={selected}
            change={(excluded) => {
              if (!report.current()) return;
              accept({ entries: review.entries, excluded, revision: (choice?.revision ?? 0) + 1 });
              review.onChange(excluded);
            }}
          />
        )}
        {review && selected < 1 ? (
          <p role="status" className="text-sm text-muted-foreground">
            {review.entries.length ? m.library_book_image_require_book() : m.library_book_image_no_books()}
          </p>
        ) : (
          <ImageChoices key={scope} report={report} />
        )}
      </div>
    </div>
  );
}

const pageSize = 4;

/** Compare visible details across pages. A review key cannot serve as a public edition reference. */
function describeBooks(entries: BookReview['entries'], locale: string) {
  const namesakes = identityPeers(
    entries,
    (item) => item.id,
    (item) => [item.label],
  );
  const languages = new Map<string, string>();
  const rows = entries.map(({ id, label, editionCaption, lastFinish }, index) => {
    const edition = editionCaption?.edition;
    const details: string[] = [];
    if (editionCaption) {
      if (edition?.label && edition.label !== label) details.push(edition.label);
      for (const code of editionCaption.language) {
        const name = languages.get(code) ?? languageName(code, locale) ?? code;
        languages.set(code, name);
        details.push(name);
      }
      if (editionCaption.publishedYear !== null) details.push(String(editionCaption.publishedYear));
    }
    if (lastFinish && namesakes.has(id)) details.push(m.library_book_image_last_finish({ date: lastFinish }));
    return { id, label, edition, details, number: index + 1 };
  });
  const ties = identityPeers(
    rows.filter((row) => namesakes.has(row.id)),
    (row) => row.id,
    (row) => [row.label, Boolean(row.edition), row.details.join(' · ')],
  );
  return { rows, ties };
}

function BookChoices({
  entries,
  current,
  excluded,
  selected,
  change,
}: {
  entries: BookReview['entries'];
  current: Report['current'];
  excluded: BookReview['excluded'] | undefined;
  selected: number;
  change: BookReview['onChange'];
}) {
  const [position, go] = useState(1);
  const pages = Math.ceil(entries.length / pageSize);
  const page = Math.min(position, pages);
  const list = useId();
  const locale = getLocale();
  const { rows, ties } = useMemo(() => describeBooks(entries, locale), [entries, locale]);
  const visible = rows.slice((page - 1) * pageSize, page * pageSize);
  const excludeAll = () => new Set(entries.map((entry) => entry.id));
  const guardEdition = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!current()) event.preventDefault();
  };
  if (!entries.length) return null;
  return (
    <fieldset className="min-w-0 border-b pb-2 text-sm">
      <legend className="font-semibold">{m.library_book_image_pick()}</legend>
      <p className="mt-1 text-muted-foreground">{m.library_book_image_book_help()}</p>
      {ties.size > 0 && <p className="mt-1 font-medium">{m.library_book_image_same_details()}</p>}
      <div className="flex flex-wrap gap-x-3">
        <Button type="button" variant="link" className="ui-control px-0" onClick={() => change(new Set())}>
          {m.library_book_image_all()}
        </Button>
        <Button type="button" variant="link" className="ui-control px-0" onClick={() => change(excludeAll())}>
          {m.library_selection_clear()}
        </Button>
      </div>
      <p role="status" className="font-medium tabular-nums">
        {m.library_book_image_selected({ count: selected, total: entries.length })}
      </p>
      <ul className="divide-y">
        {visible.map(({ id, label, edition, details, number }) => (
          <li key={id} className="flex min-w-0 items-center gap-2">
            <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 py-1.5">
              <Checkbox
                checked={excluded !== undefined && !excluded.has(id)}
                onCheckedChange={(checked) => {
                  const next = excluded ? new Set(excluded) : excludeAll();
                  if (checked) next.delete(id);
                  else next.add(id);
                  change(next);
                }}
              />
              <span id={`${list}-book-${number}`} className="min-w-0 wrap-anywhere">
                <bdi>{label}</bdi>
                {ties.has(id) && <span className="ms-2 text-muted-foreground">{m.gapnewcomer_entry({ number })}</span>}
                {details.length > 0 && (
                  <span className="block text-muted-foreground">
                    {details.map((detail, index) => (
                      <span key={index}>
                        {index > 0 && ' · '}
                        <bdi>{detail}</bdi>
                      </span>
                    ))}
                  </span>
                )}
              </span>
            </label>
            {edition && (
              <a
                className="ui-control inline-flex max-w-[36%] items-center gap-1 text-destination underline underline-offset-4"
                href={subjectHref(edition, locale).href}
                aria-describedby={`${list}-book-${number}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={guardEdition}
                onAuxClick={guardEdition}
              >
                <span className="min-w-0 wrap-anywhere">{m.library_entry_reading_open_edition()}</span>
                <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0" />
                <span className="sr-only">{m.books_catalogue_new_tab()}</span>
              </a>
            )}
          </li>
        ))}
      </ul>
      <CataloguePageNavigation
        page={page}
        pages={pages}
        onPageChange={go}
        labels={{
          navigation: m.library_book_image_pick(),
          previous: m.library_label_previous_page(),
          next: m.library_next_page(),
          page: (n) => String(n),
        }}
      />
    </fieldset>
  );
}

function ImageChoices({ report }: { report: Report }) {
  const [fields, select] = useState<ReadingReportImageFields>({ books: true });
  const labels = {
    title: m.library_book_image_title(),
    filtered: m.library_book_image_filtered(),
    books: m.library_book_image_books(),
    pages: m.library_book_image_pages(),
    seconds: m.library_book_image_seconds(),
    streak: m.library_book_image_streak(),
  };
  const choices: [keyof ReadingReportImageFields, string][] = [['books', labels.books]];
  if (report.pages !== null) choices.push(['pages', labels.pages]);
  if (report.seconds !== null) choices.push(['seconds', labels.seconds]);
  if (report.streak !== null) choices.push(['streak', labels.streak]);
  if (report.breakdown?.rows.length) {
    choices.push(['breakdown', m.library_book_image_breakdown({ name: report.breakdown.title })]);
  }
  const selection = choices
    .filter(([field]) => fields[field])
    .map(([field]) => field)
    .join(',');
  return (
    <>
      <fieldset className="min-w-0">
        <legend className="text-sm font-semibold">{m.library_book_image_include()}</legend>
        <div className="mt-1 flex flex-wrap gap-x-4 @min-[34rem]/image:flex-col">
          {choices.map(([field, label]) => (
            <label key={field} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={fields[field] === true}
                onCheckedChange={(checked) => select((before) => ({ ...before, [field]: checked }))}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="min-w-0 @min-[34rem]/image:col-start-2 @min-[34rem]/image:row-span-2 @min-[34rem]/image:row-start-1">
        {selection ? (
          <ImagePreview key={selection} report={report} fields={fields} labels={labels} />
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {m.library_book_image_choose()}
          </p>
        )}
      </div>
    </>
  );
}

/** A changed selection unmounts the previous download before rendering its replacement. */
function ImagePreview({
  report,
  fields,
  labels,
}: {
  report: Report;
  fields: ReadingReportImageFields;
  labels: ReadingReportImageLabels;
}) {
  const [preview, show] = useState<{ url: string; alt: string; loaded: boolean } | 'failed'>();
  const [attempt, retry] = useState(0);
  const current = useEffectEvent(report.current);
  const project = useEffectEvent(() => readingReportImage(report, fields, labels));

  useEffect(() => {
    const controller = new AbortController();
    const active = () => !controller.signal.aborted && current();
    let url: string | undefined;
    async function draw() {
      if (!active()) return;
      const { svg, alt } = project();
      const png = await rasterizePoster(
        new Blob([svg], { type: 'image/svg+xml' }),
        controller.signal,
        readingReportImageSize,
        4 * 1024 * 1024,
      );
      if (!active()) return;
      url = URL.createObjectURL(png);
      show({ url, alt, loaded: false });
    }
    void draw().catch(() => {
      if (active()) show('failed');
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [attempt]);

  if (!report.current()) return null;
  if (preview === 'failed') {
    return (
      <div className="space-y-2">
        <p role="alert">{m.book_share_unavailable()}</p>
        <Button
          variant="outline"
          type="button"
          className="ui-control"
          onClick={() => {
            show(undefined);
            retry(attempt + 1);
          }}
        >
          {m.library_collections_retry()}
        </Button>
      </div>
    );
  }
  const month = report.month === null ? '' : '-' + String(report.month).padStart(2, '0');
  return (
    <div className="grid justify-items-center gap-3">
      {preview ? (
        <img
          src={preview.url}
          alt={preview.alt}
          {...readingReportImageSize}
          className="max-h-[45dvh] w-auto max-w-full rounded-sm object-contain"
          onLoad={() => show({ ...preview, loaded: true })}
          onError={() => show('failed')}
        />
      ) : (
        <p role="status">{m.book_share_pending()}</p>
      )}
      <Button
        type="button"
        className="ui-control"
        disabled={!preview?.loaded}
        onClick={() => {
          if (preview?.loaded && report.current()) clickDownloadLink(preview.url, `REZICS-${report.year}${month}.png`);
        }}
      >
        <DownloadIcon data-icon="inline-start" />
        {m.book_share_save()}
      </Button>
    </div>
  );
}
