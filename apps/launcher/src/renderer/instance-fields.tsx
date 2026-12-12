import { importPlatforms, parseInstallSource, type InstallSource } from '@rezics/launcher-contract';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldTitle } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import type { PlatformChoice } from '../shared/library-cloud';
import { Failure, Pending, useAction } from './actions';
import { useOfflineMode } from './launcher-mode';
import { PlatformPicker } from './platform-picker';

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

type PlatformSearch = DesktopApi['searchInstallPlatforms'];

function FindInstallPlatform({
  search,
  disabled,
  choose,
}: {
  search: PlatformSearch;
  disabled: boolean;
  choose(platform: PlatformChoice): void;
}) {
  const [results, setResults] = useState<PlatformChoice[]>();
  const { run, pending, error } = useAction();
  return (
    <>
      <p className="muted">Optional. Search the public REZICS catalogue by platform name.</p>
      <PlatformPicker
        disabled={disabled || pending}
        results={results}
        clear={() => setResults(undefined)}
        search={(text) =>
          void run(async () => {
            setResults(undefined);
            setResults(await search(text));
          })
        }
        choose={choose}
        action={({ title }) => 'Use ' + title}
      />
      {pending && <Pending>Finding platforms…</Pending>}
      <Failure error={error} />
    </>
  );
}

export function InstallSourceField({
  search,
  value,
  change,
  disabled,
}: {
  search: PlatformSearch;
  value: InstallSource | null | undefined;
  change(source: InstallSource | null): void;
  disabled: boolean;
}) {
  const id = useId();
  const offline = useOfflineMode();
  const selected = value?.platform === 'custom' ? 'other' : value?.platform ?? 'unknown';
  return (
    <Field data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={id}>Installed from</FieldLabel>
      <Select
        items={sources}
        value={selected}
        disabled={disabled}
        onValueChange={(platform) => {
          if (!platform || platform === selected) return;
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
      {value?.platform === 'custom' && (
        <div className="row-item row-content">
          <div className="row-text">
            <strong className="wrap-anywhere">
              <bdi>{value.title}</bdi>
            </strong>
            <span className="muted wrap-anywhere">{value.platformId}</span>
          </div>
          <Button type="button" variant="outline" disabled={disabled} onClick={() => change({ platform: 'other' })}>
            Clear platform
          </Button>
        </div>
      )}
      {selected === 'other' &&
        value?.platform !== 'custom' &&
        (offline ? (
          <p className="muted">Go online to choose a platform by name.</p>
        ) : (
          <FindInstallPlatform
            search={search}
            disabled={disabled}
            choose={({ id, title }) => change({ platform: 'custom', platformId: id, title })}
          />
        ))}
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
