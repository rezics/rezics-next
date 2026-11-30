'use client';

import type { ReactElement } from 'react';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '../shadcn/command';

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
  return (
    <Command data-slot="icon-picker" label={labels.search} className="min-w-0 rounded-md border">
      <CommandInput aria-label={labels.search} placeholder={labels.search} />
      <CommandList className="max-h-[min(19rem,45dvh)] min-w-0">
        <CommandEmpty asChild>
          <div role="option" aria-disabled="true">
            {labels.empty}
          </div>
        </CommandEmpty>
        {catalogue.options.map((option) => (
          <CommandItem
            key={option.id}
            value={option.id}
            keywords={[option.label, ...(option.keywords ?? [])]}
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
    </Command>
  );
}
