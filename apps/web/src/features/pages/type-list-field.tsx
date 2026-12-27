import type { CustomField } from '@puckeditor/core';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useId } from 'react';
import { m } from '../../paraglide/messages.js';
import { presentationMessageOptions } from './curate-view-editor-messages';

type TypeField = CustomField<string> & {
  shortcuts: { value: string; label: string }[];
};

const TypeListValue: CustomField<string>['render'] = ({ field, name, value, onChange, readOnly }) => {
  const id = useId();
  const { shortcuts } = field as TypeField;
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      <label htmlFor={id}>{field.label}</label>
      <Input
        id={id}
        name={name}
        value={value ?? ''}
        readOnly={readOnly}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
      <div className="flex flex-wrap gap-1">
        {shortcuts.map((shortcut) => (
          <Button
            className="ui-control-sm"
            key={shortcut.value}
            type="button"
            size="sm"
            variant={value === shortcut.value ? 'default' : 'outline'}
            aria-pressed={value === shortcut.value}
            disabled={readOnly}
            onClick={() => onChange(shortcut.value)}
          >
            {shortcut.label}
          </Button>
        ))}
      </div>
    </div>
  );
};

export function typeListItems(locale: string) {
  const options = presentationMessageOptions(locale);
  const typeField: TypeField = {
    type: 'custom',
    label: m.curation_type({}, options),
    shortcuts: [
      { value: 'schema:VideoGame', label: m.discover_games({}, options) },
      { value: 'schema:Book', label: m.bd_list_book({}, options) },
      { value: 'bf:Instance', label: m.bd_list_edition({}, options) },
    ],
    render: TypeListValue,
  };
  return {
    label: m.bd_list_types({}, options),
    defaultItemProps: { value: typeField.shortcuts[0]!.value },
    arrayFields: { value: typeField },
    getItemSummary: ({ value }: { value: string }) => {
      if (typeof value !== 'string' || !value) return typeField.label;
      return typeField.shortcuts.find((shortcut) => shortcut.value === value)?.label ?? value;
    },
  };
}
