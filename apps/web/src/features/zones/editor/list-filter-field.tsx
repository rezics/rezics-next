import { ResourceIdentifier } from '../../../resource-identifier';
import type { CustomField } from '@puckeditor/core';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { createContext, useContext, useEffect, useId, useState } from 'react';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import type { ConditionMetadata } from '../../../search/contracts/condition-metadata';
import { resolveConditionEntityLabels, searchConditionEntities } from '../../../search/condition-entity';
import { presentationMessageOptions } from '../../pages/curate-view-editor-messages';
import { editListConditions, exactItem, listConditions, listProperties, matchesListProperty } from './list-filter';

export const ListMetadata = createContext<ConditionMetadata | undefined>(undefined);
type FilterField = CustomField<string> & { block: string; types: string[]; locale: string };
type FilterInput = Parameters<CustomField<string>['render']>[0];

function ItemLabel({
  id,
  peers,
  targets,
  locale,
  release,
}: {
  id: string;
  peers: readonly string[];
  targets: readonly string[];
  locale: string;
  release: string;
}) {
  const options = presentationMessageOptions(locale);
  const [label, setLabel] = useState<string | null>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLabel(undefined);
    void resolveConditionEntityLabels([id], targets, { locale, release, available: true }, signal).then(
      (result) => {
        if (!signal.aborted) setLabel(result.labels[id.toLowerCase()]?.label ?? null);
      },
      () => {
        if (!signal.aborted) setLabel(null);
      },
    );
    return () => controller.abort();
  }, [id, targets, locale, release, retry]);
  if (label === null)
    return (
      <>
        {m.condition_entity_label_unavailable({}, options)}{' '}
        <ResourceIdentifier value={id} peers={peers} locale={locale} />
        <Button className="ui-control-sm" type="button" variant="link" size="sm" onClick={() => setRetry(retry + 1)}>
          {m.zone_editor_retry({}, options)}
        </Button>
      </>
    );
  return <bdi>{label ?? m.condition_entity_resolving({}, options)}</bdi>;
}

function ItemConditions({ field, value, onChange, readOnly }: FilterInput) {
  const metadata = useContext(ListMetadata);
  const { locale, types } = field as FilterField;
  const options = presentationMessageOptions(locale);
  const fieldId = useId();
  const [draft, setDraft] = useState<{ source: string; property: string; replace?: number; invalid?: boolean }>();
  const source = value ?? '';
  const pending = draft?.source === source ? draft : undefined;
  const replace = pending?.replace;
  const property = pending?.property ?? '';
  if (!metadata?.digest) return <p role="status">{m.condition_metadata_unavailable({}, options)}</p>;
  const release = metadata.digest;
  const conditions = listConditions(value);
  if (!conditions) return <p role="alert">{m.condition_invalid({}, options)}</p>;
  const choices = listProperties(metadata, types, locale);
  const selected = choices.find((choice) => choice.value === property);
  const items = conditions.flatMap((condition, index) => {
    const item = exactItem(condition);
    const choice = choices.find((entry) => entry.value === item?.property);
    return item && choice ? [{ index, choice, id: item.id }] : [];
  });

  const change = (index: number, item?: EntityPickerSubject) => {
    if (readOnly || (item && !selected)) return;
    const next = editListConditions(metadata, types, conditions, index, item && { item, property: selected! });
    if (next === null) {
      setDraft({ ...pending, source, property, invalid: true });
      return;
    }
    setDraft(undefined);
    onChange(next);
  };

  return (
    <div className="grid min-w-0 gap-2">
      <p className="text-muted-foreground">{m.zone_list_intersection({}, options)}</p>
      {items.map(({ index, choice, id }) => (
        <div
          key={JSON.stringify([index, choice.value, id])}
          className="space-y-1"
          role="group"
          aria-labelledby={`${fieldId}-${index}`}
        >
          <p id={`${fieldId}-${index}`} role="status">
            <strong>{choice.label}</strong> ·{' '}
            <ItemLabel
              id={id}
              peers={items.map((item) => item.id)}
              targets={choice.targets}
              locale={locale}
              release={release}
            />
          </p>
          <div className="flex flex-wrap gap-1">
            <Button
              className="ui-control-sm"
              type="button"
              size="sm"
              variant="outline"
              disabled={readOnly}
              aria-pressed={replace === index}
              onClick={() => {
                setDraft(replace === index ? undefined : { source, property: choice.value, replace: index });
              }}
            >
              {replace === index ? m.action_cancel({}, options) : m.catalogue_terms_replace({}, options)}
            </Button>
            <Button
              className="ui-control-sm"
              type="button"
              size="sm"
              variant="ghost"
              disabled={readOnly}
              onClick={() => change(index)}
            >
              {m.condition_remove({}, options)}
            </Button>
          </div>
        </div>
      ))}
      {items.length < conditions.length && <p>{m.zone_list_other({}, options)}</p>}
      {replace === undefined && (
        <>
          <label htmlFor={fieldId}>{m.condition_add_statement({}, options)}</label>
          <NativeSelect
            id={fieldId}
            className="w-full min-w-0 max-w-full"
            value={property}
            disabled={readOnly || !choices.length}
            onChange={(event) => setDraft({ source, property: event.currentTarget.value })}
          >
            <NativeSelectOption value="">
              {choices.length ? m.refinement_choose_property({}, options) : m.zone_editor_no_options({}, options)}
            </NativeSelectOption>
            {choices.map(({ value, label }) => (
              <NativeSelectOption key={value} value={value}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </>
      )}
      {selected && (
        <EntityPicker
          key={JSON.stringify([value, property, replace])}
          label={selected.label}
          placeholder={replace === undefined ? m.condition_choose_value({}, options) : selected.label}
          src={coverSrc}
          disabled={!!readOnly}
          value={[]}
          search={async (text, signal) => {
            const results = await searchConditionEntities(
              text,
              selected.targets,
              { locale, release, available: true },
              signal,
            );
            return results.filter((item) => matchesListProperty(metadata, selected, item));
          }}
          onValueChange={([item]) => {
            if (item) change(replace ?? conditions.length, item);
          }}
        />
      )}
      {pending?.invalid && <p role="alert">{m.zone_list_invalid({}, options)}</p>}
    </div>
  );
}

const ListFilter: CustomField<string>['render'] = (input) => {
  const { block, types, locale } = input.field as FilterField;
  const metadata = useContext(ListMetadata);
  const options = presentationMessageOptions(locale);
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0" data-list-filter>
      <NativeDisclosure
        label={m.zone_list_conditions({}, options)}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        {open && <ItemConditions key={JSON.stringify([block, locale, types, metadata?.digest])} {...input} />}
      </NativeDisclosure>
      <NativeDisclosure label={m.zone_list_advanced({}, options)}>
        <Textarea
          aria-label={m.zone_list_advanced({}, options)}
          name={input.name}
          value={input.value ?? ''}
          readOnly={input.readOnly}
          onChange={(event) => input.onChange(event.currentTarget.value)}
        />
      </NativeDisclosure>
    </div>
  );
};

export function listFilterField(block: string, types: { value: string }[], locale: string): FilterField {
  return { type: 'custom', block, types: types.map((entry) => entry.value), locale, render: ListFilter };
}
