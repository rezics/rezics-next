import { pageOptionLineage, type PageField, type PageOption } from '@rezics/blog';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';

export function Toggle({
  checked,
  disabled = false,
  onChange,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Field orientation="horizontal" className="min-h-11 min-w-0 gap-2">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(next) => onChange(next === true)} />
      <FieldLabel
        htmlFor={id}
        className="min-h-11 min-w-0 flex-1 cursor-pointer items-center py-1 text-sm font-normal whitespace-normal wrap-anywhere"
      >
        {children}
      </FieldLabel>
    </Field>
  );
}

export function lineage(field: PageField, option: PageOption) {
  return pageOptionLineage(field, option) ?? [option];
}

export function optionLabel(field: PageField, option: PageOption) {
  return lineage(field, option)
    .map((node) => node.label)
    .join(' › ');
}

export function optionText(field: PageField, option: PageOption, writer = false) {
  const inherited = writer && !option.managerOnly ? lineage(field, option).find((node) => node.managerOnly) : undefined;
  return (
    <span className="min-w-0 wrap-anywhere">
      <bdi>{optionLabel(field, option)}</bdi>
      {writer && (option.managerOnly || inherited) && (
        <span className="text-xs text-muted-foreground">
          {' · '}
          {inherited ? m.rfm_inherited({ name: inherited.label }) : m.rfm_managers()}
        </span>
      )}
      {option.description && (
        <bdi className="block text-xs font-normal text-muted-foreground">{option.description}</bdi>
      )}
    </span>
  );
}

export function selectedOptions(field: PageField, selected: readonly string[]) {
  return field.options.filter((option) => selected.includes(option.id));
}
