import type { ThunderstoreProfile } from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useState } from 'react';
import type { ManualModApi } from '../../shared/manual-mods';
import type { PlayReview, ThunderstoreApi } from '../../shared/thunderstore';

export type ModApi = ThunderstoreApi & ManualModApi;
export const profileId = (key: ThunderstoreProfile) => key.community + '/' + key.profile;
export const toggle = (items: string[], key: string, include: boolean) =>
  include ? [...items, key] : items.filter((item) => item !== key);

export function Choice({
  label,
  value,
  items,
  change,
  disabled,
}: {
  label: string;
  value: string;
  items: { value: string; label: string }[];
  change(value: string): void;
  disabled: boolean;
}) {
  return (
    <Select
      items={items}
      value={value}
      disabled={disabled}
      onValueChange={(item) => {
        if (item !== null) change(item);
      }}
    >
      <SelectTrigger aria-label={label} className="w-full min-w-0">
        <SelectValue className="truncate" />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value} className="wrap-anywhere">
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function packageName(pin: string) {
  const parts = pin.split('-');
  const version = parts.pop();
  const name = parts.pop();
  return { name, version, publisher: parts.join('-') };
}

export function Packages({
  packages,
}: {
  packages: readonly {
    pin: string;
    sha256: string;
    bytes: number;
    dependencies: string[];
    loaderRoot?: string | undefined;
  }[];
}) {
  return (
    <NativeDisclosure label={'Package versions and SHA-256 (' + packages.length + ')'}>
      <ul className="divide-y text-sm wrap-anywhere">
        {packages.map((pkg) => (
          <li key={pkg.pin} className="grid gap-1 py-2">
            <strong>{pkg.pin}</strong>
            {pkg.loaderRoot && <span>Loader folder · {pkg.loaderRoot === '.' ? 'ZIP root' : pkg.loaderRoot}</span>}
            {pkg.dependencies.length > 0 && <span>Requires {pkg.dependencies.join(', ')}</span>}
            <span className="muted">{pkg.bytes.toLocaleString()} bytes</span>
            <code className="select-text font-mono text-xs">{pkg.sha256}</code>
          </li>
        ))}
      </ul>
    </NativeDisclosure>
  );
}

const actions = {
  session: 'Local session file',
  install: 'Package',
  seed: 'Default settings',
  preserve: 'Copied settings',
  import: 'Shared settings',
};
export function FileList({ files }: { files: PlayReview['files'] }) {
  const [query, search] = useState('');
  const [limit, show] = useState(30);
  const term = query.trim().toLowerCase();
  const matches = term
    ? files.filter((file) => [file.path, file.pin, file.sha256].some((value) => value?.toLowerCase().includes(term)))
    : files;
  return (
    <NativeDisclosure label={'Files and SHA-256 (' + files.length.toLocaleString() + ')'}>
      <div className="grid min-w-0 gap-2 py-2">
        {files.length > 10 && (
          <Input
            type="search"
            aria-label="Filter files"
            placeholder="Filter by path, package or hash"
            value={query}
            onChange={(event) => {
              show(30);
              search(event.target.value);
            }}
          />
        )}
        {!matches.length && (
          <p role="status" className="muted">
            No files match this filter.
          </p>
        )}
        <ul className="divide-y text-sm wrap-anywhere">
          {matches.slice(0, limit).map((file) => (
            <li key={file.path} className="grid gap-1 py-2">
              <strong className="select-text">{file.path}</strong>
              <span className="muted">
                {actions[file.action]}
                {file.pin && ' · ' + file.pin} · {file.bytes.toLocaleString()} bytes
              </span>
              <code className="select-text font-mono text-xs">{file.sha256}</code>
            </li>
          ))}
        </ul>
        {matches.length > limit && (
          <Button variant="outline" onClick={() => show(limit + 30)}>
            Show more files ({matches.length - limit} left)
          </Button>
        )}
      </div>
    </NativeDisclosure>
  );
}
