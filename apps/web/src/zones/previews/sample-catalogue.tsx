import { useLayoutEffect, useRef, useState, type ReactNode, type ComponentType } from 'react';
import { useRouter } from '@tanstack/react-router';
import { sampleHomeLink } from './address';
import { catalogueScopeLabel, distinctWorks } from './catalogue-population';
import { useCriteriaQuery } from '../../search/header-search/criteria-query';
import { CatalogueFilterForm, type CatalogueSelectField } from '../../search/catalogue-filter-form';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { PublicResultWindow } from '../../search/public-result-window';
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
  type SamplePage,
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
const keywordLimit = 120;

export function samplePageWindow<T>(rows: readonly T[], requested: string | null) {
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = requested && /^[1-9][0-9]{0,5}$/.test(requested) ? Math.min(Number(requested), pages) : 1;
  const start = (page - 1) * pageSize;
  return { page, pages, rows: rows.slice(start, start + pageSize) };
}

export function samplePlatformWorks(works: readonly SampleWork[], platform: Option) {
  const accepted = platform.includes ?? [platform.id];
  return works.filter((work) => work.platforms?.some((id) => accepted.includes(id)));
}

export function catalogueWindow(catalogue: SampleCatalogue, query: URLSearchParams) {
  const q = (query.get('q') ?? '').trim().slice(0, keywordLimit);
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
  const { page, pages, rows } = samplePageWindow(works, query.get('page'));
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
    entries: sampleEntries(rows),
    selection,
  };
}

function catalogueSelect(name: string, filter: Filter, value: string, id?: string): CatalogueSelectField {
  return {
    name,
    label: filter.label,
    value,
    ...(id ? { id } : {}),
    options: [{ value: '', label: 'All' }, ...filter.options.map(({ id, label }) => ({ value: id, label }))],
  };
}

/** Register the same complete population for the toolbar link and every catalogue result window. */
export function sampleCataloguePage(
  source: SampleCatalogue,
  options: Pick<SampleCatalogueProps, 'detailPath' | 'results'> = {},
): SamplePage {
  const catalogue = { ...source, works: distinctWorks(source.works) };
  return {
    title: catalogue.title,
    catalogue,
    render: (visit, zone) => (
      <SampleCataloguePage
        catalogue={catalogue}
        scope={catalogueScopeLabel(zone.slug, visit.locale)}
        visit={visit}
        {...options}
      />
    ),
  };
}

type SampleCatalogueProps = {
  catalogue: SampleCatalogue;
  scope?: string;
  visit: SampleVisit;
  back?: SampleLink;
  detailPath?: (work: SampleWork) => string;
  results?: ComponentType<{ entries: readonly SampleEntry[] }>;
};

function linkedEntries(visit: SampleVisit, entries: readonly SampleEntry[], selection = visit.homeQuery) {
  const { detailPath } = visit;
  if (!detailPath) return entries;
  const query = new URLSearchParams(selection);
  query.set('from', visit.path);
  if (visit.homeAnchor) query.set('shelf', visit.homeAnchor);
  return entries.map((entry) => ({ ...entry, href: visit.href(detailPath(entry.work.id), query) }));
}

export function SampleResultPages({
  page,
  pages,
  hrefForPage,
  rowCount,
  summary,
  children,
}: {
  page: number;
  pages: number;
  hrefForPage: (page: number) => string;
  rowCount: number;
  summary?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const start = useRef<HTMLDivElement>(null);
  const previous = useRef(page);
  useLayoutEffect(() => {
    if (previous.current === page) return;
    previous.current = page;
    const top = start.current;
    if (!top) return;
    const current = top.querySelector<HTMLElement>('[aria-current="page"]');
    (current ?? top).focus({ preventScroll: true });
    // Settle after the route's scroll reset. A page change should land at the rows, below the Zone header.
    const frame = requestAnimationFrame(() => top.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [page]);
  const navigation = (name: string) => (
    <CataloguePageNavigation
      page={page}
      pages={pages}
      hrefForPage={hrefForPage}
      onPageChange={(target) => void router.navigate({ href: hrefForPage(target) })}
      className="justify-center sm:justify-end"
      labels={{
        navigation: name,
        previous: 'Previous page',
        next: 'Next page',
        page: (number) => `Page ${number}`,
      }}
    />
  );
  return (
    <>
      {(summary || pages > 1) && (
        <div
          ref={start}
          tabIndex={-1}
          className="flex scroll-mt-20 flex-wrap items-center justify-between gap-x-4 gap-y-1"
        >
          {summary}
          {pages > 1 && <div className="min-w-0 max-w-full flex-1 basis-64">{navigation('Result pages')}</div>}
        </div>
      )}
      {children}
      {rowCount > 4 && navigation('Result pages after entries')}
    </>
  );
}

function SampleFilters({
  scope,
  query,
  action,
  selection,
  origin,
  fields,
}: {
  scope: string;
  query: string;
  action: string;
  selection: string;
  origin: URLSearchParams;
  fields: CatalogueSelectField[];
}) {
  const [draft, setDraft] = useState(query);
  const label = 'Title, creator or keyword';
  const { form, inHeader } = useCriteriaQuery({
    query,
    label,
    scopeLabel: scope,
    maxLength: keywordLimit,
    onChange: setDraft,
  });
  return (
    <CatalogueFilterForm
      ref={form}
      action={action}
      committedKey={selection}
      hiddenFields={[...origin]}
      {...(!inHeader && {
        keyword: { name: 'q', label: 'Search', value: query, placeholder: label, maxLength: keywordLimit },
      })}
      fields={fields}
      submitLabel="Apply filters"
      className="zone-sample-filters"
    >
      {inHeader && <input type="hidden" name="q" value={draft} />}
    </CatalogueFilterForm>
  );
}

function SampleCataloguePage({
  catalogue,
  scope = catalogue.title,
  visit,
  back,
  detailPath,
  results: Results = SampleEntries,
}: SampleCatalogueProps) {
  const result = catalogueWindow(catalogue, visit.query);
  const origin = new URLSearchParams(visit.homeQuery);
  if (visit.homeAnchor) origin.set('shelf', visit.homeAnchor);
  function pageQuery(number = result.page) {
    const query = result.selection(number);
    for (const [key, value] of origin) query.set(key, value);
    return query;
  }
  const selection = pageQuery();
  const search = result.selection(1).toString();
  const action = visit.href(catalogue.path);
  const entries = detailPath
    ? result.entries.map((entry) => ({ ...entry, href: visit.href(detailPath(entry.work), selection) }))
    : linkedEntries(visit, result.entries, selection);
  const fields: CatalogueSelectField[] = [];
  if (!catalogue.fixedFilters?.intent) fields.push(catalogueSelect('intent', catalogue.intent, result.intent));
  if (catalogue.mode && !catalogue.fixedFilters?.mode)
    fields.push(catalogueSelect('mode', catalogue.mode, result.mode));
  if (catalogue.platform)
    fields.push(catalogueSelect('platform', catalogue.platform, result.platform ?? '', 'platform-filter'));
  fields.push({
    name: 'sort',
    label: 'Sort',
    value: result.sort,
    options: [
      { value: '', label: 'Original order' },
      { value: 'title', label: 'Title' },
    ],
  });
  return (
    <div className="zone-sample-reading">
      <SampleHeading title={catalogue.title} subtitle={catalogue.description} back={back ?? sampleHomeLink(visit)} />
      <SampleFilters
        scope={scope}
        query={result.q}
        action={action}
        selection={selection.toString()}
        origin={origin}
        fields={fields}
      />
      <SampleResultPages
        page={result.page}
        pages={result.pages}
        rowCount={result.entries.length}
        hrefForPage={(number) => visit.href(catalogue.path, pageQuery(number))}
        summary={
          <div className="zone-sample-result-count">
            <p role={result.total ? 'status' : undefined}>
              {result.total} {result.total === 1 ? 'result' : 'results'}
              {result.q && (
                <>
                  {' '}
                  for “<bdi>{result.q}</bdi>”
                </>
              )}
            </p>
            {search && <a href={visit.href(catalogue.path, origin)}>Clear filters</a>}
          </div>
        }
      >
        <PublicResultWindow
          locale="en"
          headingLevel={2}
          state={
            result.total
              ? { kind: 'results', rows: <Results entries={entries} /> }
              : { kind: 'empty', title: 'No works match these filters.' }
          }
        />
      </SampleResultPages>
    </div>
  );
}

export function scopedCatalogue(
  catalogue: SampleCatalogue,
  path: string,
  list?: SampleList,
): SampleCatalogue | undefined {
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

export function sampleListPage(initial: SampleList, catalogue: SampleCatalogue, linkedFromHome = false): SamplePage {
  return {
    title: initial.title,
    list: initial,
    render: (visit, zone) => {
      const list = zone.pages.get(visit.path)?.list ?? initial;
      const back = sampleHomeLink(visit, linkedFromHome ? sampleSectionAnchor(visit.path) : undefined);
      const scoped = scopedCatalogue(catalogue, visit.path, list);
      if (scoped) return <SampleCataloguePage catalogue={scoped} visit={visit} back={back} />;
      return (
        <div className="zone-sample-reading">
          <SampleHeading title={list.title} {...(list.description ? { subtitle: list.description } : {})} back={back} />
          <SampleEntries
            entries={linkedEntries(visit, list.entries)}
            {...(list.ordered === undefined ? {} : { ordered: list.ordered })}
          />
        </div>
      );
    },
  };
}
