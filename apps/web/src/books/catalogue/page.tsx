import { BookInterests } from '../../feeds/book-discovery';
import type { SiteZone } from '../../zones/site-entry';
import { BooksZoneBar } from './zone-bar';
import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, BookCopy, BookOpen, LibraryBig } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import { locales, type Locale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { PageHeading } from '../../shell/page-heading';
import { BookSample, useCatalogueLinks } from './book-sample';
import { useBookLookup, type BookLookup } from './isbn-intake-view';
import { catalogueIsbn } from './isbn-intake';
import { bookDiscoveryHref } from '../../search/search-params';
import type { BookCatalogueChoice } from './model';
import { BookShelfLink, bookLinkClass } from './shelf-link';

const bookKinds = {
  'schema:Book': { label: m.work_franchise_kind_book, hint: m.books_catalogue_work_hint, Icon: BookOpen },
  'schema:BookSeries': {
    label: m.work_franchise_kind_book_series,
    hint: m.books_catalogue_series_hint,
    Icon: LibraryBig,
  },
  'bf:Instance': { label: m.content_edition_heading, hint: m.books_catalogue_edition_hint, Icon: BookCopy },
};

type NamedChoice = BookCatalogueChoice & { label: string };

/** Submit the exact released Type to Search's canonical route; Search admits the query. */
function BookSearch({
  locale,
  choices,
  guest,
  sample,
  ...lookup
}: { locale: Locale; choices: readonly NamedChoice[]; guest: boolean; sample: boolean } & BookLookup) {
  const queryId = useId();
  const typeId = useId();
  const options = { locale };
  const queryField = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState(choices[0]?.type);
  const selectedLabel = choices.find((choice) => choice.type === kind)?.label;
  const [draftKind, setDraftKind] = useState<'empty' | 'title' | 'isbn'>(lookup.initialIsbn ? 'isbn' : 'empty');
  const { query, edit, submit, results } = useBookLookup({ ...lookup, locale, guest, titles: !!kind });
  const onDraftChange = useCallback(
    (draft: string, input: HTMLInputElement | null) => {
      setDraftKind(lookup.readIsbn && catalogueIsbn(draft) !== undefined ? 'isbn' : draft.trim() ? 'title' : 'empty');
      edit(input ? draft : null);
    },
    [lookup.readIsbn, edit],
  );
  const isbnOnly = !kind || draftKind === 'isbn';
  const scopeLabel = isbnOnly
    ? 'ISBN'
    : kind === 'schema:BookSeries'
      ? m.manga_reader_series({}, options)
      : selectedLabel!;
  const label = !kind
    ? m.books_catalogue_isbn({}, options)
    : lookup.readIsbn
      ? m.books_catalogue_query({}, options)
      : m.book_curate_search({}, options);
  const inHeader = useRegisterHeaderSearchPreset(
    useMemo(
      () => ({
        list: {
          label: isbnOnly ? label : m.book_curate_search({}, { locale }),
          scopeLabel,
          query,
          compactPlaceholder: label,
          spellCheck: false,
          conditions: isbnOnly
            ? []
            : choices
                .filter((choice) => choice.type !== kind)
                .map((choice) => ({
                  id: choice.type,
                  label: choice.label,
                  active: false,
                  onSelect: () => setKind(choice.type),
                })),
          onDraftChange,
          onSubmit(text: string) {
            if (submit(text)) return;
            const field = queryField.current;
            if (!field) return;
            field.value = text;
            field.form?.requestSubmit();
          },
        },
      }),
      [locale, label, scopeLabel, choices, kind, isbnOnly, query, submit, onDraftChange],
    ),
  );
  useLayoutEffect(() => {
    if (!inHeader && queryField.current) queryField.current.value = query;
  }, [inHeader, query]);
  return (
    <>
      <form
        action={`/${locale}/search`}
        method="get"
        data-slot="book-catalogue-search"
        onSubmit={(event) => {
          if (!event.currentTarget.hidden && submit(queryField.current?.value.trim() ?? '')) event.preventDefault();
        }}
        hidden={inHeader}
        className={
          inHeader
            ? undefined
            : 'col-span-full grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,12rem)_auto] sm:gap-3'
        }
      >
        {inHeader ? (
          <>
            <input type="hidden" name="q" ref={queryField} />
            <input type="hidden" name="type" value={kind} />
          </>
        ) : (
          <>
            <Field className="col-span-2 min-w-0 gap-1 sm:col-span-1">
              <FieldLabel htmlFor={queryId}>{label}</FieldLabel>
              <Input
                id={queryId}
                name="q"
                type="search"
                ref={queryField}
                defaultValue={query}
                onChange={(event) => onDraftChange(event.currentTarget.value, event.currentTarget)}
              />
            </Field>
            {kind && (
              <Field className="min-w-0 gap-1">
                <FieldLabel htmlFor={typeId}>{m.books_catalogue_kind({}, options)}</FieldLabel>
                <Select
                  name="type"
                  value={kind}
                  onValueChange={(value) => {
                    if (value) setKind(value);
                  }}
                  items={choices.map((choice) => ({
                    value: choice.type,
                    label: <span lang={choice.language ?? undefined}>{choice.label}</span>,
                  }))}
                >
                  <SelectTrigger id={typeId} className="ui-touch-target w-full min-w-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {choices.map((choice) => (
                        <SelectItem key={choice.type} value={choice.type}>
                          <span lang={choice.language ?? undefined}>{choice.label}</span>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            )}

            <Button className="ui-control min-w-0" type="submit">
              {m.nav_search({}, options)}
            </Button>
          </>
        )}
      </form>
      {results}
      {sample && kind === 'schema:Book' && !lookup.initialIsbn && (
        <BookSample
          locale={locale}
          label={selectedLabel!}
          visible={draftKind === 'empty' && !query.trim() && !results}
        />
      )}
    </>
  );
}

function TypeRow({ locale, choice }: { locale: string; choice: NamedChoice }) {
  const options = { locale: locale as never };
  const { Icon, hint } = bookKinds[choice.type];
  const label = (
    <bdi className="block first-letter:uppercase" lang={choice.language ?? undefined}>
      {choice.label}
    </bdi>
  );
  return (
    <li
      className="relative grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 py-4 sm:gap-x-4"
      data-book-type={choice.type}
    >
      <span className="row-span-2 grid size-10 place-items-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-5" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <h2 className="min-w-0 font-semibold wrap-anywhere">
        {choice.state === 'ready' ? (
          <a
            className="group flex items-center hover:underline justify-between gap-3 after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
            href={bookDiscoveryHref(locale, choice.type)}
          >
            {label}
            <span className="flex shrink-0 items-center text-muted-foreground">
              <ChevronRight className="size-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
              <span className="sr-only"> — {m.library_browse({}, options)}</span>
            </span>
          </a>
        ) : (
          label
        )}
      </h2>
      <div className="col-start-2 mt-0.5 min-w-0">
        {choice.state === 'ready' ? (
          <p className="text-sm text-muted-foreground">{hint({}, options)}</p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {choice.state === 'missing'
              ? m.books_catalogue_missing({}, options)
              : m.books_catalogue_unavailable({}, options)}
          </p>
        )}
      </div>
    </li>
  );
}

export function BookCataloguePage({
  locale,
  choices,
  host,
  catalogue = false,
  ...lookup
}: {
  locale: string;
  choices: readonly BookCatalogueChoice[];
  host?: SiteZone;
  catalogue?: boolean;
} & BookLookup) {
  const options = { locale: locale as never };
  const session = useSession();
  const navigation = useCatalogueLinks('browse-by-type');
  const named = choices.map((choice): NamedChoice =>
    choice.label && choice.label !== choice.type
      ? { ...choice, label: choice.label }
      : { ...choice, label: bookKinds[choice.type].label({}, options), language: locale },
  );
  const ready = named.filter((choice) => choice.state === 'ready');
  const searchLocale = locales.find((candidate) => candidate === locale);
  const builtin = host?.kind === 'builtin' && ready.some(({ type }) => type === 'schema:Book');
  const discover = builtin && !catalogue && !lookup.initialIsbn;
  return (
    <section className="@container/catalogue mx-auto min-w-0 max-w-5xl space-y-3" data-slot="book-catalogue">
      <PageHeading className="text-2xl sm:text-3xl">{m.rw_home_books({}, options)}</PageHeading>
      {host?.kind === 'unavailable' && (
        <div role="status" className="space-y-2">
          <p>{m.zone_unavailable_message({}, options)}</p>
          <a href={lookup.router?.state.location.publicHref ?? `/${locale}/books`} className={bookLinkClass}>
            {m.library_follow_retry({}, options)}
          </a>
        </div>
      )}
      {host?.kind === 'zone' && (
        <a href={`/${locale}/zones/${host.id}`} className={bookLinkClass}>
          {m.books_discovery_return({}, options)}
        </a>
      )}
      {builtin && <BooksZoneBar builtin catalogue={!discover} />}
      <div className="grid min-w-0 items-start gap-3 @min-[42rem]/catalogue:has-[[data-slot=book-catalogue-sample]]:grid-cols-[minmax(0,1.7fr)_minmax(16rem,1fr)] @min-[42rem]/catalogue:gap-x-8">
        {searchLocale && (ready.length > 0 || lookup.readIsbn) && (
          <BookSearch
            key={JSON.stringify([ready.map(({ type }) => type), lookup.initialIsbn])}
            locale={searchLocale}
            choices={ready}
            sample={!discover}
            guest={session.state === 'signed-out'}
            {...lookup}
          />
        )}
        {discover && <BookInterests />}
        {named.length > 0 && (!discover || ready.length !== named.length) && (
          <ul
            {...navigation}
            id="book-catalogue-types"
            className="min-w-0 scroll-mt-20 divide-y border-y"
            data-slot="book-catalogue-types"
            aria-label={m.books_catalogue_title({}, options)}
          >
            {named.map((choice) => (
              <TypeRow key={choice.type} locale={locale} choice={choice} />
            ))}
          </ul>
        )}
      </div>
      {choices.some((choice) => choice.state === 'unavailable') && (
        <a className={bookLinkClass} href={`/${locale}/books`}>
          {m.books_catalogue_retry({}, options)}
        </a>
      )}
      {named.length > 0 && !discover && (!builtin || session.state === 'signed-in') && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 pt-1" data-slot="book-catalogue-personal">
          {session.state !== 'signed-in' ? (
            <a
              href={`/${locale}/library`}
              className="ui-touch-target inline-flex items-center gap-2 text-sm font-medium hover:underline"
            >
              <LibraryBig aria-hidden="true" className="size-4" />
              {session.state === 'signed-out' ? m.library_sign_in({}, options) : m.library_shelf_private({}, options)}
              <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
            </a>
          ) : (
            <>
              <h2 className="text-sm font-medium">{m.library_shelf_private({}, options)}</h2>
              <ul className="flex min-w-0 flex-wrap items-center gap-y-1">
                {ready.map((choice) => (
                  <li key={choice.type} className="min-w-0 max-w-full">
                    <BookShelfLink
                      locale={locale}
                      type={choice.type}
                      label={choice.label}
                      language={choice.language ?? null}
                    />
                  </li>
                ))}
                <li className="min-w-0">
                  <a className={bookLinkClass} href={`/${locale}/library/continue`}>
                    <span className="underline underline-offset-4">{m.library_continue({}, options)}</span>
                  </a>
                </li>
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
