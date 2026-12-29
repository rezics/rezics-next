import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { useState } from 'react';
import { Failure, useAction } from '../../renderer/actions';
import type { ConfigSource } from '../../shared/thunderstore';
import { toggle, type ModApi } from './details';

export function ConfigFiles({
  api,
  id,
  source,
  files,
  selection,
  busy,
}: {
  api: ModApi;
  id: string;
  source: ConfigSource;
  files: { path: string; bytes: number }[];
  selection?: { paths: string[]; change: (paths: string[]) => void };
  busy: boolean;
}) {
  const read = useAction();
  const [file, show] = useState<{ path: string; text: string }>();
  const [query, search] = useState('');
  const [limit, expand] = useState(20);
  const term = query.trim().toLowerCase();
  const matches = term ? files.filter(({ path }) => path.toLowerCase().includes(term)) : files;
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      {files.length > 10 && (
        <Input
          type="search"
          aria-label="Filter settings"
          placeholder="Filter settings"
          value={query}
          onChange={(event) => {
            search(event.target.value);
            expand(20);
            show(undefined);
          }}
        />
      )}
      {selection && selection.paths.length >= 256 && <p role="status">Up to 256 settings files can be selected.</p>}
      {matches.slice(0, limit).map(({ path, bytes }) => {
        const checked = selection?.paths.includes(path);
        const label = (
          <span className="min-w-0 wrap-anywhere">
            {path.slice('BepInEx/config/'.length)} · {bytes.toLocaleString()} bytes
          </span>
        );
        return (
          <div className="actions min-w-0" key={path}>
            {selection ? (
              <label className="flex min-w-0 items-center gap-2">
                <Checkbox
                  checked={checked ?? false}
                  disabled={busy || (!checked && selection.paths.length >= 256)}
                  onCheckedChange={(value) => selection.change(toggle(selection.paths, path, value))}
                />
                {label}
              </label>
            ) : (
              label
            )}
            <Button
              size="sm"
              variant="ghost"
              disabled={busy || read.pending}
              onClick={() => {
                const close = file?.path === path;
                show(undefined);
                if (!close)
                  void read.run(async () => show({ path, text: await api.readThunderstoreConfig(id, source, path) }));
              }}
            >
              {file?.path === path ? 'Hide file' : 'Read file'}
            </Button>
            {file?.path === path && (
              <pre className="max-h-48 w-full min-w-0 overflow-auto rounded bg-muted p-2 text-xs whitespace-pre-wrap wrap-anywhere select-text">
                {file.text || 'Empty file'}
              </pre>
            )}
          </div>
        );
      })}
      {!matches.length && (
        <p role="status" className="muted">
          No settings match this filter.
        </p>
      )}
      {matches.length > limit && (
        <Button size="sm" variant="outline" onClick={() => expand(limit + 20)}>
          Show more settings ({matches.length - limit} left)
        </Button>
      )}
      <Failure error={read.error} />
    </div>
  );
}
