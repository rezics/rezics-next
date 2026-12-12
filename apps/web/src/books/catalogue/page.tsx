import { useId } from 'react';
import { ArrowUpRight, BookCopy, BookOpen, LibraryBig } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { cn } from '@rezics/ui/utils';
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

const browseClass = cn(
  buttonVariants({ variant: 'outline' }),
  'h-auto min-h-11 max-w-full shrink justify-center whitespace-normal [overflow-wrap:anywhere] sm:min-h-7',
);

/** Submit the exact released Type to Search's canonical route; Search admits the query. */
function BookSearch({ locale, choices }: { locale: string; choices: readonly NamedChoice[] }) {
  const queryId = useId();
  const typeId = useId();
  const options = { locale: locale as never };
  return (
    <form
      action={`/${locale}/search`}
      method="get"
      target="_blank"
      rel="noopener"
      data-slot="book-catalogue-search"
      className="flex min-w-0 flex-col flex-wrap gap-3 sm:flex-row sm:items-end"
    >
      <Field className="min-w-0 sm:flex-1 sm:basis-60">
        <FieldLabel htmlFor={queryId}>{m.search_heading({}, options)}</FieldLabel>
        <Input id={queryId} name="q" type="search" />
      </Field>
      <Field className="min-w-0 sm:basis-44">
        <FieldLabel htmlFor={typeId}>{m.books_catalogue_kind({}, options)}</FieldLabel>
        <Select
          name="type"
          defaultValue={choices[0]!.type}
          items={choices.map((choice) => ({
            value: choice.type,
            label: <span lang={choice.language ?? undefined}>{choice.label}</span>,
          }))}
        >
          <SelectTrigger id={typeId} className="w-full">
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
      <Button className="h-auto min-h-11 w-full min-w-0 whitespace-normal sm:min-h-7 sm:w-auto" type="submit">
        {m.nav_search({}, options)}
        <span className="sr-only"> — {m.books_catalogue_new_tab({}, options)}</span>
      </Button>
    </form>
  );
}

function TypeRow({ locale, choice }: { locale: string; choice: NamedChoice }) {
  const options = { locale: locale as never };
  const { Icon } = bookKinds[choice.type];
  return (
    <li
      className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:gap-x-4"
      data-book-type={choice.type}
    >
      <span className="row-span-2 grid size-10 place-items-center rounded-lg bg-muted text-muted-foreground sm:row-span-1">
        <Icon className="size-5" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <div className="min-w-0 space-y-1">
        <h2
          className="text-lg font-semibold tracking-tight [overflow-wrap:anywhere]"
          lang={choice.language ?? undefined}
        >
          {choice.label}
        </h2>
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
      {choice.state === 'ready' ? (
        <a
          className={cn(browseClass, 'col-start-2 justify-self-start sm:col-start-3')}
          href={bookDiscoveryHref(locale, choice.type)}
          target="_blank"
          rel="noopener"
        >
          {m.books_catalogue_browse({}, options)} <ArrowUpRight aria-hidden="true" />
          <span className="sr-only">
            <bdi lang={choice.language ?? undefined}>{choice.label}</bdi> — {m.books_catalogue_new_tab({}, options)}
          </span>
        </a>
      ) : null}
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
    <section className="mx-auto min-w-0 max-w-3xl space-y-5" data-slot="book-catalogue">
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
            <li key={choice.type} className="min-w-0">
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
              {m.library_continue({}, options)}
              <span className="sr-only"> — {m.books_catalogue_new_tab({}, options)}</span>
            </a>
          </li>
        </ul>
      </div>
    </section>
  );
}
