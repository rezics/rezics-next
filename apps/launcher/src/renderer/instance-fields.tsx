import { importPlatforms, parseInstallSource, type InstallSource } from '@rezics/launcher-contract';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldTitle } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId } from 'react';

export function PathField({
  name,
  path,
  disabled,
  pick,
  clear,
  fallback = 'No selection',
}: {
  name: string;
  path: string | undefined;
  disabled: boolean;
  pick: () => void;
  clear?: () => void;
  fallback?: string;
}) {
  const label = useId();
  return (
    <Field className="min-w-0" aria-labelledby={label} data-disabled={disabled || undefined}>
      <FieldTitle id={label}>{name}</FieldTitle>
      <div className="actions min-w-0">
        <span className="path" title={path}>
          {path ?? fallback}
        </span>
        <Button
          type="button"
          variant="outline"
          aria-label={`Choose ${name.toLowerCase()}`}
          disabled={disabled}
          onClick={pick}
        >
          Choose…
        </Button>
        {clear && path && (
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            onClick={clear}
            aria-label={`Clear ${name.toLowerCase()}`}
          >
            Clear
          </Button>
        )}
      </div>
    </Field>
  );
}

type InstanceFieldProps = { id: string; value: string; change: (value: string) => void; disabled: boolean };

export function InstanceNameField({ id, value, change, disabled }: InstanceFieldProps) {
  return (
    <Field data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={id}>Name</FieldLabel>
      <Input
        id={id}
        name="name"
        required
        value={value}
        maxLength={120}
        disabled={disabled}
        onChange={(event) => change(event.target.value)}
      />
    </Field>
  );
}

export function InstanceSubjectField({ id, value, change, disabled }: InstanceFieldProps) {
  return (
    <Field data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={id}>REZICS Subject ID (optional)</FieldLabel>
      <Input
        id={id}
        name="subjectId"
        value={value}
        maxLength={36}
        spellCheck={false}
        disabled={disabled}
        onChange={(event) => change(event.target.value)}
      />
    </Field>
  );
}

const sources = Object.entries(importPlatforms).map(([value, label]) => ({ value, label }));

export function InstallSourceField({
  value,
  change,
  disabled,
}: {
  value: InstallSource | null | undefined;
  change(source: InstallSource | null): void;
  disabled: boolean;
}) {
  const id = useId();
  return (
    <Field data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={id}>Installed from</FieldLabel>
      <Select
        items={sources}
        value={value?.platform ?? 'unknown'}
        disabled={disabled}
        onValueChange={(platform) => {
          if (!platform || platform === value?.platform) return;
          change(platform === 'unknown' ? null : parseInstallSource({ platform }));
        }}
      >
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {sources.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {value?.platform === 'steam' && (
        <>
          <FieldLabel htmlFor={id + '-app'}>Steam AppID (optional)</FieldLabel>
          <Input
            id={id + '-app'}
            inputMode="numeric"
            pattern="[1-9][0-9]{0,9}"
            maxLength={10}
            disabled={disabled}
            value={value.steamAppId ?? ''}
            onChange={(event) => {
              const steamAppId = event.target.value;
              change({ platform: 'steam', ...(steamAppId && { steamAppId }) });
            }}
          />
        </>
      )}
      <p className="muted">Only for this installation. Ownership is recorded separately in REZICS Library.</p>
    </Field>
  );
}
