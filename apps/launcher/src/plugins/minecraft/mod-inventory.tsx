import { Identifier } from '../../renderer/identifier';
import type { InstalledPackage, MinecraftModFolder } from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useId, useState } from 'react';

type Constraint = NonNullable<InstalledPackage['modDetails']>['requires'][number];

const owners = [
  { value: 'all', label: 'All sources' },
  { value: 'modrinth', label: 'Modrinth' },
  { value: 'rezics', label: 'REZICS' },
  { value: 'local', label: 'Imported JARs' },
  { value: 'manual', label: 'Manual files' },
  { value: 'pack', label: 'Modpack' },
] as const;
const states = [
  { value: 'all', label: 'All states' },
  { value: 'enabled', label: 'Enabled' },
  { value: 'disabled', label: 'Disabled' },
  { value: 'issues', label: 'Needs attention' },
  { value: 'blocking', label: 'Blocking Play' },
] as const;
export type ModFilter = {
  query: string;
  source: (typeof owners)[number]['value'];
  state: (typeof states)[number]['value'];
};
export const allMods: ModFilter = { query: '', source: 'all', state: 'all' };
const fold = (text: string) => text.normalize('NFKC').toLowerCase();

export function modInventory<T extends InstalledPackage>(
  mods: T[],
  folder: MinecraftModFolder | null | undefined,
  filter: ModFilter,
) {
  const fabricByName = new Map(
    folder?.files.flatMap((file) =>
      file.status === 'identified' && file.state !== 'ignored' && file.fabric
        ? [[file.name, file.fabric] as const]
        : [],
    ),
  );
  const check = new Set<string>();
  const missing = new Set<string>();
  for (const file of folder?.files ?? []) {
    if (file.state !== 'active') continue;
    for (const { id, match } of fabricByName.get(file.name)?.requires ?? []) {
      if (match?.enabled) continue;
      check.add(file.name);
      missing.add(id);
    }
  }
  for (const file of folder?.files ?? []) {
    if (file.state !== 'disabled' || file.status !== 'identified' || !file.fabric) continue;
    if ([...file.ids, ...file.fabric.provides].some((id) => missing.has(id))) {
      check.add(file.name);
    }
  }
  function terms(name: string) {
    const info = fabricByName.get(name);
    return info ? [...info.provides, ...info.requires.map(({ id }) => id), ...(info.requiredBy ?? [])] : [];
  }
  const duplicates = new Set(folder?.duplicates.flatMap(({ files }) => files));
  const query = fold(filter.query.trim());
  let issues = 0;
  let blocking = 0;
  let enabled = 0;
  function matches(source: string, state: string, issue: boolean, values: (string | undefined)[], blocksPlay = false) {
    if (blocksPlay) blocking++;
    if (issue) issues++;
    if (state === 'enabled') enabled++;
    return (
      (filter.source === 'all' || filter.source === source) &&
      (filter.state === 'all' ||
        filter.state === state ||
        (filter.state === 'issues' && issue) ||
        (filter.state === 'blocking' && blocksPlay)) &&
      (!query || values.some((term) => term && fold(term).includes(query)))
    );
  }
  const managed = mods.filter(({ title, id, version, releaseId, enabled, source, fileIssue, modDetails }) =>
    matches(
      source,
      enabled ? 'enabled' : 'disabled',
      !!fileIssue || check.has(modDetails?.fileName ?? '') || duplicates.has(modDetails?.fileName ?? ''),
      [
        ...terms(modDetails?.fileName ?? ''),
        title,
        id,
        version,
        releaseId,
        modDetails?.fileName,
        ...(modDetails?.jarIds ?? []),
      ],
      enabled && !!fileIssue,
    ),
  );
  const other = folder?.files.filter(({ owner }) => owner !== 'launcher') ?? [];
  const files = other.filter((file) =>
    matches(
      file.owner,
      file.state === 'active' ? 'enabled' : file.state,
      file.status !== 'identified' || file.state === 'ignored' || check.has(file.name) || duplicates.has(file.name),
      [
        file.name,
        ...terms(file.name),
        ...(file.status === 'identified' ? [file.title, file.version, ...file.ids] : []),
      ],
    ),
  );
  return {
    fabricByName,
    managed,
    files,
    enabled,
    issues,
    blocking,
    count: managed.length + files.length,
    total: mods.length + other.length,
  };
}

export function ModFilters({
  inventory,
  filter,
  change,
}: {
  inventory: ReturnType<typeof modInventory>;
  filter: ModFilter;
  change: (next: ModFilter) => void;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap items-end gap-2">
        <Field className="min-w-0 flex-[2_1_14rem] gap-1">
          <FieldLabel htmlFor={id + '-query'}>Filter installed mods</FieldLabel>
          <Input
            type="search"
            id={id + '-query'}
            name="modFilter"
            value={filter.query}
            maxLength={120}
            placeholder="Name, ID, version or file"
            onChange={(event) => change({ ...filter, query: event.target.value })}
          />
        </Field>
        <Field className="min-w-0 flex-[1_1_10rem] gap-1">
          <FieldLabel htmlFor={id + '-owner'}>Source</FieldLabel>
          <Select
            items={owners}
            value={filter.source}
            onValueChange={(source) => source && change({ ...filter, source })}
          >
            <SelectTrigger className="w-full" id={id + '-owner'}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {owners.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Field className="min-w-0 flex-[1_1_10rem] gap-1">
          <FieldLabel htmlFor={id + '-state'}>State</FieldLabel>
          <Select items={states} value={filter.state} onValueChange={(state) => state && change({ ...filter, state })}>
            <SelectTrigger className="w-full" id={id + '-state'}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {states.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <div className="actions">
        <p className="muted" role="status">
          {inventory.count} of {inventory.total} shown · {inventory.enabled} enabled in this instance
        </p>
        {!!inventory.blocking && (
          <Button size="xs" variant="outline" onClick={() => change({ ...allMods, state: 'blocking' })}>
            Blocking Play · {inventory.blocking}
          </Button>
        )}
        {!!inventory.issues && (
          <Button size="xs" variant="outline" onClick={() => change({ ...allMods, state: 'issues' })}>
            Needs attention · {inventory.issues}
          </Button>
        )}
        {(filter.query || filter.source !== 'all' || filter.state !== 'all') && (
          <Button size="xs" variant="ghost" onClick={() => change(allMods)}>
            Clear filters
          </Button>
        )}
      </div>
      {filter.state === 'blocking' && !inventory.blocking ? (
        <p className="muted" role="status">
          No enabled managed mod files are blocking Play.
        </p>
      ) : (
        !inventory.count && <p className="muted">No mods match these filters.</p>
      )}
    </div>
  );
}

export function ModDetails({ item, installed }: { item: InstalledPackage; installed: InstalledPackage[] }) {
  const [open, setOpen] = useState(false);
  return (
    <NativeDisclosure
      label={item.modDetails ? 'Files and dependencies' : 'Package details'}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {open && <ModDetailBody item={item} installed={installed} />}
    </NativeDisclosure>
  );
}

function ModDetailBody({ item, installed }: { item: InstalledPackage; installed: InstalledPackage[] }) {
  const info = item.modDetails;
  const dependents = installed.filter((other) => other.modDetails?.requires.some(({ id }) => id === item.id));
  function reference(required: Constraint) {
    const related = installed.find(({ id }) => id === required.id);
    const release =
      related?.releaseId === required.releaseId ? related?.version : required.releaseId || related?.version;
    return [related?.title ?? required.id, release, related && !related.enabled && 'Disabled']
      .filter(Boolean)
      .join(' · ');
  }
  const integrity = info?.integrity;
  return (
    <>
      <dl className="grid gap-2 text-sm">
        <div>
          <dt className="muted">Package</dt>
          <dd>
            <Identifier value={item.id} full label="Package" />
          </dd>
        </div>
        {item.releaseId && (
          <div>
            <dt className="muted">Installed release</dt>
            <dd>
              <Identifier value={item.releaseId} full label="Installed release" />
            </dd>
          </div>
        )}
        {info && (
          <>
            <div>
              <dt className="muted">Managed file</dt>
              <dd>
                <code>{info.fileName}</code>
              </dd>
            </div>
            {!!info.jarIds.length && (
              <div>
                <dt className="muted">Mod IDs</dt>
                <dd>{info.jarIds.join(', ')}</dd>
              </div>
            )}
            {!!info.requires.length && (
              <div>
                <dt className="muted">Requires</dt>
                <dd>{info.requires.map(reference).join(', ')}</dd>
              </div>
            )}
            {!!info.conflicts.length && (
              <div>
                <dt className="muted">Conflicts with</dt>
                <dd>{info.conflicts.map(reference).join(', ')}</dd>
              </div>
            )}
            {integrity && (
              <div>
                <dt className="muted">
                  Expected {integrity.algorithm === 'sha512' ? 'SHA-512' : 'SHA-256'} ·{' '}
                  {integrity.size.toLocaleString()} bytes
                </dt>
                <dd>
                  <code className="select-text text-xs">{integrity.digest}</code>
                </dd>
              </div>
            )}
          </>
        )}
        {!!dependents.length && (
          <div>
            <dt className="muted">Required by</dt>
            <dd>{dependents.map(({ title, version }) => title + ' ' + version).join(', ')}</dd>
          </div>
        )}
      </dl>
      {item.source === 'local' && (
        <p className="muted mt-2">
          Imported JARs use local files. Confirm dependencies with the author. Keep the original for repair.
        </p>
      )}
    </>
  );
}
