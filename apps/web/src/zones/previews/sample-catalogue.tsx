import { EmptyState } from '@rezics/ui/empty-state';
import { Pagination, PaginationContent, PaginationItem, PaginationLink } from '@rezics/ui/shadcn/pagination';
import type { ComponentType } from 'react';
import {
  SampleEntries,
  SampleHeading,
  sampleEntries,
  sampleSectionAnchor,
  type SampleEntry,
  type SampleLink,
  type SampleList,
  type SampleVisit,
  type SampleWork,
} from './sample-page';

type Option = { id: string; label: string; includes?: readonly string[] };
type Filter = { label: string; options: readonly Option[] };

export type SampleCatalogue = {
  path: string;
  title: string;
  description: string;
  works: readonly SampleWork[];
  intent: Filter;
  mode?: Filter;
  fixedFilters?: SampleList['fixedFilters'];
  platform?: Filter;
};

const pageSize = 12;

export function samplePlatformWorks(works: readonly SampleWork[], platform: Option) {
  const accepted = platform.includes ?? [platform.id];
  return works.filter((work) => work.platforms?.some((id) => accepted.includes(id)));
}

function catalogueWindow(catalogue: SampleCatalogue, query: URLSearchParams) {
  const q = (query.get('q') ?? '').trim().slice(0, 120);
  const needle = q.toLocaleLowerCase('en');
  const fixed = catalogue.fixedFilters;
  const intent = fixed?.intent ?? catalogue.intent.options.find(({ id }) => id === query.get('intent'))?.id ?? '';
  const mode = fixed?.mode ?? catalogue.mode?.options.find(({ id }) => id === query.get('mode'))?.id ?? '';
  const platform = catalogue.platform?.options.find(({ id }) => id === query.get('platform'));
  const sort = query.get('sort') === 'title' ? 'title' : '';
  const candidates = platform ? samplePlatformWorks(catalogue.works, platform) : catalogue.works;
  const works = candidates.filter((work) => {
    const text = `${work.title} ${work.creator} ${work.summary}`.toLocaleLowerCase('en');
    const matchesIntent = !intent || (work.intents?.includes(intent) ?? work.intent === intent);
    return text.includes(needle) && matchesIntent && (!mode || work.modes.includes(mode));
  });
  if (sort === 'title') works.sort((left, right) => left.title.localeCompare(right.title, 'en'));
  const pages = Math.max(1, Math.ceil(works.length / pageSize));
  const requested = query.get('page') ?? '';
  const page = /^[1-9][0-9]{0,5}$/.test(requested) ? Math.min(Number(requested), pages) : 1;
  const selection = (number = page) => {
    const search = new URLSearchParams();
    if (q) search.set('q', q);
    if (intent && !fixed?.intent) search.set('intent', intent);
    if (mode && !fixed?.mode) search.set('mode', mode);
    if (platform) search.set('platform', platform.id);
    if (sort) search.set('sort', sort);
    if (number > 1) search.set('page', String(number));
    return search;
  };
  return {
    q,
    intent,
    mode,
    platform: platform?.id,
    sort,
    page,
    pages,
    total: works.length,
    entries: sampleEntries(works.slice((page - 1) * pageSize, page * pageSize)),
    selection,
  };
}

function filterOptions(options: readonly Option[]) {
  return options.map(({ id, label }) => (
    <option key={id} value={id}>
      {label}
    </option>
  ));
}

export function SampleCataloguePage({
  catalogue,
  visit,
  back,
  detailPath,
  results: Results = SampleEntries,
}: {
  catalogue: SampleCatalogue;
  visit: SampleVisit;
  back?: SampleLink;
  detailPath?: (work: SampleWork) => string;
  results?: ComponentType<{ entries: readonly SampleEntry[] }>;
}) {
  const result = catalogueWindow(catalogue, visit.query);
  const selection = result.selection();
  const search = selection.toString();
  const action = visit.href(catalogue.path);
  const entries = detailPath
    ? result.entries.map((entry) => ({ ...entry, href: visit.href(detailPath(entry.work), selection) }))
    : result.entries;
  return (
    <div className="zone-sample-reading">
      <SampleHeading title={catalogue.title} subtitle={catalogue.description} {...(back ? { back } : {})} />
      <form key={search} className="zone-sample-filters" action={action} method="get">
        <label className="zone-sample-keyword">
          Search
          <input
            name="q"
            type="search"
            defaultValue={result.q}
            placeholder="Title, creator or keyword"
            maxLength={120}
          />
        </label>
        {!catalogue.fixedFilters?.intent && (
          <label>
            {catalogue.intent.label}
            <select name="intent" defaultValue={result.intent}>
              <option value="">All</option>
              {filterOptions(catalogue.intent.options)}
            </select>
          </label>
        )}
        {catalogue.mode && !catalogue.fixedFilters?.mode && (
          <label>
            {catalogue.mode.label}
            <select name="mode" defaultValue={result.mode}>
              <option value="">All</option>
              {filterOptions(catalogue.mode.options)}
            </select>
          </label>
        )}
        {catalogue.platform && (
          <label>
            {catalogue.platform.label}
            <select id="platform-filter" name="platform" defaultValue={result.platform ?? ''}>
              <option value="">All</option>
              {filterOptions(catalogue.platform.options)}
            </select>
          </label>
        )}
        <label>
          Sort
          <select name="sort" defaultValue={result.sort}>
            <option value="">Default order</option>
            <option value="title">Title</option>
          </select>
        </label>
        <button type="submit">Apply filters</button>
      </form>
      <div className="zone-sample-result-count">
        <p role="status">
          {result.total} {result.total === 1 ? 'result' : 'results'}
        </p>
        {search && <a href={action}>Clear filters</a>}
      </div>
      {result.total ? (
        <Results entries={entries} />
      ) : (
        <EmptyState density="compact" title="No works match these filters." />
      )}
      {result.pages > 1 && <PageLinks result={result} catalogue={catalogue} visit={visit} />}
    </div>
  );
}

function PageLinks({
  result,
  catalogue,
  visit,
}: {
  result: ReturnType<typeof catalogueWindow>;
  catalogue: SampleCatalogue;
  visit: SampleVisit;
}) {
  const { page, pages } = result;
  const href = (number: number) => visit.href(catalogue.path, result.selection(number));
  const visible =
    pages <= 7
      ? Array.from({ length: pages }, (_, index) => index + 1)
      : [...new Set([1, Math.max(1, page - 1), page, Math.min(pages, page + 1), pages])];
  return (
    <Pagination aria-label="Result pages" className="justify-start">
      <PaginationContent role="list" className="flex-wrap">
        {page > 1 && (
          <PaginationItem>
            <PaginationLink href={href(page - 1)} aria-label="Previous page" size="default">
              Previous
            </PaginationLink>
          </PaginationItem>
        )}
        {visible.map((number) => (
          <PaginationItem key={number}>
            <PaginationLink href={href(number)} isActive={page === number} aria-label={`Page ${number}`}>
              {number}
            </PaginationLink>
          </PaginationItem>
        ))}
        {page < pages && (
          <PaginationItem>
            <PaginationLink href={href(page + 1)} aria-label="Next page" size="default">
              Next
            </PaginationLink>
          </PaginationItem>
        )}
      </PaginationContent>
    </Pagination>
  );
}

function scopedCatalogue(catalogue: SampleCatalogue, path: string, list?: SampleList): SampleCatalogue | undefined {
  if (!list?.fixedFilters) return undefined;
  return {
    ...catalogue,
    path,
    title: list.title,
    description: list.description ?? '',
    works: list.entries.map(({ work }) => work),
    fixedFilters: list.fixedFilters,
  };
}

export function sampleListPage(list: SampleList, catalogue: SampleCatalogue, linkedFromHome = false) {
  return {
    title: list.title,
    render: (visit: SampleVisit) => {
      const back = linkedFromHome
        ? { back: { label: 'Back to home', href: visit.href('', undefined, sampleSectionAnchor(visit.path)) } }
        : {};
      const scoped = scopedCatalogue(catalogue, visit.path, list);
      if (scoped) return <SampleCataloguePage catalogue={scoped} visit={visit} {...back} />;
      return (
        <div className="zone-sample-reading">
          <SampleHeading title={list.title} {...(list.description ? { subtitle: list.description } : {})} {...back} />
          <SampleEntries entries={list.entries} {...(list.ordered === undefined ? {} : { ordered: list.ordered })} />
        </div>
      );
    },
  };
}
