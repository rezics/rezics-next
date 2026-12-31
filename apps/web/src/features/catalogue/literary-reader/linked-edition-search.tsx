import { useRouter } from '@tanstack/react-router';
import { FilterChip } from '@rezics/ui/filter-panel';
import { ReleaseFilterDialog, ReleaseFilterTrigger } from '../release-filter-dialog';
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
  const trigger = useRef<HTMLButtonElement>(null);
  const rail = useRef<HTMLElement>(null);
  const more = useRef<HTMLAnchorElement>(null);
  const { selected, pending, side, top, format, year, panel } = useEditionFacets(props, filters);
  const heading = m.search_filters({}, o);
  const clear = m.favorites_filter_clear({}, o);
  const summary = selected.map((entry) => entry.text).join(' · ');
  const active = !!selected.length || !!query;
  const showFilters = side || top || !!selected.length;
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

  return (
    <div className="@container min-w-0 space-y-2" data-slot="edition-catalogue">
      {!mounted && <InlineSearch locale={locale} label={label} prompt={prompt} query={query} onSubmit={submit} />}
      <SubjectListSlot at="tools">{fullSearch}</SubjectListSlot>
      {showFilters && (
        <SubjectListSlot at="controls">
          <ReleaseFilterTrigger
            ref={trigger}
            locale={locale}
            open={!!draft}
            count={selected.length}
            onOpen={() => edit(filters)}
            compact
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
      <div
        className={
          side ? 'grid min-w-0 items-start gap-2 @3xl:grid-cols-[16.5rem_minmax(0,1fr)] @3xl:gap-6' : 'min-w-0'
        }
      >
        {side && (
          <aside
            ref={rail}
            tabIndex={-1}
            aria-label={heading}
            className="hidden min-w-0 space-y-3 border-e pe-5 @3xl:block"
          >
            <div className="flex min-h-10 items-center justify-between gap-2">
              <h3 className="font-semibold">{heading}</h3>
              {selected.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="ui-control-sm text-muted-foreground"
                  onClick={() => apply({})}
                >
                  {clear}
                </Button>
              )}
            </div>
            {panel(filters, 'side', apply)}
          </aside>
        )}
        <div className="min-w-0">
          {top && (
            <div className="hidden min-h-10 min-w-0 flex-wrap items-center gap-2 border-b pb-3 @3xl:flex">
              {format && panel(filters, 'top', apply)}
              {year && (
                <PublicationYear
                  locale={locale}
                  value={filters.year}
                  change={(value) => apply(changeEditionField(filters, 'year', value))}
                />
              )}
            </div>
          )}
          {selected.length > 0 && (
            <div
              className={'flex flex-wrap items-center gap-1.5 border-b pb-2 ' + (side ? '@3xl:hidden' : '@3xl:pt-2')}
            >
              {selected.map(({ field, label, text }) => (
                <FilterChip
                  key={field}
                  aria-label={m.board_watch_remove_choice({ field: label, name: text }, o)}
                  onClick={() => apply(changeEditionField(filters, field, ''))}
                >
                  {text}
                </FilterChip>
              ))}
              {!side && (
                <Button type="button" className="ui-control-sm" variant="ghost" onClick={() => apply({})}>
                  {clear}
                </Button>
              )}
            </div>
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
        </div>
      </div>
    </div>
  );
}
