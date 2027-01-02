import {
  pageClassificationLimits as limits,
  pageOptionRestricted,
  type PageField,
  type PageOption,
} from '@rezics/blog';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { useId } from 'react';
import { m } from '../../paraglide/messages.js';
import { lineage, optionLabel, Toggle } from './options';

export function clean(text: string) {
  return text.trim().normalize('NFC');
}

function valid(text: string, limit: number) {
  return (
    text.length > 0 && text.isWellFormed() && Array.from(text).length <= limit && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text)
  );
}

export function NameInput({
  label,
  value,
  onChange,
  duplicate = false,
  description = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  duplicate?: boolean;
  description?: boolean;
}) {
  const id = useId();
  const limit = description ? limits.description : limits.name;
  const error = duplicate
    ? m.blog_webfields_duplicate()
    : value && !(description && !clean(value)) && !valid(clean(value), limit)
      ? m.rfm_text_invalid({ limit })
      : null;
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        required={!description}
        aria-invalid={!!error}
        aria-describedby={error ? id + '-error' : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error && (
        <p id={id + '-error'} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function OptionEditor({
  field,
  option,
  update,
  finish,
}: {
  field: PageField;
  option: PageOption;
  update: (next: PageOption) => void;
  finish: (result?: PageOption) => void;
}) {
  const label = clean(option.label);
  const description = clean(option.description ?? '');
  const duplicate = field.options.some((item) => item.id !== option.id && item.label === label);
  const eligible = field.options.filter((item) => !lineage(field, item).some((node) => node.id === option.id));
  const parent = eligible.find((item) => item.id === option.parentId);
  const inherited = parent && pageOptionRestricted(field, parent);
  const ready = !duplicate && valid(label, limits.name) && (!description || valid(description, limits.description));
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        const next: PageOption = { ...option, label };
        if (description) next.description = description;
        else delete next.description;
        finish(next);
      }}
    >
      <NameInput
        label={m.rfm_local()}
        value={option.label}
        duplicate={duplicate}
        onChange={(label) => update({ ...option, label })}
      />
      <NameInput
        label={m.rfm_description()}
        value={option.description ?? ''}
        description
        onChange={(description) => update({ ...option, description })}
      />
      {eligible.length > 0 && (
        <ChoiceField
          label={m.rfm_parent()}
          wrap
          value={option.parentId ?? ''}
          items={[
            { value: '', label: m.blog_webfields_none() },
            ...eligible.map((item) => ({
              value: item.id,
              label: optionLabel(field, item),
            })),
          ]}
          onValueChange={(id) => {
            const next = { ...option };
            if (id) next.parentId = id;
            else delete next.parentId;
            update(next);
          }}
        />
      )}
      <div>
        <Toggle checked={option.managerOnly} onChange={(managerOnly) => update({ ...option, managerOnly })}>
          {m.rfm_managers()}
        </Toggle>
        {(inherited || option.managerOnly) && (
          <p role="status" className="text-sm text-muted-foreground">
            {inherited ? m.rfm_inherited({ name: optionLabel(field, parent) }) : m.blog_webfields_managers()}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="ui-control" disabled={!ready}>
          {m.rfm_done()}
        </Button>
        <Button type="button" variant="outline" className="ui-control" onClick={() => finish()}>
          {m.action_cancel()}
        </Button>
      </div>
    </form>
  );
}
