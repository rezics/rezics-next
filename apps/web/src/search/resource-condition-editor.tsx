import { useId, useLayoutEffect, useState, type ReactNode } from 'react';
import type { FilterDocument } from '@rezics/filter';
import { Field } from '@rezics/ui/shadcn/field';
import { RealmPicker, type RealmChoice } from '../community/realm-picker';
import { CollectionPicker, type CollectionChoice } from '../library/collections/collection-picker';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { localizedLabel } from './results';
import { conditionFieldIssues, type ConditionIssue } from './condition-editor-model';
import {
  requestResourceId,
  requestResourceKind,
  type RequestResourceInput,
  type RequestResourceKind,
} from './resource-condition-model';
import type { ConditionExtension } from './condition-editor';

type MessageOptions = { locale: (typeof locales)[number] };

function messageOptions(locale: string): MessageOptions {
  return { locale: locales.find((value) => value === locale) ?? 'en' };
}

function resourceLabel(kind: RequestResourceKind, options: MessageOptions) {
  return kind === 'collection' ? m.library_following_kind_collection({}, options) : m.realm_resource_label({}, options);
}

function unavailableCode(code: string) {
  return ['denied', 'forbidden', 'not_found', 'not_visible', 'resource_unavailable', 'unavailable'].includes(code);
}

type EditResource = (field: string, editing: boolean) => void;

function ResourceConditionFields({
  value,
  kind,
  pointer,
  issues,
  locale,
  input,
  edit,
  onChange,
}: {
  value: FilterDocument;
  kind: RequestResourceKind;
  pointer: string;
  issues: readonly ConditionIssue[];
  locale: string;
  input: RequestResourceInput;
  edit: EditResource;
  onChange(value: FilterDocument): void;
}) {
  const options = messageOptions(locale);
  const inputId = useId();
  // Removing an unfinished leaf or replacing its reader retires only this chooser.
  useLayoutEffect(() => () => edit(inputId, false), [inputId, edit]);
  const [choice, setChoice] = useState<RealmChoice | CollectionChoice | null>(null);
  const viewer = input.viewer ?? null;
  const errorId = `${inputId}-error`;
  const fieldPointer = `${pointer}/${kind}/id`;
  const fieldIssues = conditionFieldIssues(issues, fieldPointer).filter((entry) => entry.pointer === fieldPointer);
  const id = requestResourceId(value, kind) ?? '';
  const fieldLabel = resourceLabel(kind, options);
  const deliveredLabel = input.labels?.find((entry) => entry.kind === kind && entry.id === id);
  const resolvedLabel = deliveredLabel ? localizedLabel(deliveredLabel.labels, locale).text : '';
  const unavailable = fieldIssues.some(({ code }) => unavailableCode(code));

  const current = choice?.viewer === viewer && !unavailable ? choice : null;
  const props = {
    viewer,
    label: fieldLabel,
    hideLabel: true,
    errorId: fieldIssues.length > 0 ? errorId : undefined,
    onEditingChange: (editing: boolean) => edit(inputId, editing),
    onValueChange: (next: RealmChoice | CollectionChoice | null) => {
      setChoice(next);
      onChange({
        [kind]: { id: next ? ('realmId' in next ? next.realmId : next.id) : '' },
      } as unknown as FilterDocument);
    },
  };
  const title = unavailable ? '' : resolvedLabel;
  return (
    <Field
      data-invalid={fieldIssues.length > 0 || undefined}
      data-condition-field-pointer={fieldPointer}
      data-resource-kind={kind}
    >
      {kind === 'realm' ? (
        <RealmPicker
          {...props}
          source={input.realms}
          value={
            current && 'realmId' in current && current.realmId === id
              ? current
              : id
                ? { realmId: id, title, address: null, viewer }
                : null
          }
        />
      ) : (
        <CollectionPicker
          {...props}
          source={input.collections}
          value={
            current && 'id' in current && current.id === id ? current : id ? { id, title, detail: null, viewer } : null
          }
        />
      )}
      {fieldIssues.length > 0 && (
        <p id={errorId} className="text-sm text-destructive">
          {unavailable
            ? m.search_reader_condition_unsupported({ field: fieldLabel }, options)
            : fieldIssues[0]!.code === 'required'
              ? m.search_reader_condition_required({ field: fieldLabel }, options)
              : fieldIssues[0]!.code === 'invalid_type'
                ? m.search_reader_condition_type({ field: fieldLabel }, options)
                : fieldIssues[0]!.code === 'invalid_format'
                  ? m.search_reader_condition_format({ field: fieldLabel }, options)
                  : m.search_reader_condition_invalid({ field: fieldLabel }, options)}
        </p>
      )}
    </Field>
  );
}

export function createRequestResourceConditionExtension(
  input: RequestResourceInput,
  locale: string,
  edit: EditResource,
): ConditionExtension {
  const options = messageOptions(locale);
  const kinds: RequestResourceKind[] = ['collection', 'realm'];
  return {
    choices: kinds.map((kind) => ({
      label: `${m.condition_add({}, options)}: ${resourceLabel(kind, options)}`,
      value: { [kind]: { id: '' } } as unknown as FilterDocument,
    })),
    label(value, context) {
      const kind = requestResourceKind(value);
      return kind ? resourceLabel(kind, messageOptions(context?.locale ?? locale)) : undefined;
    },
    render(value, onChange, context): ReactNode {
      const kind = requestResourceKind(value);
      if (!kind || !context) return null;
      return (
        <ResourceConditionFields
          value={value}
          kind={kind}
          pointer={context.pointer}
          issues={context.issues}
          locale={context.locale}
          key={JSON.stringify([kind, input.viewer, context.locale])}
          input={input}
          edit={edit}
          onChange={onChange}
        />
      );
    },
  };
}
