import { useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { BookOpen, Clapperboard, Gamepad2, Tv, X } from 'lucide-react';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { pickText } from '@rezics/composition';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import {
  conditionEntityRequestIdentity,
  resolveConditionEntityLabels,
  searchConditionEntities,
  type ConditionEntityContext,
} from './condition-entity';
import type { ConditionMetadata } from './contracts/condition-metadata';
import type { SearchPageData } from './search-query-contract';
import { otherSelectedWorkRoles, quickWorkTypes, sharedWorkRoles } from './work-filter-roles';

const icons = {
  'schema:Book': BookOpen,
  'schema:TVSeries': Tv,
  'schema:Movie': Clapperboard,
  'schema:VideoGame': Gamepad2,
};

type Props = {
  locale: string;
  metadata: ConditionMetadata;
  type: string | undefined;
  scopeTypes?: readonly string[] | undefined;
  lookup: ConditionEntityContext | undefined;
  facets: Record<string, string[]>;
  labels: SearchPageData['selectedFacetLabels'];
  onType: (type: string | undefined) => void;
  onPeople: (role: string, ids: string[]) => void;
};

export function WorkFilters({ locale, metadata, type, scopeTypes, lookup, facets, labels, onType, onPeople }: Props) {
  const o = { locale: locale as never };
  const [selectedRole, setRole] = useState('');
  const id = useId();
  const roles = useMemo(
    () =>
      sharedWorkRoles(metadata, type ? [type] : (scopeTypes ?? [])).filter(
        (property) => pickText(metadata.properties[property]?.labels ?? {}, locale).text,
      ),
    [locale, metadata, scopeTypes, type],
  );
  const role = roles.includes(selectedRole) ? selectedRole : (roles.find((key) => facets[key]?.length) ?? roles[0]);
  const pickerName =
    roles.length === 1 && role
      ? pickText(metadata.properties[role]?.labels ?? {}, locale).text
      : m.search_work_credit_name({}, o);
  const targets = role ? metadata.properties[role]?.targets : undefined;
  const choices = quickWorkTypes.filter(
    (id) =>
      (!scopeTypes || scopeTypes.includes(id)) &&
      metadata.types[id] &&
      pickText(metadata.types[id].labels ?? {}, locale).text,
  );
  if (!choices.length && !role) return null;
  return (
    <section data-slot="quick-work-filters" className="min-w-0 max-w-2xl space-y-5">
      {choices.length > 0 && (choices.length > 1 || !scopeTypes) && (
        <FieldSet className="min-w-0 gap-2">
          <FieldLegend id={`${id}-category`} className="mb-0">
            {m.search_work_category({}, o)}
          </FieldLegend>
          <ToggleGroup
            aria-labelledby={`${id}-category`}
            variant="outline"
            size="lg"
            value={type ? [type] : []}
            onValueChange={(selected) => onType(selected[0])}
            className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-fit sm:flex-wrap"
          >
            {choices.map((choice) => {
              const Icon = icons[choice];
              const label = pickText(metadata.types[choice]?.labels ?? {}, locale);
              return (
                <ToggleGroupItem
                  key={choice}
                  value={choice}
                  className="h-auto min-h-10 min-w-0 justify-start gap-2 py-2 whitespace-normal text-start aria-pressed:border-foreground aria-pressed:bg-muted pointer-coarse:min-h-11 sm:justify-center"
                >
                  <Icon className="size-4" aria-hidden="true" />
                  <span lang={label.lang ?? undefined} className="first-letter:uppercase">
                    {label.text}
                  </span>
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
        </FieldSet>
      )}
      {role && targets?.length && lookup ? (
        <div
          className={
            roles.length > 1
              ? 'grid min-w-0 items-start gap-3 sm:grid-cols-[minmax(8rem,12rem)_minmax(0,1fr)]'
              : 'min-w-0'
          }
        >
          {roles.length > 1 && (
            <Field className="min-w-0 gap-1.5">
              <FieldLabel htmlFor={id}>{m.subject_credit_role({}, o)}</FieldLabel>
              <Select
                value={role}
                onValueChange={(value) => value && setRole(value)}
                items={roles.map((value) => ({
                  value,
                  label: pickText(metadata.properties[value]?.labels ?? {}, locale).text,
                }))}
              >
                <SelectTrigger id={id} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((property) => (
                    <SelectItem key={property} value={property}>
                      {pickText(metadata.properties[property]?.labels ?? {}, locale).text}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <CreditPicker
            key={conditionEntityRequestIdentity(type ?? '', role, targets, lookup)}
            name={pickerName}
            lookup={lookup}
            locale={locale}
            role={role}
            targets={targets}
            ids={facets[role] ?? []}
            labels={labels[role] ?? {}}
            onPeople={onPeople}
          />
        </div>
      ) : null}
      {otherSelectedWorkRoles(facets, role).map((property) => {
        const count = facets[property]!.length;
        const label =
          pickText(metadata.properties[property]?.labels ?? {}, locale).text ||
          m.search_constraint_identity_value_unavailable({}, o);
        return (
          <Button
            size="sm"
            variant="outline"
            key={property}
            type="button"
            onClick={() => onPeople(property, [])}
            aria-label={m.search_empty_remove_facet({ value: label }, o)}
            className="me-2 rounded-full"
          >
            {label} ({new Intl.NumberFormat(locale).format(count)})
            <X className="size-3.5" aria-hidden="true" />
          </Button>
        );
      })}
    </section>
  );
}

function CreditPicker({
  name,
  lookup,
  locale,
  role,
  targets,
  ids,
  labels,
  onPeople,
}: {
  name: string;
  lookup: ConditionEntityContext;
  locale: string;
  role: string;
  targets: readonly string[];
  ids: readonly string[];
  labels: SearchPageData['selectedFacetLabels'][string];
  onPeople: Props['onPeople'];
}) {
  const inputId = useId();
  const [chosen, setChosen] = useState<EntityPickerSubject[]>([]);
  const o = { locale: locale as never };
  const missing = ids.filter((id) => !labels[id]?.text && !chosen.some((entry) => entry.id === id));
  const resolved = useQuery({
    queryKey: ['work-credit-labels', conditionEntityRequestIdentity('', role, targets, lookup), missing],
    queryFn: ({ signal }) => resolveConditionEntityLabels(missing, targets, lookup, signal),
    enabled: lookup.available && missing.length > 0,
    retry: false,
    gcTime: 0,
  });
  const value = ids.map(
    (id) =>
      chosen.find((person) => person.id === id) ?? {
        id,
        title:
          labels[id]?.text ||
          resolved.data?.labels[id.toLowerCase()]?.label ||
          m.search_constraint_identity_value_unavailable({}, o),
        cover: null,
        types: [],
        typeLabel: '',
      },
  );
  return (
    <Field className="min-w-0 gap-1.5">
      <FieldLabel htmlFor={inputId} className="first-letter:uppercase">
        {name}
      </FieldLabel>
      <EntityPicker
        inputId={inputId}
        multiple
        value={value}
        src={coverSrc}
        disabled={!lookup.available}
        label={name}
        placeholder={m.search_work_credit_placeholder({}, o)}
        search={(text, signal) => searchConditionEntities(text, targets, lookup, signal)}
        onValueChange={(entries) => {
          setChosen(entries);
          onPeople(
            role,
            entries.map(({ id }) => id),
          );
        }}
      />
    </Field>
  );
}
