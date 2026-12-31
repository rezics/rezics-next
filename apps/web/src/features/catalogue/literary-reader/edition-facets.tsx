import { useQueries } from '@tanstack/react-query';
import {
  activeFilterClass,
  FilterGroup,
  FilterOption,
  FilterPanel,
  type FilterPlacement,
} from '@rezics/ui/filter-panel';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Check, ChevronDown } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { advanceTrail, startTrail, type PageTrail } from '../../../search/visited-pages';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { readRefinement } from '../../../search/refinement/server';
import type { SearchLoaderDeps } from '../../../search/search-params';
import { sessionCsrfToken } from '../../../session/query';
import { languageName } from '../../../subject/language';
import { pageText } from '../../pages/shared';
import type { EditionSearch } from './edition-filter-visit';
import { editionFields, type EditionFilters, type EditionField } from './edition-history';
import { literaryStyle } from './style';

export type EditionFacetScope = {
  work: string;
  locale: Locale;
  facets: readonly string[];
  reader: string;
  revoke(): void;
};
const choices = ['language', 'publisher', 'format'] as const;
type Choice = (typeof choices)[number];
type NamedOption = { value: string; text: string };
const labels = {
  language: m.catalogue_file_language,
  publisher: m.literary_edition_catalogue_publisher,
  format: m.literary_edition_compare_format,
  year: m.literary_edition_year,
};

export function changeEditionField(filters: EditionFilters, field: EditionField, value: string) {
  const next = { ...filters };
  if (value) next[field] = value;
  else delete next[field];
  return next;
}

/** Only text and user facets can change. A cursor is valid for one particular submitted predicate. */
export function editionRequest(work: string, { query = '', year, cursor, ...values }: EditionSearch): SearchLoaderDeps {
  const facets: SearchLoaderDeps['facets'] = { 'schema:exampleOfWork': [work] };
  for (const key of choices) if (values[key]) facets[editionFields[key]] = [values[key]];
  return {
    type: 'bf:Instance',
    query,
    facets,
    ...(year && { ranges: { [editionFields.year]: { gte: Number(year), lte: Number(year) } } }),
    sort: undefined,
    cursor,
  };
}

// Year is a numeric range in Search. A page of results cannot supply a complete year menu.
export function validYear(value: string | undefined) {
  return !value || /^[1-9]\d{0,3}$/u.test(value);
}

function YearInput({
  value,
  change,
  locale,
}: {
  value?: string | undefined;
  change(value: string): void;
  locale: Locale;
}) {
  const error = useId();
  const invalid = !validYear(value);
  const field = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const group = field.current;
    if (invalid && group?.contains(group.ownerDocument.activeElement)) group.scrollIntoView({ block: 'nearest' });
  }, [invalid]);
  return (
    <div ref={field} className="min-w-0 max-w-40 scroll-mb-24 space-y-1">
      <Input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={m.literary_edition_year({}, { locale })}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? error : undefined}
        placeholder={m.library_state_all({}, { locale })}
        value={value ?? ''}
        onChange={(event) => change(event.target.value.trim())}
        className="rounded-md tabular-nums"
      />
      {invalid && (
        <p id={error} role="alert" className="text-sm text-destructive">
          {m.literary_edition_year_error({}, { locale })}
        </p>
      )}
    </div>
  );
}

export function PublicationYear({
  value,
  change,
  locale,
}: {
  value?: string | undefined;
  change(value: string): void;
  locale: Locale;
}) {
  const [open, setOpen] = useState(false);
  const [draft, edit] = useState('');
  const o = { locale };
  const label = m.literary_edition_year({}, o);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) edit(value ?? '');
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            className={'ui-control-sm ms-auto rounded-md px-2 ' + (value ? activeFilterClass : '')}
          />
        }
      >
        {value && <Check aria-hidden />}
        {label}
        {value && ' · ' + value}
        <ChevronDown aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-fit max-w-[90vw]">
        <PopoverTitle>{label}</PopoverTitle>
        <form
          className="flex flex-wrap items-start gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!validYear(draft)) return;
            change(draft);
            setOpen(false);
          }}
        >
          <YearInput locale={locale} value={draft} change={edit} />
          <Button className="ui-control" type="submit" disabled={!validYear(draft)}>
            {m.search_apply({}, o)}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function useWorkFacets({ facets, reader, locale, work, revoke }: EditionFacetScope) {
  const instance = useId();
  const available = choices.filter((key) => facets.includes(editionFields[key]));
  // The first windows share one request. Moving through one vocabulary never advances the hits
  // or reads another property's continuation. Keep only that property's active page and a short trail.
  const [pages, turn] = useState<Partial<Record<Choice, { cursor: string; trail: PageTrail }>>>({});
  const extra = available.filter((field) => pages[field]);
  const requests = [
    available.map((field) => ({ property: editionFields[field], size: 12 })),
    ...extra.map((field) => [{ property: editionFields[field], size: 12, cursor: pages[field]!.cursor }]),
  ];
  const results = useQueries({
    queries: requests.map((fields) => ({
      queryKey: ['edition-catalogue-facets', reader, instance, work, locale, fields],
      enabled: !!fields.length,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        readRefinement({
          data: {
            reader,
            locale,
            query: '',
            conditions: { type: 'bf:Instance', facetValues: { 'schema:exampleOfWork': [work] } },
            facets: fields,
          },
          headers: { 'X-CSRF-Token': sessionCsrfToken() ?? '' },
          signal,
        }),
      retry: false,
      staleTime: Infinity,
      gcTime: 0,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      throwOnError: false,
    })),
  });
  const refused = results.some(
    ({ data }) =>
      data &&
      data.status !== 'ready' &&
      (data.status === 'refused' || data.httpStatus === 401 || data.httpStatus === 403),
  );
  useLayoutEffect(() => {
    if (refused) revoke();
  }, [refused, revoke]);
  const failed = results.find(({ isError, data }) => isError || (data && data.status !== 'ready'));
  const waiting = useRetryWait(failed?.data && 'retryAt' in failed.data ? failed.data.retryAt : undefined);
  const pending = !!available.length && results.some(({ isPending }) => isPending);
  const o = { locale };
  const groups = available.map((field) => {
    const page = pages[field];
    const result = results[page ? 1 + extra.indexOf(field) : 0]!;
    const status = result.data;
    const facet =
      status?.status === 'ready' ? status.page.facets.find((row) => row.property === editionFields[field]) : undefined;
    const options = (facet?.values ?? []).flatMap(({ value, labels }) => {
      const text = field === 'language' ? languageName(value, locale) : pageText(labels, locale).text;
      return text ? [{ value, text }] : [];
    });
    const peers = identityPeers(
      options,
      (option) => option.value,
      (option) => [option.text],
    );
    for (const option of options)
      if (peers.has(option.value)) option.text += ' · ' + shortenIdentifier(option.value, peers.get(option.value));
    const paging = (page || facet?.next) && (
      <div className="basis-full">
        <VisitedPageNavigation
          locale={locale}
          section={labels[field]({}, o)}
          current={page?.cursor}
          trail={page?.trail}
          busy={result.isFetching}
          offered={facet?.next}
          onSelect={(target, move, trigger) => {
            trigger.closest<HTMLElement>('[data-filter-group]')?.focus();
            turn((state) => {
              const next = { ...state };
              if (target)
                next[field] = {
                  cursor: target,
                  trail: advanceTrail(page?.trail ?? startTrail(undefined), page?.cursor, target, move),
                };
              else delete next[field];
              return next;
            });
          }}
        />
      </div>
    );
    return { field, options, paging };
  });
  const notice = pending ? (
    <p role="status" className={literaryStyle.muted}>
      {m.discovery_loading({}, o)}
    </p>
  ) : failed ? (
    <div className={literaryStyle.muted}>
      <p role="status">{m.search_reader_facets_unavailable({}, o)}</p>
      <Button
        type="button"
        variant="link"
        className="ui-control-sm px-0"
        disabled={waiting || failed.isFetching}
        onClick={() => void failed.refetch()}
      >
        {m.subject_section_retry({}, o)}
      </Button>
    </div>
  ) : null;
  return { groups, notice, year: facets.includes(editionFields.year), pending };
}

export function useEditionFacets(props: EditionFacetScope, filters: EditionFilters) {
  const { locale } = props;
  const o = { locale };
  const { groups, notice, year, pending } = useWorkFacets(props);
  // A vocabulary turn replaces its window. Keep names only for this visit's active and draft
  // choices, never in a route or a history bookmark.
  const [remembered, remember] = useState<Partial<Record<Choice, NamedOption[]>>>({});
  function optionText(field: Choice, value: string) {
    const options = groups.find((group) => group.field === field)?.options;
    return (
      options?.find((option) => option.value === value)?.text ||
      remembered[field]?.find((option) => option.value === value)?.text ||
      (field === 'language' ? languageName(value, locale) : undefined) ||
      m.literary_edition_absent({}, o) + ' · ' + shortenIdentifier(value)
    );
  }
  const selected = (Object.keys(filters) as EditionField[]).map((field) => {
    const value = filters[field]!;
    const label = labels[field]({}, o);
    const text = field === 'year' ? value : optionText(field, value);
    return { field, text, label };
  });
  const has = (field: Choice) =>
    !!filters[field] || groups.some((group) => group.field === field && (group.options.length || group.paging));
  const side = has('language') || has('publisher') || !!notice;
  const top = has('format') || year;
  function panel(value: EditionFilters, placement: FilterPlacement, change: (next: EditionFilters) => void) {
    return (
      <FilterPanel placement={placement} className={placement === 'top' ? 'min-w-0 flex-1' : undefined}>
        {groups.map(({ field, options, paging }) => {
          if (placement !== 'stack' && (placement === 'top') !== (field === 'format')) return null;
          if (!options.length && !value[field] && !paging) return null;
          const selected = value[field];
          const offPage = selected && !options.some((option) => option.value === selected);
          const choices =
            field === 'publisher' ? [...options] : [{ value: '', text: m.library_state_all({}, o) }, ...options];
          if (offPage)
            choices.unshift({
              value: selected,
              text: optionText(field, selected),
            });
          return (
            <FilterGroup
              key={field}
              tabIndex={-1}
              label={labels[field]({}, o)}
              layout={field === 'publisher' ? 'list' : 'auto'}
              className={
                placement === 'top'
                  ? 'grid-cols-[auto_minmax(0,1fr)] gap-3'
                  : placement === 'stack'
                    ? 'max-sm:py-2.5'
                    : undefined
              }
            >
              {choices.map((option) => (
                <FilterOption
                  key={option.value}
                  unrestricted={!option.value}
                  className={
                    field === 'language' && locale.startsWith('zh')
                      ? 'basis-[29%] gap-0.5 px-0.5'
                      : placement === 'top'
                        ? 'min-w-12'
                        : undefined
                  }
                  selected={(value[field] ?? '') === option.value}
                  onClick={() => {
                    const next = value[field] === option.value ? '' : option.value;
                    if (next)
                      remember((names) => ({
                        ...names,
                        [field]: [
                          option,
                          ...(names[field] ?? []).filter(
                            (item) => item.value === filters[field] && item.value !== next,
                          ),
                        ],
                      }));
                    change(changeEditionField(value, field, next));
                  }}
                >
                  {option.text}
                </FilterOption>
              ))}
              {paging}
            </FilterGroup>
          );
        })}
        {placement === 'stack' && year && (
          <div className="flex items-start justify-between gap-2 py-3 [&>span]:pt-2.5">
            <span className="text-sm font-semibold">{labels.year({}, o)}</span>
            <YearInput
              locale={locale}
              value={value.year}
              change={(year) => change(changeEditionField(value, 'year', year))}
            />
          </div>
        )}
        {placement !== 'top' && notice}
      </FilterPanel>
    );
  }
  return { pending, selected, side, top, year, format: has('format'), panel };
}
