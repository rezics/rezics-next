import type { PageClassification, PageFilter } from '@rezics/blog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Search } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import type { BlogSearch } from '../bridge';
import { ArticleFilters } from '../fields';

export function SearchControls({
  search,
  listing,
  policy,
}: {
  search: BlogSearch;
  listing: (search?: BlogSearch) => string;
  policy: PageClassification;
}) {
  const { query, month, language, kind, filters, descendants, match } = search;
  const classification: PageFilter = {
    ...(filters && { filters }),
    ...(descendants && { descendants }),
    ...(match && { match }),
  };
  const withFilters = (value: PageFilter) =>
    listing({
      ...(query && { query }),
      ...(month && { month }),
      ...(language && { language }),
      ...(kind && { kind }),
      ...value,
    });
  return (
    <div className="grid min-w-0 gap-2">
      <form
        role="search"
        aria-label={m.blog_reader_search()}
        method="get"
        action={listing()}
        className="flex min-w-0 flex-wrap items-center gap-2"
      >
        {Object.entries({ ...classification, kind }).map(
          ([key, value]) => value && <input key={key} type="hidden" name={key} value={value} />,
        )}
        <Input
          type="search"
          className="min-w-32 flex-1"
          name="query"
          defaultValue={query}
          dir="auto"
          maxLength={256}
          aria-label={m.blog_reader_search()}
          placeholder={query || month || language ? m.search_submit() : m.blog_reader_search()}
        />
        {(kind || language || month) && (
          <div className="order-last grid min-w-0 basis-full grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] items-center gap-2 sm:order-none sm:flex sm:basis-auto">
            <Input
              className="min-w-0 sm:w-44"
              type="month"
              aria-label={m.library_insights_month()}
              name="month"
              pattern="[0-9]{4}-(0[1-9]|1[0-2])"
              placeholder="YYYY-MM"
              defaultValue={month}
            />
            <Input
              name="language"
              className="min-w-0 sm:w-32"
              aria-label={m.catalogue_file_language()}
              placeholder={m.catalogue_file_language()}
              maxLength={35}
              pattern="[a-zA-Z]{2,8}(-[a-zA-Z0-9]{1,8})*"
              defaultValue={language}
            />
          </div>
        )}
        <Button type="submit" size="icon" className="ui-control" aria-label={m.search_submit()}>
          <Search aria-hidden />
        </Button>
        {(query || month || language) && (
          <a
            className="ui-touch-target inline-flex items-center text-sm underline"
            href={listing(kind ? { kind } : {})}
          >
            {m.refinement_clear()}
          </a>
        )}
        <ArticleFilters policy={policy} value={classification} href={withFilters} />
      </form>
    </div>
  );
}
