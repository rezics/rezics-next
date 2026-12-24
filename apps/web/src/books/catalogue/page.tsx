import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import { useId, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, BookCopy, BookOpen, LibraryBig } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { BookIsbnIntake } from './isbn-intake-view';
import type { ReadBookIsbn } from './isbn-intake';
import { bookDiscoveryHref, type BookCatalogueChoice } from './model';
import { BookShelfLink, bookLinkClass } from './shelf-link';

const bookKinds = {
  'schema:Book': { label: m.work_franchise_kind_book, Icon: BookOpen },
  'schema:BookSeries': { label: m.work_franchise_kind_book_series, Icon: LibraryBig },
  'bf:Instance': { label: m.library_copy_edition, Icon: BookCopy },
};

type NamedChoice = BookCatalogueChoice & { label: string };

/** Submit the exact released Type to Search's canonical route; Search admits the query. */
function BookSearch({ locale, choices }: { locale: string; choices: readonly NamedChoice[] }) {
  const queryId = useId();
  const typeId = useId();
  const options = { locale: locale as never };
  const queryField = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState(choices[0]!.type);
  const selectedLabel = choices.find((choice) => choice.type === kind)!.label;
  const scopeLabel = kind === 'schema:BookSeries' ? m.manga_reader_series({}, options) : selectedLabel;
  const label = m.book_curate_search({}, options);
  const newTab = m.books_catalogue_new_tab({}, options);
  const inHeader = useRegisterHeaderSearchPreset(
    useMemo(
      () => ({
        list: {
          label: `${label} · ${selectedLabel} · ${newTab}`,
          scopeLabel,
          query: '',
          onSubmit(query: string) {
            const field = queryField.current;
            if (!field) return;
            field.value = query;
            field.form?.requestSubmit();
          },
        },
      }),
      [label, selectedLabel, scopeLabel, newTab],
    ),
  );
  return (
    <form
      action={`/${locale}/search`}
      method="get"
      target="_blank"
      rel="noopener"
      data-slot="book-catalogue-search"
      className={
        inHeader
          ? 'grid min-w-0 grid-cols-2 items-center gap-3 sm:max-w-md'
          : 'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,12rem)_auto] sm:gap-3'
      }
    >
      {inHeader ? (
        <>
          <input type="hidden" name="q" ref={queryField} />
          <div className="min-w-0 text-sm wrap-anywhere">
            <p className="font-medium">{label}</p>
            <p className="text-muted-foreground">{newTab}</p>
          </div>
        </>
      ) : (
        <Field className="col-span-2 min-w-0 gap-1 sm:col-span-1">
          <FieldLabel htmlFor={queryId}>{label}</FieldLabel>
          <Input id={queryId} name="q" type="search" />
        </Field>
      )}
      <Field className="min-w-0 gap-1">
        <FieldLabel className={inHeader ? 'sr-only' : undefined} htmlFor={typeId}>
          {m.books_catalogue_kind({}, options)}
        </FieldLabel>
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
      {!inHeader && (
        <Button className="ui-control min-w-0" type="submit">
          {m.nav_search({}, options)}
          <span className="sr-only"> — {newTab}</span>
        </Button>
      )}
    </form>
  );
}

function TypeRow({ locale, choice }: { locale: string; choice: NamedChoice }) {
  const options = { locale: locale as never };
  const { Icon } = bookKinds[choice.type];
  const label = <bdi lang={choice.language ?? undefined}>{choice.label}</bdi>;
  return (
    <li
      className="relative grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 py-3 sm:gap-x-4"
      data-book-type={choice.type}
    >
      <span className="row-span-2 grid size-9 place-items-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-5" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <h2 className="min-w-0 font-semibold wrap-anywhere">
        {choice.state === 'ready' ? (
          <a
            className="group flex items-center justify-between gap-3 after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
            href={bookDiscoveryHref(locale, choice.type)}
            target="_blank"
            rel="noopener"
          >
            {label}
            <span className="flex max-w-[45%] shrink-0 items-center gap-1 text-sm font-medium group-hover:underline">
              {m.library_browse({}, options)} <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
              <span className="sr-only"> — {m.books_catalogue_new_tab({}, options)}</span>
            </span>
          </a>
        ) : (
          label
        )}
      </h2>
      <div className="col-start-2 mt-1 min-w-0 empty:hidden">
        {choice.state === 'ready' ? (
          choice.description ? (
            <p
              className="max-w-prose text-sm text-muted-foreground [overflow-wrap:anywhere]"
              lang={choice.descriptionLanguage ?? undefined}
            >
              {choice.description}
            </p>
          ) : null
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
  readIsbn,
}: {
  locale: string;
  choices: readonly BookCatalogueChoice[];
  readIsbn?: ReadBookIsbn;
}) {
  const options = { locale: locale as never };
  const named = choices.map((choice): NamedChoice =>
    choice.label && choice.label !== choice.type
      ? { ...choice, label: choice.label }
      : { ...choice, label: bookKinds[choice.type].label({}, options), language: locale },
  );
  const ready = named.filter((choice) => choice.state === 'ready');
  const isbnLocale = locales.find((candidate) => candidate === locale);
  return (
    <section className="mx-auto min-w-0 max-w-3xl space-y-3" data-slot="book-catalogue">
      <PageHeading>{m.books_catalogue_title({}, options)}</PageHeading>
      {ready.length > 0 && <BookSearch key={ready.map(({ type }) => type).join('|')} locale={locale} choices={ready} />}
      {readIsbn && isbnLocale && <BookIsbnIntake locale={isbnLocale} read={readIsbn} />}
      <ul className="min-w-0 divide-y border-y" data-slot="book-catalogue-types">
        {named.map((choice) => (
          <TypeRow key={choice.type} locale={locale} choice={choice} />
        ))}
      </ul>
      {choices.some((choice) => choice.state === 'unavailable') && (
        <a className={bookLinkClass} href={`/${locale}/books`}>
          {m.books_catalogue_retry({}, options)}
        </a>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1" data-slot="book-catalogue-personal">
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
            <a className={bookLinkClass} href={`/${locale}/library/continue`} target="_blank" rel="noopener">
              <span className="underline underline-offset-4">{m.library_continue({}, options)}</span>
              <span className="sr-only"> — {m.books_catalogue_new_tab({}, options)}</span>
            </a>
          </li>
        </ul>
      </div>
    </section>
  );
}
