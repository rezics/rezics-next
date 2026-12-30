import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { FilterGroup, FilterOption, FilterPanel } from '@rezics/ui/filter-panel';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { Button } from '@rezics/ui/shadcn/button';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { ListFilter, Search } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { useAdvancedSearchAccess } from '../../../search/advanced-admission';
import { useRegisterHeaderSearchPreset } from '../../../search/header-search/preset';
import { useRegisterHeaderSearchFilters } from '../../../search/header-search/filter-region';
import { readRefinement } from '../../../search/refinement/server';
import { discoverySearchHref, type SearchLoaderDeps } from '../../../search/search-params';
import { sessionCsrfToken } from '../../../session/query';
import { languageName } from '../../../subject/language';
import { pageText } from '../../pages/shared';
import type { EditionSelection } from '../edition-filters';
import { ordinaryLink, type useEditionFilterVisit, type EditionSearch } from './edition-filter-visit';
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

function headerInput() {
  return document.querySelector<HTMLInputElement>('[data-header-search][data-list-search] input:not([type=hidden])');
}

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

function followSearch(
  router: AnyRouter | undefined,
  event: MouseEvent<HTMLAnchorElement>,
  visit: Props['visit'],
  selection: Props['selection'],
  opener: 'inline' | 'more',
) {
  if (!router || !ordinaryLink(event)) return;
  const href = event.currentTarget.getAttribute('href')!;
  visit.rememberSearch(opener, selection, event.currentTarget);
  event.preventDefault();
  void router.navigate({ href });
}

function SearchLink({
  title,
  locale,
  visit,
  selection,
  request,
  compact,
}: Pick<Props, 'title' | 'locale' | 'visit' | 'selection'> & {
  request: SearchLoaderDeps;
  compact?: boolean;
}) {
  const router = useRouter({ warn: false });
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    visit.restoreFocus('inline', link.current);
  }, [visit]);
  return (
    <div className="min-w-0">
      <a
        ref={link}
        className={literaryStyle.link}
        href={discoverySearchHref(locale, { ...request, cursor: undefined })}
        title={m.literary_edition_search({ title }, { locale })}
        onClick={(event) => followSearch(router, event, visit, selection, 'inline')}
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

function NativeEditions({ heading, children, visit, pending, focus }: Props & { pending?: boolean; focus?: boolean }) {
  const region = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (focus && document.activeElement === document.body) {
      region.current?.focus({ preventScroll: true });
      region.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [focus]);
  useEffect(() => {
    if (!pending) visit.restoreFallback(region.current);
  }, [pending, visit]);
  return (
    <div className="min-w-0 space-y-2">
      <div ref={region} tabIndex={-1} className="scroll-mt-24">
        {heading}
      </div>
      {children}
    </div>
  );
}

/** The exact Work predicate requires both Search grants, even with no user filters. */
export function LinkedEditionSearch(props: Props) {
  const { reader, pending } = useAdvancedSearchAccess();
  if (!reader || !props.facets?.includes('schema:exampleOfWork'))
    return <NativeEditions {...props} pending={pending} />;
  return <AdmittedEditions {...props} reader={reader} key={reader} />;
}

function AdmittedEditions(props: Props & { reader: string }) {
  const [revoked, setRevoked] = useState<{ focus: boolean }>();
  const filtered = !!(props.visit.search.language || props.visit.search.publisher);
  const revoke = useCallback(() => {
    const active = document.activeElement;
    // A mobile Apply can close its sheet before the server refuses the selection.
    setRevoked({
      focus:
        (filtered && active === document.body) ||
        !!active?.closest(
          '[data-slot="edition-catalogue"], [data-header-search][data-list-search], [data-edition-filter-actions]',
        ),
    });
  }, [filtered]);
  if (revoked) return <NativeEditions {...props} focus={revoked.focus} />;
  if (!fields.some((key) => props.facets?.includes(properties[key])))
    return (
      <>
        {props.heading}
        <SearchLink {...props} request={editionRequest(props.work, {})} />
        <p className={literaryStyle.muted}>{m.literary_edition_search_scope({}, { locale: props.locale })}</p>
        {props.children}
      </>
    );
  return <EditionCatalogue {...props} revoke={revoke} />;
}

function EditionCatalogue(props: Props & { reader: string; revoke(): void }) {
  const { work, locale, title, visit, selection, facets, reader, revoke } = props;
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
  const more = useRef<HTMLAnchorElement>(null);
  const choices = useQuery({
    queryKey: ['edition-catalogue-facets', reader, instance, work, locale, available],
    queryFn: ({ signal }) =>
      readRefinement({
        data: {
          reader,
          locale,
          query: '',
          conditions: { type: 'bf:Instance', facetValues: { 'schema:exampleOfWork': [work] } },
          facets: available.map((key) => ({ property: properties[key], size: 20 })),
        },
        headers: { 'X-CSRF-Token': sessionCsrfToken() ?? '' },
        signal,
      }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    throwOnError: false,
  });
  const status = choices.data;
  useLayoutEffect(() => {
    if (
      status &&
      status.status !== 'ready' &&
      (status.status === 'refused' || status.httpStatus === 401 || status.httpStatus === 403)
    )
      revoke();
  }, [status, revoke]);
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
  remember.current = () => visit.rememberSearch('header', selection, headerInput());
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
  useEffect(() => {
    if (mounted) visit.restoreFocus('header', headerInput());
    if (!choices.isPending) {
      const target = more.current?.getClientRects().length
        ? more.current
        : trigger.current?.getClientRects().length
          ? trigger.current
          : rail.current;
      visit.restoreFocus('more', target);
    }
  }, [visit, mounted, choices.isPending]);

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
            ref={placement === 'side' ? more : undefined}
            className={literaryStyle.link}
            href={discoverySearchHref(locale, { ...request, cursor: undefined })}
            onClick={(event) => followSearch(router, event, visit, selection, 'more')}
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
              <div
                data-edition-filter-actions
                className="sticky -bottom-4 mt-4 grid grid-cols-2 gap-3 border-t bg-popover py-4"
              >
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
                reader={reader}
                revoke={revoke}
                visit={visit}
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
