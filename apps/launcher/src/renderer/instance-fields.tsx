import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Identifier } from './identifier';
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

export function InstanceSubjectField({
  id,
  value,
  change,
  disabled,
  search,
}: InstanceFieldProps & { search: DesktopApi['searchInstallGames'] }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlatformChoice[]>();
  const [selection, select] = useState<PlatformChoice>();
  const action = useAction();
  const offline = useOfflineMode();
  const peers = identityPeers(
    results ?? [],
    (item) => item.id,
    (item) => [item.title],
  );
  const locked = disabled || action.pending;
  const title = selection?.id === value ? selection.title : undefined;
  const find = () => {
    if (!query.trim() || locked || offline) return;
    void action.run(async () => setResults(await search(query.trim())));
  };
  return (
    <Field data-disabled={locked || undefined}>
      <FieldLabel htmlFor={id}>REZICS game (optional)</FieldLabel>
      {value && (
        <div className="row-item row-content">
          <div className="row-text">
            <strong>{title ?? 'Linked catalogue entry'}</strong>
            {!title && <Identifier label="Catalogue game" value={value} />}
          </div>
          <div className="actions">
            {!title && !offline && (
              <Button
                type="button"
                variant="outline"
                disabled={locked}
                onClick={() =>
                  void action.run(async () => {
                    const match = (await search(value)).find((item) => item.id === value.toLowerCase());
                    if (!match) throw new Error('This entry is unavailable. Your link is unchanged.');
                    select({ ...match, id: value });
                  })
                }
              >
                Look up title
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={locked}
              onClick={() => {
                select(undefined);
                change('');
              }}
            >
              Remove link
            </Button>
          </div>
        </div>
      )}
      {offline ? (
        <p className="muted">Go online to find a game in the catalogue.</p>
      ) : (
        <>
          <div className="actions">
            <Input
              id={id}
              type="search"
              className="min-w-0 flex-1"
              placeholder="Game title, REZICS link or ID"
              value={query}
              maxLength={2048}
              autoComplete="off"
              disabled={locked}
              onChange={(event) => {
                setQuery(event.target.value);
                setResults(undefined);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  find();
                }
              }}
            />
            <Button type="button" variant="outline" disabled={locked || !query.trim()} onClick={find}>
              Find game
            </Button>
          </div>
          <p className="muted">Search the public catalogue. Only a game you choose will be linked.</p>
          <Failure error={action.error} />
          {action.pending && <Pending>Finding games…</Pending>}
          {results && !results.length && <p role="status">No matching games.</p>}
          {results?.map((item) => (
            <div key={item.id} className="row-item row-content">
              <strong className="wrap-anywhere">
                <bdi>{item.title}</bdi>{' '}
                {peers.has(item.id) && <Identifier value={item.id} peers={peers.get(item.id)} label="Catalogue game" />}
              </strong>
              <Button
                type="button"
                disabled={locked}
                size="sm"
                variant="outline"
                aria-label={
                  'Link ' +
                  item.title +
                  (peers.has(item.id) ? ' ' + shortenIdentifier(item.id, peers.get(item.id)) : '')
                }
                onClick={() => {
                  change(item.id);
                  select(item);
                  setQuery('');
                  setResults(undefined);
                }}
              >
                Link game
              </Button>
            </div>
          ))}
        </>
      )}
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
  const selected = value?.platform === 'custom' ? 'other' : (value?.platform ?? 'unknown');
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
