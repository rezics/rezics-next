import { useRouter } from '@tanstack/react-router';
import {
  FilterChip,
  FilterLayout,
  FilterRail,
  FilterSummary,
  FilterTrigger,
  useFilterRail,
} from '@rezics/ui/filter-panel';
import { ReleaseFilterDialog } from '../release-filter-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { useAdvancedSearchAccess } from '../../../search/advanced-admission';
import { useRegisterHeaderSearchPreset } from '../../../search/header-search/preset';
import { useRegisterHeaderSearchFilters } from '../../../search/header-search/filter-region';
import { isWithinGlobalSearchQueryLimit } from '../../../search/query-text-limit';
import { discoverySearchHref } from '../../../search/search-params';
import { SubjectListSlot } from '../../pages/subject-list-heading';
import { ordinaryLink, type useEditionFilterVisit } from './edition-filter-visit';
import type { EditionFilters } from './edition-history';
import { EditionResults, type EditionListing } from './edition-results';
import { literaryStyle } from './style';
import {
  changeEditionField,
  editionRequest,
  validYear,
  PublicationYear,
  useEditionFacets,
  type EditionFacetScope,
} from './edition-facets';

export type { EditionListing };

export type EditionAdmission = { reader: string; revoke(): void } | { reader: null; pending: boolean; focus: boolean };

/** The fixed Work predicate requires both Search grants, including for a text-only request. */
export function EditionSearchAdmission({ children }: { children(access: EditionAdmission): ReactNode }) {
  const { reader, pending } = useAdvancedSearchAccess();
  const [refused, setRefused] = useState<{ owner: string; focus: boolean }>();
  const revoke = useCallback(() => {
    if (!reader) return;
    const active = document.activeElement;
    setRefused({
      owner: reader,
      focus:
        active === document.body ||
        !!active?.closest(
          '[data-slot="edition-catalogue"], [data-header-search][data-list-search], [data-release-filters]',
        ),
    });
  }, [reader]);
  return children(
    reader && refused?.owner !== reader
      ? { reader, revoke }
      : { reader: null, pending, focus: refused?.focus ?? false },
  );
}

type Props = EditionFacetScope & {
  title: string;
  visit: ReturnType<typeof useEditionFilterVisit>;
  returnTo: string;
  renderEdition(item: EditionListing): ReactNode;
  children: ReactNode;
};

function headerInput() {
  return document.querySelector<HTMLInputElement>('[data-header-search][data-list-search] input:not([type=hidden])');
}

function InlineSearch({
  label,
  prompt,
  query,
  onSubmit,
  locale,
}: {
  label: string;
  prompt: string;
  query: string;
  onSubmit(query: string): void;
  locale: Locale;
}) {
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      role="search"
      aria-label={label}
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const text = String(new FormData(event.currentTarget).get('query') ?? '');
        if (!isWithinGlobalSearchQueryLimit(text)) return setInvalid(true);
        onSubmit(text);
      }}
    >
      <Input
        type="search"
        name="query"
        key={query}
        defaultValue={query}
        placeholder={prompt}
        aria-label={label}
        aria-invalid={invalid}
        onChange={() => setInvalid(false)}
      />
      {invalid && (
        <span role="alert" className="text-sm text-destructive">
          {m.search_query_limit_error({}, { locale })}
        </span>
      )}
      <Button className="ui-control" type="submit" variant="secondary" aria-label={label}>
        <Search aria-hidden />
      </Button>
    </form>
  );
}

export function LinkedEditionSearch(props: Props) {
  const { work, locale, title, visit, reader, revoke } = props;
  const router = useRouter({ warn: false });
  const o = { locale };
  const label = m.literary_edition_search({ title }, o);
  const prompt = m.literary_edition_catalogue_prompt({}, o);
  const { search, setSearch } = visit;
  const { query = '', cursor: _cursor, trail: _trail, ...filters } = search;
  const request = editionRequest(work, search);
  const [draft, edit] = useState<EditionFilters>();
  const control = useFilterRail();
  const trigger = control.triggerRef;
  const rail = useRef<HTMLElement>(null);
  const more = useRef<HTMLAnchorElement>(null);
  const { selected, pending, side, top, format, year, panel } = useEditionFacets(props, filters);
  const heading = m.search_filters({}, o);
  const clear = m.favorites_filter_clear({}, o);
  const summary = selected.map((entry) => entry.text).join(' · ');
  const active = !!selected.length || !!query;
  const showFilters = side || top || !!selected.length;
  const showRail = side && control.expanded;
  const showTop = top && (showRail || (!side && control.desktop !== false));
  const hidden = selected.filter(({ field }) => (field === 'format' || field === 'year' ? !showTop : !showRail));
  const expand = side && control.desktop;
  const reveal = () => (expand ? control.show() : edit(filters));
  const apply = (next: EditionFilters) => setSearch({ ...next, ...(query && { query }) });
  const submit = useCallback(
    (text: string) => {
      const query = text.trim();
      setSearch(({ cursor: _cursor, trail: _trail, query: _query, ...current }) => ({
        ...current,
        ...(query && { query }),
      }));
    },
    [setSearch],
  );
  const mounted = useRegisterHeaderSearchPreset(
    useMemo(
      () => ({
        list: {
          catalogue: true,
          label,
          compactPlaceholder: prompt,
          placeholder: prompt,
          scopeLabel: title,
          query,
          onSubmit: submit,
        },
      }),
      [label, prompt, title, query, submit],
    ),
  );
  useRegisterHeaderSearchFilters(
    showFilters,
    useMemo(
      () => ({
        catalogue: true,
        activeCount: selected.length,
        summary,
        open: () => {
          if (rail.current?.getClientRects().length) {
            rail.current.querySelector<HTMLButtonElement>('[data-filter-option]')?.focus();
            return;
          }
          const { query: _query, cursor: _cursor, trail: _trail, ...values } = search;
          edit(values);
        },
      }),
      [search, selected.length, summary],
    ),
  );
  useEffect(() => {
    if (!pending)
      visit.restoreSearch(
        more.current?.getClientRects().length
          ? more.current
          : trigger.current?.getClientRects().length
            ? trigger.current
            : (rail.current ?? headerInput()),
      );
  }, [visit, mounted, pending]);

  const fullSearch = (
    <a
      ref={more}
      className={literaryStyle.link}
      href={discoverySearchHref(locale, { ...request, cursor: undefined })}
      onClick={(event) => {
        if (!router || !ordinaryLink(event)) return;
        const href = event.currentTarget.getAttribute('href')!;
        visit.rememberSearch(trigger.current?.getClientRects().length ? trigger.current : rail.current);
        event.preventDefault();
        void router.navigate({ href });
      }}
    >
      {m.search_advanced_filters({}, o)}
    </a>
  );

  const clearButton = selected.length > 0 && (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="ui-touch-target rounded-md px-1.5 text-[0.8125rem] text-muted-foreground sm:text-sm"
      aria-label={clear}
      onClick={() => apply({})}
    >
      {m.search_filter_clear_short({}, o)}
    </Button>
  );
  return (
    <div className="@container min-w-0 space-y-2" data-slot="edition-catalogue">
      {!mounted && <InlineSearch locale={locale} label={label} prompt={prompt} query={query} onSubmit={submit} />}
      <SubjectListSlot at="tools">{fullSearch}</SubjectListSlot>
      {showFilters && !showRail && !showTop && (
        <SubjectListSlot at="controls">
          <FilterTrigger
            control={control}
            label={heading}
            count={selected.length ? selected.length.toLocaleString(locale) : undefined}
            aria-haspopup={expand ? undefined : 'dialog'}
            aria-expanded={!!draft}
            onClick={reveal}
          />
        </SubjectListSlot>
      )}
      <ReleaseFilterDialog
        locale={locale}
        open={!!draft}
        description={<span className="sr-only">{title}</span>}
        finalFocus={() => (trigger.current?.getClientRects().length ? trigger.current : (rail.current ?? false))}
        close={() => edit(undefined)}
        clear={() => edit({})}
        valid={validYear(draft?.year)}
        apply={() => {
          if (draft) apply(draft);
        }}
      >
        {draft && panel(draft, 'stack', edit)}
      </ReleaseFilterDialog>
      <FilterLayout
        rail={
          showRail && (
            <FilterRail
              ref={rail}
              tabIndex={-1}
              control={control}
              title={heading}
              collapseLabel={m.search_filters_collapse({}, o)}
              clear={clearButton}
            >
              {panel(filters, 'side', apply)}
            </FilterRail>
          )
        }
      >
        {showTop && (
          <div className="hidden min-h-12 min-w-0 flex-wrap items-center gap-2 border-b pb-1.5 lg:flex">
            {format && panel(filters, 'top', apply)}
            {year && (
              <PublicationYear
                locale={locale}
                value={filters.year}
                change={(value) => apply(changeEditionField(filters, 'year', value))}
              />
            )}
            {!showRail && clearButton}
          </div>
        )}
        {hidden.length > 0 && (
          <FilterSummary
            label={heading}
            moreLabel={(count) => m.search_filters_overflow({ count }, o)}
            onMore={reveal}
            clear={!showRail && !showTop && clearButton}
            className="border-b pb-2"
          >
            {hidden.map(({ field, label, text }) => (
              <FilterChip
                key={field}
                aria-label={m.board_watch_remove_choice({ field: label, name: text }, o)}
                onClick={() => apply(changeEditionField(filters, field, ''))}
              >
                {text}
              </FilterChip>
            ))}
          </FilterSummary>
        )}
        {active ? (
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
        ) : (
          props.children
        )}
      </FilterLayout>
    </div>
  );
}
