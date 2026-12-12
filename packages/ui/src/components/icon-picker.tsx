'use client';

import { defaultFilter } from 'cmdk';
import { useMemo, useRef, useState, type ReactElement } from 'react';
import { uiCopyLocale } from '../i18n/copy';
import { Button } from '../shadcn/button';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '../shadcn/command';
import { useLocale } from './locale';
import { iconPickerPagination } from './icon-picker-messages';

export type IconSelection<Id extends string> = { readonly kind: 'icon'; readonly id: Id };

export type IconOption<Id extends string> = {
  readonly id: Id;
  readonly label: string;
  readonly keywords?: readonly string[];
  /** Installed UI, never an externally supplied SVG, class, URL or HTML fragment. */
  readonly glyph: ReactElement;
};

export type IconCatalogue<Id extends string> = {
  readonly options: readonly IconOption<Id>[];
  readonly resolve: (reference: unknown) => IconOption<Id> | undefined;
};

const iconId = /^[a-z][a-z0-9]*(?:[-:][a-z0-9]+)*$/u;
const pageSize = 24;

/** Builds one closed catalogue with exact ID lookup for selection and a host's reference readback. */
export function defineIconCatalogue<const Id extends string>(options: readonly IconOption<Id>[]): IconCatalogue<Id> {
  const index = new Map<string, IconOption<Id>>();
  for (const option of options) {
    if (option.id.length > 80 || !iconId.test(option.id) || !option.label.trim() || index.has(option.id))
      throw new RangeError('Invalid or duplicate icon catalogue entry');
    index.set(option.id, Object.freeze({ ...option }));
  }
  return Object.freeze({
    options: Object.freeze([...index.values()]),
    resolve: (reference: unknown) => (typeof reference === 'string' ? index.get(reference) : undefined),
  });
}

/** Reuses the shared accessible command selection for already-authorized, local icons. */
export function IconPicker<Id extends string>({
  catalogue,
  labels,
  onSelect,
}: {
  catalogue: IconCatalogue<Id>;
  labels: { readonly search: string; readonly empty: string };
  onSelect: (choice: IconSelection<Id>) => void;
}) {
  const locale = uiCopyLocale(useLocale().locale);
  const [previous, next, position] = iconPickerPagination[locale];
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const matches = useMemo(
    () =>
      query
        ? catalogue.options
            .map((option) => ({
              option,
              score: defaultFilter(option.id, query, [option.label, ...(option.keywords ?? [])]),
            }))
            .filter(({ score }) => score > 0)
            .sort((a, b) => b.score - a.score)
            .map(({ option }) => option)
        : catalogue.options,
    [catalogue, query],
  );
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  function move(target: number) {
    setPage(target);
    input.current?.focus({ preventScroll: true });
    if (list.current) list.current.scrollTop = 0;
  }
  return (
    <Command data-slot="icon-picker" label={labels.search} className="min-w-0 rounded-md border" shouldFilter={false}>
      <CommandInput
        ref={input}
        aria-label={labels.search}
        placeholder={labels.search}
        value={query}
        onValueChange={(value) => {
          setQuery(value);
          setPage(0);
          if (list.current) list.current.scrollTop = 0;
        }}
      />
      <CommandList ref={list} className="max-h-[min(19rem,45dvh)] min-w-0">
        <CommandEmpty asChild>
          <div role="option" aria-disabled="true">
            {labels.empty}
          </div>
        </CommandEmpty>
        {matches.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map((option) => (
          <CommandItem
            key={option.id}
            className="ui-touch-target"
            value={option.id}
            onSelect={(id) => {
              const selected = catalogue.resolve(id);
              if (selected) onSelect({ kind: 'icon', id: selected.id });
            }}
          >
            <span aria-hidden="true">{option.glyph}</span>
            <span className="min-w-0 [overflow-wrap:anywhere]">{option.label}</span>
          </CommandItem>
        ))}
      </CommandList>
      {pageCount > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 p-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ui-control-sm"
            disabled={currentPage === 0}
            onClick={() => move(currentPage - 1)}
          >
            {previous}
          </Button>
          <span aria-live="polite" className="text-xs text-muted-foreground">
            {position.replace('{page}', String(currentPage + 1)).replace('{pages}', String(pageCount))}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ui-control-sm"
            disabled={currentPage + 1 === pageCount}
            onClick={() => move(currentPage + 1)}
          >
            {next}
          </Button>
        </div>
      ) : null}
    </Command>
  );
}
