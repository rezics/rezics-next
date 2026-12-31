import { BookInterests } from '../../feeds/book-discovery';
import type { SiteZone } from '../../zones/site-entry';
import { BooksZoneBar } from './zone-bar';
import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import { lazy, Suspense, useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { ClientOnly, type AnyRouter } from '@tanstack/react-router';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { ChevronRight, BookCopy, BookOpen, LibraryBig } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import { locales, type Locale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { CatalogueScope } from '../../search/catalogue-scope';
import { PageHeading } from '../../shell/page-heading';
import { bookCatalogueHref, bookCatalogueRequest, bookTypeHref } from './address';
import { useBookLookup, type BookLookup } from './isbn-intake-view';
import { catalogueIsbn } from './isbn-intake';
import { discoverySearchParams, type SearchLoaderDeps } from '../../search/search-params';
import type { BookCatalogueChoice } from './model';
import { BookShelfLink, bookLinkClass } from './shelf-link';

const CatalogueResults = lazy(async () => ({ default: (await import('../../search/search-visit')).CatalogueResults }));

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
  request,
  ...lookup
}: {
  locale: Locale;
  choices: readonly NamedChoice[];
  guest: boolean;
  request: SearchLoaderDeps | undefined;
} & BookLookup) {
  const queryId = useId();
  const typeId = useId();
  const options = { locale };
  const queryField = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState(choices.find((choice) => choice.type === request?.type)?.type ?? choices[0]?.type);
  const fields = useMemo(
    () => (request ? [...discoverySearchParams({ ...request, type: undefined, cursor: undefined })] : []),
    [request],
  );
  const fixedType = fields.some(([key]) => key !== 'language');
  const selectable = fixedType ? choices.filter((choice) => choice.type === kind) : choices;
  const selectedLabel = choices.find((choice) => choice.type === kind)?.label;
  const [isbnDraft, setIsbnDraft] = useState(!!lookup.initialIsbn);
  const { query, edit, submit, results } = useBookLookup({ ...lookup, locale, guest, titles: !!kind });
  const onDraftChange = useCallback(
    (draft: string, input: HTMLInputElement | null) => {
      setIsbnDraft(!!lookup.readIsbn && catalogueIsbn(draft) !== undefined);
      edit(input ? draft : null);
    },
    [lookup.readIsbn, edit],
  );
  const isbnOnly = !kind || isbnDraft;
  // Empty catalogue submissions open Search with the applied filters. Clearing an ISBN stays in Books.
  const handledByLookup = useCallback((text: string) => (!request || !!text) && submit(text), [request, submit]);
  const catalogue = request && !isbnOnly ? (kind === request.type ? true : ('draft' as const)) : false;
  const scopeLabel = isbnOnly
    ? 'ISBN'
    : !request && kind === 'schema:BookSeries'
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
          catalogue,
          compactPlaceholder: catalogue ? `${scopeLabel} · ${label}` : label,
          spellCheck: false,
          conditions:
            isbnOnly || fixedType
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
            if (handledByLookup(text)) return;
            const field = queryField.current;
            if (!field) return;
            field.value = text;
            field.form?.requestSubmit();
          },
        },
      }),
      [locale, label, scopeLabel, choices, kind, isbnOnly, fixedType, catalogue, query, handledByLookup, onDraftChange],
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
          if (!event.currentTarget.hidden && handledByLookup(queryField.current?.value.trim() ?? ''))
            event.preventDefault();
        }}
        hidden={inHeader}
        className={
          inHeader
            ? undefined
            : 'col-span-full grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,12rem)_auto] sm:gap-3'
        }
      >
        {fields.map(([key, value], index) => (
          <input key={index} type="hidden" name={key} value={value} />
        ))}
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
                  items={selectable.map((choice) => ({
                    value: choice.type,
                    label: <span lang={choice.language ?? undefined}>{choice.label}</span>,
                  }))}
                >
                  <SelectTrigger id={typeId} className="ui-touch-target w-full min-w-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {selectable.map((choice) => (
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
    </>
  );
}

function TypeLink({
  locale,
  choice,
  request,
}: {
  locale: string;
  choice: NamedChoice;
  request?: SearchLoaderDeps | undefined;
}) {
  const options = { locale: locale as never };
  const { Icon, hint } = bookKinds[choice.type];
  const label = (
    <bdi className="min-w-0 wrap-anywhere first-letter:uppercase" lang={choice.language ?? undefined}>
      {choice.label}
    </bdi>
  );
  return (
    <li className="min-w-0 max-w-full" data-book-type={choice.type}>
      {choice.state === 'ready' ? (
        <a
          className="ui-touch-target inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
          href={bookTypeHref(locale, choice.type, request)}
          aria-current={choice.type === request?.type ? 'page' : undefined}
          title={hint({}, options)}
        >
          <Icon className="size-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
          {label}
          <span className="sr-only"> — {hint({}, options)}</span>
        </a>
      ) : (
        <div className="px-3 text-sm text-muted-foreground">
          {label}
          <p className="text-xs">
            {choice.state === 'missing'
              ? m.books_catalogue_missing({}, options)
              : m.books_catalogue_unavailable({}, options)}
          </p>
        </div>
      )}
    </li>
  );
}

function CatalogueTypes({
  locale,
  choices,
  request,
  router,
  compact,
}: {
  locale: string;
  choices: NamedChoice[];
  request: SearchLoaderDeps | undefined;
  router: AnyRouter | undefined;
  compact?: boolean;
}) {
  const options = { locale: locale as never };
  const current = compact && choices.find((choice) => choice.type === request?.type && choice.state === 'ready');
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const visit = router?.state.location.publicHref;
  useLayoutEffect(() => {
    const owner = trigger.current ?? list.current;
    if (!router || !owner) return;
    // A closed scope menu restores its trigger only for a still-admitted destination.
    restoreHistoryReturnFocus(router, 'browse-by-type', owner, undefined, (key) => {
      if (trigger.current)
        return choices.some((choice) => choice.state === 'ready' && bookTypeHref(locale, choice.type, request) === key)
          ? trigger.current
          : undefined;
      return Array.from(list.current?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? []).find(
        (link) => link.getAttribute('href') === key,
      );
    });
  }, [router, visit, choices, locale, request]);
  function navigate(event: MouseEvent<HTMLUListElement>) {
    const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
    const href = link && link.getAttribute('href');
    if (
      !router ||
      !link ||
      !href ||
      !rememberHistoryReturnFocus(router, 'browse-by-type', event, undefined, { link, key: href })
    )
      return;
    event.preventDefault();
    void router.navigate({ href });
  }
  const title = m.books_catalogue_title({}, options);
  const links = (
    <ul
      ref={list}
      onClick={navigate}
      id="book-catalogue-types"
      className={current ? 'grid min-w-0 gap-1' : 'flex min-w-0 scroll-mt-20 flex-wrap items-center gap-1'}
      data-slot="book-catalogue-types"
      aria-label={title}
    >
      {choices.map((choice) => (
        <TypeLink key={choice.type} locale={locale} choice={choice} request={request} />
      ))}
    </ul>
  );
  return current ? (
    <CatalogueScope
      title={title}
      triggerRef={trigger}
      navigationAddress={visit}
      label={<span lang={current.language ?? undefined}>{current.label}</span>}
    >
      {links}
    </CatalogueScope>
  ) : (
    links
  );
}

export function BookCataloguePage({
  locale,
  choices,
  host,
  search,
  ...lookup
}: {
  locale: string;
  choices: readonly BookCatalogueChoice[];
  host?: SiteZone;
  search?: Record<string, unknown>;
} & BookLookup) {
  const options = { locale: locale as never };
  const session = useSession();
  const named = choices.map((choice): NamedChoice =>
    choice.label && choice.label !== choice.type
      ? { ...choice, label: choice.label }
      : { ...choice, label: bookKinds[choice.type].label({}, options), language: locale },
  );
  const ready = named.filter((choice) => choice.state === 'ready');
  const searchLocale = locales.find((candidate) => candidate === locale);
  const builtin = host?.kind === 'builtin' && ready.some(({ type }) => type === 'schema:Book');
  const catalogue = host?.kind === 'builtin' && search?.view === 'catalogue' && !lookup.initialIsbn;
  const discover = builtin && !catalogue && !lookup.initialIsbn;
  const readLocation = (input: Record<string, unknown>) => bookCatalogueRequest(input, choices);
  const request = catalogue ? readLocation(search) : undefined;
  const unavailable = choices.some(
    (choice) => choice.type === (search?.type ?? 'schema:Book') && choice.state !== 'ready',
  );
  const typeProps = { locale, choices: named, request, router: lookup.router };
  const types = named.length > 0 && (!discover || ready.length !== named.length) && <CatalogueTypes {...typeProps} />;
  return (
    <section className="mx-auto min-w-0 max-w-[65rem] space-y-3" data-slot="book-catalogue">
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
      <div className="grid min-w-0 items-start gap-3 has-[>form[hidden]:only-child]:hidden">
        {searchLocale && (ready.length > 0 || lookup.readIsbn) && (
          <BookSearch
            key={JSON.stringify([
              ready.map(({ type }) => type),
              lookup.initialIsbn,
              request?.type,
              request && lookup.router?.state.location.state.__TSR_key,
            ])}
            locale={searchLocale}
            choices={ready}
            request={request}
            guest={session.state === 'signed-out'}
            {...lookup}
          />
        )}
        {discover && <BookInterests />}
        {(!request || !lookup.router) && types}
      </div>
      {catalogue && !request && !unavailable && ready.length > 0 && (
        <div role="status" className="space-y-2">
          <p>{m.search_input_recovery_title({}, options)}</p>
          <a href={bookTypeHref(locale, ready[0]!.type)} className={bookLinkClass}>
            {m.search_input_restart_request({}, options)}
          </a>
        </div>
      )}
      {request && lookup.router && (
        <ClientOnly fallback={types}>
          <Suspense fallback={types}>
            <CatalogueResults
              request={request}
              readLocation={readLocation}
              hrefForState={(state) => bookCatalogueHref(locale, state, choices)}
              heading={<CatalogueTypes {...typeProps} compact />}
            />
          </Suspense>
        </ClientOnly>
      )}
      {choices.some((choice) => choice.state === 'unavailable') && (
        <a className={bookLinkClass} href={lookup.router?.state.location.publicHref ?? `/${locale}/books`}>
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
