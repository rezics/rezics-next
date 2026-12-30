import { useRouter } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { FilterGroup, FilterOption, FilterPanel } from '@rezics/ui/filter-panel';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { Button } from '@rezics/ui/shadcn/button';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { ListFilter, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { useAdvancedSearch } from '../../../search/advanced-admission';
import { useRegisterHeaderSearchPreset } from '../../../search/header-search/preset';
import { useRegisterHeaderSearchFilters } from '../../../search/header-search/filter-region';
import { readRefinement } from '../../../search/refinement/server';
import { discoverySearchHref, type SearchLoaderDeps } from '../../../search/search-params';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import { languageName } from '../../../subject/language';
import { pageText } from '../../pages/shared';
import type { EditionSelection } from '../edition-filters';
import type { useEditionFilterVisit, EditionSearch } from './edition-filter-visit';
import { EditionResults, type EditionListing } from './edition-results';
import { literaryStyle } from './style';

export type { EditionListing };

type Props = {
  work: string;
  title: string;
  heading: ReactNode;
  locale: Locale;
  facets: readonly string[] | undefined;
  visit: ReturnType<typeof useEditionFilterVisit>;
  selection: EditionSelection | undefined;
  returnTo: string;
  comparison: ReactNode;
  renderEdition(item: EditionListing): ReactNode;
  children: ReactNode;
};

const properties = { language: 'schema:inLanguage', publisher: 'schema:publisher' } as const;
const fields = ['language', 'publisher'] as const;

/** The fixed Work predicate belongs to the route, never to the clearable filters. */
function editionRequest(work: string, { language, publisher, cursor }: EditionSearch): SearchLoaderDeps {
  return {
    type: 'bf:Instance',
    query: '',
    facets: {
      'schema:exampleOfWork': [work],
      ...(language && { 'schema:inLanguage': [language] }),
      ...(publisher && { 'schema:publisher': [publisher] }),
    },
    sort: undefined,
    cursor,
  };
}

function SearchLink({
  work,
  title,
  locale,
  visit,
  selection,
  request,
  compact,
}: Pick<Props, 'work' | 'title' | 'locale' | 'visit' | 'selection'> & {
  request: SearchLoaderDeps;
  compact?: boolean;
}) {
  const router = useRouter({ warn: false });
  const root = useRef<HTMLDivElement>(null);
  const owner = `edition-search:${work}`;
  useEffect(() => {
    if (router && root.current) restoreHistoryReturnFocus(router, 'book-directory', root.current, owner);
  }, [owner, router]);
  return (
    <div ref={root} className="min-w-0">
      <a
        className={literaryStyle.link}
        href={discoverySearchHref(locale, { ...request, cursor: undefined })}
        title={m.literary_edition_search({ title }, { locale })}
        data-history-return-key={work}
        onClick={(event) => {
          visit.remember(event, undefined, selection);
          if (router) rememberHistoryReturnFocus(router, 'book-directory', event, owner);
        }}
      >
        <Search aria-hidden="true" />
        <span className="min-w-0 whitespace-normal text-start wrap-anywhere">
          {compact
            ? m.literary_edition_catalogue_prompt({}, { locale })
            : m.literary_edition_search({ title }, { locale })}
        </span>
      </a>
    </div>
  );
}

/** A venue without advanced Search keeps the existing link and the native window. */
export function LinkedEditionSearch(props: Props) {
  const admitted = useAdvancedSearch();
  if (!admitted || !fields.some((key) => props.facets?.includes(properties[key])))
    return (
      <>
        {props.heading}
        <SearchLink {...props} request={editionRequest(props.work, {})} />
        <p className={literaryStyle.muted}>{m.literary_edition_search_scope({}, { locale: props.locale })}</p>
        {props.children}
      </>
    );
  return <EditionCatalogue {...props} />;
}

function EditionCatalogue(props: Props) {
  const { work, locale, title, visit, selection, facets } = props;
  const router = useRouter({ warn: false });
  const o = { locale };
  const label = m.literary_edition_search({ title }, o);
  const prompt = m.literary_edition_catalogue_prompt({}, o);
  const { search, setSearch } = visit;
  const request = useMemo(() => editionRequest(work, search), [work, search]);
  const [draft, edit] = useState<EditionSearch>();
  const available = fields.filter((key) => facets?.includes(properties[key]));
  const instance = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const rail = useRef<HTMLElement>(null);
  const choices = useQuery({
    queryKey: ['edition-catalogue-facets', instance, work, locale, available],
    queryFn: ({ signal }) =>
      readRefinement({
        data: {
          locale,
          query: '',
          conditions: { type: 'bf:Instance', facetValues: { 'schema:exampleOfWork': [work] } },
          facets: available.map((key) => ({ property: properties[key], size: 20 })),
        },
        signal,
      }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    throwOnError: false,
  });
  const status = choices.data;
  const waiting = useRetryWait(status && 'retryAt' in status ? status.retryAt : undefined);
  const groups = available.map((field) => {
    const label =
      field === 'language' ? m.catalogue_file_language({}, o) : m.literary_edition_catalogue_publisher({}, o);
    const facet =
      status?.status === 'ready' ? status.page.facets.find((row) => row.property === properties[field]) : undefined;
    const options = (facet?.values ?? []).flatMap(({ value, labels }) => {
      const text = field === 'language' ? languageName(value, locale) : pageText(labels, locale).text;
      return text ? [{ value, text }] : [];
    });
    return { field, label, options, more: !!facet?.next };
  });
  const selected = groups.flatMap(({ field, options, label }) =>
    search[field] ? [options.find((choice) => choice.value === search[field])?.text ?? label] : [],
  );
  const summary = selected.join(' · ');
  const active = selected.length > 0;
  const showFilters = active || status?.status !== 'ready' || groups.some(({ options }) => options.length);
  const remember = useRef(() => {});
  remember.current = () => visit.remember(undefined, undefined, selection);
  const mounted = useRegisterHeaderSearchPreset(
    useMemo(
      () => ({
        list: {
          catalogue: true,
          label,
          compactPlaceholder: prompt,
          placeholder: prompt,
          scopeLabel: title,
          query: '',
          onSubmit(query: string) {
            if (!router) return;
            remember.current();
            void router.navigate({ href: discoverySearchHref(locale, { ...request, query, cursor: undefined }) });
          },
        },
      }),
      [label, prompt, title, router, locale, request],
    ),
  );
  useRegisterHeaderSearchFilters(
    showFilters,
    useMemo(
      () => ({
        catalogue: true,
        activeCount: selected.length,
        summary,
        open: () => edit(search),
      }),
      [search, selected.length, summary],
    ),
  );

  if (!showFilters)
    return (
      <>
        {props.heading}
        <SearchLink {...props} request={request} compact={mounted} />
        {props.children}
      </>
    );

  function panel(value: EditionSearch, placement: 'side' | 'stack', change: (next: EditionSearch) => void) {
    return (
      <FilterPanel placement={placement}>
        {groups.map(({ field, label, options }) => {
          if (!options.length && !value[field]) return null;
          const choose = (option: string) => {
            const next = { language: value.language, publisher: value.publisher };
            next[field] = value[field] === option ? undefined : option || undefined;
            change({
              ...(next.language && { language: next.language }),
              ...(next.publisher && { publisher: next.publisher }),
            });
          };
          return (
            <FilterGroup key={field} label={label}>
              {[{ value: '', text: m.library_state_all({}, o) }, ...options].map((option) => (
                <FilterOption
                  key={option.value}
                  className={
                    field === 'publisher'
                      ? 'basis-full'
                      : locale.startsWith('zh')
                        ? 'basis-[29%] gap-0.5 px-0.5'
                        : undefined
                  }
                  selected={(value[field] ?? '') === option.value}
                  onClick={() => choose(option.value)}
                >
                  {option.text}
                </FilterOption>
              ))}
            </FilterGroup>
          );
        })}
        {groups.some(({ more }) => more) && (
          <a
            className={literaryStyle.link}
            href={discoverySearchHref(locale, { ...request, cursor: undefined })}
            onClick={(event) => visit.remember(event, undefined, selection)}
          >
            {m.search_book_facet_more({}, o)}
          </a>
        )}
        {choices.isPending ? (
          <p role="status" className={literaryStyle.muted}>
            {m.discovery_loading({}, o)}
          </p>
        ) : (
          status?.status !== 'ready' && (
            <div className={literaryStyle.muted}>
              <p role="status">{m.search_reader_facets_unavailable({}, o)}</p>
              <Button
                type="button"
                variant="link"
                className="ui-control-sm px-0"
                disabled={waiting || choices.isFetching}
                onClick={() => void choices.refetch()}
              >
                {m.subject_section_retry({}, o)}
              </Button>
            </div>
          )
        )}
      </FilterPanel>
    );
  }
  const heading = m.search_filters({}, o);
  const clear = m.favorites_filter_clear({}, o);
  return (
    <div className="@container min-w-0" data-slot="edition-catalogue">
      <div className="grid min-w-0 items-start gap-3 @3xl:grid-cols-[16.75rem_minmax(0,1fr)] @3xl:gap-6">
        <aside
          ref={rail}
          tabIndex={-1}
          aria-label={heading}
          className="hidden min-w-0 space-y-3 self-stretch border-e pe-5 @3xl:block"
        >
          <div className="flex min-h-11 items-center justify-between gap-2">
            <h3 className="font-semibold">{heading}</h3>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ui-control-sm text-muted-foreground"
              disabled={!active}
              onClick={() => setSearch({})}
            >
              {clear}
            </Button>
          </div>
          {panel(search, 'side', setSearch)}
        </aside>
        <div className="min-w-0 space-y-2">
          <div className="flex min-w-0 min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
            <div className="hidden min-w-0 @3xl:block">{props.heading}</div>
            <Button
              ref={trigger}
              type="button"
              variant="outline"
              className="ui-control @3xl:hidden"
              aria-haspopup="dialog"
              aria-expanded={!!draft}
              onClick={() => edit(search)}
            >
              <ListFilter aria-hidden="true" />
              {heading}
              {active && ` (${selected.length})`}
            </Button>
            <ResponsiveDialog
              open={!!draft}
              onOpenChange={(open) => edit(open ? search : undefined)}
              title={heading}
              description={title}
              closeLabel={m.search_close_filters({}, o)}
              finalFocus={() => (trigger.current?.getClientRects().length ? trigger.current : (rail.current ?? false))}
            >
              {panel(draft ?? search, 'stack', edit)}
              <div className="sticky -bottom-4 mt-4 grid grid-cols-2 gap-3 border-t bg-popover py-4">
                <Button variant="outline" className="ui-control" type="button" onClick={() => edit({})}>
                  {clear}
                </Button>
                <Button
                  className="ui-control"
                  type="button"
                  onClick={() => {
                    if (draft) setSearch(draft);
                    edit(undefined);
                  }}
                >
                  {m.search_apply({}, o)}
                </Button>
              </div>
            </ResponsiveDialog>
            {active && (
              <p role="status" className="text-sm text-muted-foreground wrap-anywhere">
                {summary}
              </p>
            )}
            <div className="ms-auto min-w-0">
              <SearchLink {...props} request={request} compact={mounted} />
            </div>
          </div>
          {active ? (
            <>
              {props.comparison}
              <EditionResults
                request={request}
                search={search}
                change={setSearch}
                returnTo={props.returnTo}
                locale={locale}
                renderEdition={props.renderEdition}
              />
            </>
          ) : (
            props.children
          )}
        </div>
      </div>
    </div>
  );
}
