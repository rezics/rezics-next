import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { cn } from '@rezics/ui/utils';
import { useId } from 'react';

type FilterField = {
  name: string;
  label: string;
  value: string;
  id?: string;
  className?: string;
};

export type CatalogueKeywordField = FilterField & {
  placeholder?: string;
  maxLength?: number;
};

export type CatalogueSelectField = FilterField & {
  options: readonly { value: string; label: string }[];
};

/** Submit the visible controls against the owner's cursor-free address. */
export function CatalogueFilterForm({
  action,
  committedKey,
  keyword,
  fields,
  hiddenFields,
  submitLabel,
  className,
}: {
  action: string;
  committedKey: string;
  keyword?: CatalogueKeywordField;
  fields: readonly CatalogueSelectField[];
  hiddenFields?: readonly (readonly [name: string, value: string])[];
  submitLabel: string;
  className?: string;
}) {
  const formId = useId();
  const fieldClass = 'grid min-w-0 gap-1.5 text-sm font-medium';
  return (
    <form
      key={JSON.stringify([action, committedKey])}
      action={action}
      method="get"
      className={cn('flex min-w-0 flex-wrap items-end gap-3', className)}
      data-slot="catalogue-filter-form"
    >
      {keyword && (
        <label className={cn(fieldClass, 'min-w-40 flex-1', keyword.className)}>
          {keyword.label}
          <Input
            id={keyword.id}
            name={keyword.name}
            type="search"
            defaultValue={keyword.value}
            placeholder={keyword.placeholder}
            maxLength={keyword.maxLength}
          />
        </label>
      )}
      {fields.map((field) => {
        const id = field.id ?? `${formId}-${field.name}`;
        return (
          <div key={field.name} className={cn(fieldClass, field.className)}>
            <label htmlFor={id}>{field.label}</label>
            <NativeSelect id={id} name={field.name} defaultValue={field.value} className="w-full font-normal">
              {field.options.map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        );
      })}
      <Button type="submit">{submitLabel}</Button>
      {hiddenFields?.map(([name, value], index) => (
        <input key={`${name}:${index}`} type="hidden" name={name} value={value} />
      ))}
    </form>
  );
}
