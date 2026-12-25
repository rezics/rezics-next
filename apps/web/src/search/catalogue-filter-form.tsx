import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { cn } from '@rezics/ui/utils';
import { useId, type ReactNode, type Ref } from 'react';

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

type CatalogueTextField = CatalogueKeywordField & {
  type?: 'search' | 'text';
  pattern?: string;
};

export type CatalogueSelectField = FilterField & {
  options: readonly { value: string; label: string }[];
};

const fieldClass = 'grid min-w-0 gap-1.5 text-sm font-medium';

export function CatalogueFilterTextField({
  name,
  label,
  value,
  id,
  className,
  placeholder,
  maxLength,
  type = 'text',
  pattern,
}: CatalogueTextField) {
  return (
    <label className={cn(fieldClass, className)}>
      {label}
      <Input
        id={id}
        name={name}
        type={type}
        defaultValue={value}
        placeholder={placeholder}
        maxLength={maxLength}
        pattern={pattern}
        className="ui-touch-target min-w-0"
      />
    </label>
  );
}

/** Submit the catalogue controls against the owner's cursor-free address. */
export function CatalogueFilterForm({
  ref,
  action,
  committedKey,
  keyword,
  fields,
  hiddenFields,
  submitLabel,
  submitClassName,
  onCommit,
  className,
  children,
}: {
  ref?: Ref<HTMLFormElement>;
  action: string;
  committedKey: string;
  keyword?: CatalogueKeywordField;
  fields?: readonly CatalogueSelectField[];
  hiddenFields?: readonly (readonly [name: string, value: string])[];
  submitLabel: string;
  submitClassName?: string;
  onCommit?: (data: FormData) => void;
  className?: string;
  children?: ReactNode;
}) {
  const formId = useId();
  return (
    <form
      ref={ref}
      key={JSON.stringify([action, committedKey])}
      action={action}
      method="get"
      onSubmit={
        onCommit &&
        ((event) => {
          event.preventDefault();
          onCommit(new FormData(event.currentTarget));
        })
      }
      className={cn('flex min-w-0 flex-wrap items-end gap-3', className)}
      data-slot="catalogue-filter-form"
    >
      {keyword && (
        <CatalogueFilterTextField {...keyword} type="search" className={cn('min-w-40 flex-1', keyword.className)} />
      )}
      {fields?.map((field) => {
        const id = field.id ?? `${formId}-${field.name}`;
        return (
          <div key={field.name} className={cn(fieldClass, field.className)}>
            <label htmlFor={id}>{field.label}</label>
            <NativeSelect id={id} name={field.name} defaultValue={field.value} className="w-full font-normal [&>select]:ui-touch-target">
              {field.options.map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        );
      })}
      {children}
      <Button type="submit" className={cn('ui-touch-target', submitClassName)}>
        {submitLabel}
      </Button>
      {hiddenFields?.map(([name, value], index) => (
        <input key={`${name}:${index}`} type="hidden" name={name} value={value} />
      ))}
    </form>
  );
}
