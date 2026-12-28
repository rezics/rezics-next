import { useId, useState, type ReactNode } from 'react';
import { useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { copyFieldInputIsTooLong } from './copy-field-input';
import { CopyPlatformPicker } from './copy-edition-picker';
import { CatalogueField } from './library-identity-fields';
import { copiesQuery, validCopiesLocation, type CopiesLocationFilter } from './copies-query';

const exactMatch = {
  en: 'Exact match',
  de: 'Exakte Übereinstimmung',
  es: 'Coincidencia exacta',
  fr: 'Correspondance exacte',
  ja: '完全一致',
  ko: '정확히 일치',
  'zh-Hans': '完全匹配',
  'zh-Hant': '完全相符',
};

/** Native form encoding rewrites line endings. Preserve the exact saved text in the private GET. */
export function submitExactCopyLocation(form: HTMLFormElement, location: string) {
  const query = new URLSearchParams();
  for (const [name, value] of new FormData(form)) {
    if (typeof value === 'string') query.append(name, value);
  }
  query.set('location', location);
  window.location.assign(`${form.action}?${query}`);
}

/** Presentation state for retained controls and stories; it grants no transport capability. */
export type CopyInventoryOptions = {
  kinds: InventoryFacet;
  statuses: InventoryFacet;
};
type InventoryFacet = {
  state: 'available' | 'unavailable';
  choices: {
    id: string;
    label: string;
    labelLanguage?: string;
    meaning: 'available' | 'unsupported' | 'unavailable';
  }[];
};

function meaning(value: CopyInventoryOptions['kinds']['choices'][number]['meaning']) {
  switch (value) {
    case 'available':
      return m.library_copy_filter_available();
    case 'unsupported':
      return m.library_copy_filter_unsupported();
    case 'unavailable':
      return m.library_copy_filter_unavailable();
  }
}

function InventoryFilter({
  name,
  label,
  selected,
  facet,
}: {
  name: 'kind' | 'status';
  label: string;
  selected: string | null;
  facet: CopyInventoryOptions['kinds'] | undefined;
}) {
  const id = useId();
  const description = useId();
  const [value, setValue] = useState(selected ?? '');
  const choices = facet?.choices ?? [];
  const missing = value && !choices.some((choice) => choice.id === value);
  const inventoryOptions = [
    { value: null, label: m.library_copy_filter_any() },
    ...(missing ? [{ value, label: `${value} — ${m.library_copy_filter_unavailable()}` }] : []),
    ...choices.map((choice) => ({
      value: choice.id,
      label: `${choice.label} — ${meaning(choice.meaning)}`,
      lang: choice.labelLanguage,
    })),
  ];
  return (
    <Field className="min-w-0">
      <FieldLabel id={`${id}-label`} htmlFor={id}>
        {label}
      </FieldLabel>
      <Select<string, false>
        items={inventoryOptions}
        name={value ? name : undefined}
        value={value || null}
        onValueChange={(next) => setValue(next ?? '')}
      >
        <SelectTrigger
          id={id}
          aria-labelledby={`${id}-label`}
          aria-describedby={description}
          className="w-full min-w-0 max-w-full whitespace-normal data-[size=default]:h-auto [&_[data-slot=select-value]]:line-clamp-none"
        >
          <SelectValue className="min-w-0 wrap-anywhere" />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {inventoryOptions.map(({ value, label, ...itemProps }) => (
              <SelectItem
                key={value ?? ''}
                value={value}
                className="wrap-anywhere [&>:first-child]:min-w-0 [&>:first-child]:whitespace-normal"
                {...itemProps}
              >
                {label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <p id={description} className="text-sm text-muted-foreground">
        {facet?.state === 'available'
          ? choices.length
            ? m.library_copy_filter_history()
            : m.library_copy_filter_none()
          : m.library_copy_filter_options_unavailable()}
      </p>
    </Field>
  );
}

/** Native historical inventory choices are independent of the active create/edit profile. */
export function CopyInventoryFilters({
  subjectId,
  subjectTitle,
  kind,
  status,
  shelf,
  platformLabel,
  filterOptions,
  current,
}: {
  subjectId: string | null;
  subjectTitle?: ReactNode;
  kind: string | null;
  status: string | null;
  platformLabel?: string | undefined;
  shelf?: CopiesLocationFilter | undefined;
  filterOptions: CopyInventoryOptions | undefined;
  current: () => boolean;
}) {
  const router = useRouter({ warn: false });
  const [platformId, setPlatformId] = useState(shelf?.platformId ?? '');
  const modeId = useId();
  const locationId = useId();
  const [mode, setMode] = useState<'all' | 'exact' | 'unassigned'>(
    shelf?.locationState ?? (shelf?.location === undefined ? 'all' : 'exact'),
  );
  const [location, setLocation] = useState(shelf?.location ?? '');
  const validLocation = validCopiesLocation(location);
  if (!shelf && !filterOptions && !kind && !status) return null;
  return (
    <form
      method="get"
      action={`/${encodeURIComponent(getLocale())}/library/copies`}
      aria-label={m.library_copy_filters_active()}
      className="grid min-w-0 gap-4 sm:grid-cols-2 @min-[42rem]/copies:grid-cols-3"
      onSubmit={(event) => {
        if (!current() || (shelf && mode === 'exact' && !validLocation)) {
          event.preventDefault();
          return;
        }
        if (router && shelf) {
          event.preventDefault();
          const search = copiesQuery(Object.fromEntries(new FormData(event.currentTarget)));
          if (mode === 'exact') search.location = location;
          void router.navigate({ to: '/library/copies', search });
          return;
        }
        if (shelf && mode === 'exact') {
          event.preventDefault();
          submitExactCopyLocation(event.currentTarget, location);
        }
      }}
    >
      <div className="min-w-0 @min-[42rem]/copies:col-span-2">
        <CatalogueField
          key={subjectId}
          label={m.library_copy_edition()}
          name="subjectId"
          current={subjectId ?? undefined}
        >
          {subjectId ? (
            <>
              {subjectTitle ?? m.library_subject_unavailable()}{' '}
              <ResourceIdentifier value={subjectId} label={m.library_copy_edition()} />
            </>
          ) : null}
        </CatalogueField>
      </div>
      {platformId ? <input type="hidden" name="platformId" value={platformId} /> : null}
      <CopyPlatformPicker
        id={platformId}
        label={shelf?.platformId === platformId ? platformLabel : undefined}
        onChange={(id) => current() && setPlatformId(id)}
      />
      {filterOptions || kind ? (
        <InventoryFilter
          key={`kind:${kind}`}
          name="kind"
          label={m.library_copy_kind()}
          selected={kind}
          facet={filterOptions?.kinds}
        />
      ) : null}
      {filterOptions || status ? (
        <InventoryFilter
          key={`status:${status}`}
          name="status"
          label={m.library_copy_status()}
          selected={status}
          facet={filterOptions?.statuses}
        />
      ) : null}
      {shelf ? (
        <div className="min-w-0 space-y-2 sm:col-span-2 @min-[42rem]/copies:col-span-1">
          <Field>
            <FieldLabel htmlFor={modeId}>{m.library_copy_location()}</FieldLabel>
            <ChoiceField<'all' | 'exact' | 'unassigned'>
              id={modeId}
              value={mode}
              onValueChange={setMode}
              items={[
                { value: 'all', label: m.library_copy_filter_any() },
                { value: 'exact', label: exactMatch[getLocale()] },
                { value: 'unassigned', label: m.catalogue_terms_absent() },
              ]}
            />
          </Field>
          {mode === 'unassigned' ? <input type="hidden" name="locationState" value="unassigned" /> : null}
          {mode === 'exact' ? (
            <Field>
              <FieldLabel htmlFor={locationId}>{exactMatch[getLocale()]}</FieldLabel>
              <Textarea
                id={locationId}
                name="location"
                value={location}
                rows={2}
                autoComplete="off"
                aria-invalid={!validLocation || undefined}
                aria-describedby={`${locationId}-hint`}
                onChange={(event) => setLocation(event.currentTarget.value)}
              />
              <p id={`${locationId}-hint`} className={validLocation ? 'text-muted-foreground' : 'text-destructive'}>
                {validLocation
                  ? m.library_copy_field_input_location_limit()
                  : copyFieldInputIsTooLong('location', location)
                    ? m.library_copy_field_input_location_too_long()
                    : m.library_copies_address_filter_invalid()}
              </p>
            </Field>
          ) : null}
        </div>
      ) : null}
      <Button type="submit" variant="outline" className="ui-control col-span-full justify-self-start">
        {m.library_copy_filter_apply()}
      </Button>
    </form>
  );
}
