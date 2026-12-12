import type { LoaderState, ModAction, ModFile } from '@rezics/launcher-contract';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState } from 'react';

export function ModFiles({
  state,
  locked,
  preview,
}: {
  state: LoaderState;
  locked: boolean;
  preview: (change: ModAction) => void;
}) {
  const [query, setQuery] = useState('');
  const filter = query.trim().toLowerCase();
  const visible = state.mods.filter(({ name }) => name.toLowerCase().includes(filter));
  const active = state.mods.filter((mod) => mod.enabled);
  const positions = new Map(active.map(({ name }, index) => [name, index + 1]));
  function move(mod: ModFile, direction: 'up' | 'down') {
    const up = direction === 'up';
    const Icon = up ? ArrowUp : ArrowDown;
    return (
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Move ${mod.name} ${direction}`}
        title={up ? 'Move earlier in the full load order' : 'Move later in the full load order'}
        disabled={locked || mod === (up ? active[0] : active.at(-1))}
        onClick={() => preview({ action: 'move', name: mod.name, direction })}
      >
        <Icon aria-hidden="true" />
      </Button>
    );
  }
  return state.mods.length ? (
    <div className="grid min-w-0 gap-2">
      <div className="section-heading">
        <span className="text-sm font-medium" role="status">
          {active.length} enabled · {state.mods.length - active.length} disabled
        </span>
        <Input
          type="search"
          aria-label="Filter mod files"
          name="modFilter"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter by file name"
          className="h-8 max-w-64"
          autoComplete="off"
        />
      </div>
      {state.orderable && (
        <p className="muted">
          {filter
            ? 'Moves use the full load order, including hidden files.'
            : 'Numbers show the load order. Move an enabled mod up or down to change it.'}
        </p>
      )}
      {visible.length === 0 && (
        <div className="actions">
          <span className="muted">No files match this filter.</span>
          <Button size="sm" variant="outline" onClick={() => setQuery('')}>
            Clear filter
          </Button>
        </div>
      )}
      <ol className="rows" aria-label="Mod files">
        {visible.map((mod) => {
          const label = mod.enabled ? 'Disable' : 'Enable';
          return (
            <li className="row-item row-content" key={mod.name}>
              <div className="row-text">
                <strong>
                  {state.orderable && mod.enabled && (
                    <span className="mr-2 text-muted-foreground tabular-nums">#{positions.get(mod.name)}</span>
                  )}
                  <bdi>{mod.name}</bdi>
                </strong>
                {state.roots && (
                  <span className="muted">
                    {
                      state.roots.find((root) => root.extensions.some((ext) => mod.name.toLowerCase().endsWith(ext)))
                        ?.directory
                    }
                  </span>
                )}
              </div>
              <div className="actions">
                <Badge variant={mod.enabled ? 'secondary' : 'outline'}>{mod.enabled ? 'Enabled' : 'Disabled'}</Badge>
                {state.orderable && mod.enabled && (
                  <>
                    {move(mod, 'up')}
                    {move(mod, 'down')}
                  </>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`${label} ${mod.name}`}
                  disabled={locked}
                  onClick={() => preview({ action: 'toggle', name: mod.name, enabled: !mod.enabled })}
                >
                  {label}
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  ) : (
    <p className="muted">No matching mod files. Choose a local mod to import.</p>
  );
}
