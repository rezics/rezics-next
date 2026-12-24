import { bundledSurfaces, type Instance, type WorkbenchContext } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '@rezics/ui/shadcn/combobox';
import { useState } from 'react';
import { bundledGamePanels, collectionCreators } from '../plugins/builtin-plugins';
import { Failure, Pending } from './actions';
import type { LibraryState } from './library-state';
import { libraryPageSize, type LibraryGroup } from './library-model';
import { type ContributionsApi, useContributions } from './workbench-library';

type Props = {
  api: ContributionsApi;
  library: LibraryState;
  initialId: string | undefined;
  create: (action: string, group: LibraryGroup) => void;
  open: (instance: Instance, panel: string) => void;
  extensions: (instanceId?: string, provider?: string) => void;
};

function gameTools(instance: Instance, context: WorkbenchContext) {
  const targets = new Map(bundledGamePanels(instance).map(({ id, label }) => [id, label]));
  targets.set('saves', 'Saves');
  const tools = [
    ...context.games,
    ...context.commands,
    ...context.loaders,
    ...context.views.filter((v) => v.location === 'game'),
  ].map(({ id, title, extension }) => ({ id, title, extension, panel: 'workbench', label: 'Game extensions' }));
  for (const item of context.surfaces ?? []) {
    if (item.builtin) continue;
    const localMods = item.slot === 'mods' && instance.kind === 'local' && context.loaders.length;
    const label = localMods ? 'Game extensions' : targets.get(item.slot);
    if (label)
      tools.push({
        id: item.id,
        title: item.title + (item.mode === 'replace' ? ' · Optional layout' : ''),
        extension: item.extension,
        panel: localMods ? 'workbench' : item.slot,
        label,
      });
  }
  for (const resource of context.resources ?? []) {
    const label = targets.get('models');
    if (label)
      tools.push({ id: resource.id, title: resource.title, extension: resource.extension, panel: 'models', label });
  }
  return tools;
}

function InstanceTools({
  api,
  instance,
  open,
  extensions,
}: Pick<Props, 'api' | 'open' | 'extensions'> & { instance: Instance }) {
  const { context, pending, error, reload } = useContributions(api, instance.id);
  const tools = context && gameTools(instance, context);
  return (
    <div className="grid min-w-0 gap-2">
      <div className="actions">
        <Button variant="outline" size="sm" onClick={() => open(instance, 'overview')}>
          Open game
        </Button>
      </div>
      {pending && <Pending>Checking game extensions…</Pending>}
      <Failure error={error} retry={reload} />
      {tools &&
        (tools.length ? (
          <ul className="rows">
            {tools.map(({ id, title, extension, panel, label }, i) => (
              <li key={id + '/' + i} className="row-item">
                <div className="row-content">
                  <div className="row-text">
                    <strong>
                      <bdi>{title}</bdi>
                    </strong>
                    <span className="muted">{id}</span>
                  </div>
                  <div className="actions">
                    <Button size="sm" variant="outline" onClick={() => open(instance, panel)}>
                      Open {label}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={'Manage ' + extension}
                      onClick={() => extensions(instance.id, extension)}
                    >
                      Manage
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted" role="status">
            No active game tools from extensions.
          </p>
        ))}
    </div>
  );
}

export function GameSupport({ api, library, initialId, open, create, extensions }: Props) {
  const [id, setId] = useState(initialId);
  const { index } = library;
  const instance = id ? index.byId.get(id) : undefined;
  const options = index.all.map(({ id, name }) => ({
    value: id,
    label: index.duplicateNames.has(name) ? name + ' · ' + id : name,
  }));
  const current = options.find((item) => item.value === instance?.id);
  const groups = index.groups.filter((g) => g.mode === 'provider');
  function row(group: LibraryGroup) {
    const provider = group.extension;
    const entry = collectionCreators.find((item) => item.collection === group.id && item.action !== 'tool');
    const name = bundledSurfaces.find((s) => s.game === group.id)?.title ?? group.title;
    return (
      <li key={group.id} className="row-item">
        <div className="row-content">
          <div className="row-text">
            <strong>
              <bdi>{name}</bdi>
            </strong>
            <span className="muted">
              {provider ?? 'Built in'} · {group.games.length} in collection
            </span>
          </div>
          <div className="actions">
            <Button variant="outline" size="sm" onClick={() => library.browse(group.id)} aria-label={'Browse ' + name}>
              Browse
            </Button>
            {entry && (
              <Button size="sm" variant="ghost" onClick={() => create(entry.id, group)}>
                {entry.label}
              </Button>
            )}
            {provider && (
              <Button
                variant="ghost"
                size="sm"
                aria-label={'Manage ' + provider}
                onClick={() => extensions(instance?.id, provider)}
              >
                Manage
              </Button>
            )}
          </div>
        </div>
      </li>
    );
  }
  const tools = !!options.length && (
    <section className="stack">
      <h2>Tools for a game</h2>
      <Combobox
        items={options}
        value={current ?? null}
        limit={libraryPageSize}
        isItemEqualToValue={(a, b) => a.value === b.value}
        itemToStringLabel={(item) => item.label}
        itemToStringValue={(item) => item.value}
        onValueChange={(item) => {
          if (item) setId(item.value);
        }}
        autoHighlight
      >
        <ComboboxTrigger
          aria-label="Installed game"
          render={<Button variant="outline" className="w-full min-w-0 justify-between" />}
        >
          <span className="truncate">{current?.label ?? 'Choose a game from the library'}</span>
        </ComboboxTrigger>
        <ComboboxContent className="w-(--anchor-width)">
          <ComboboxInput aria-label="Find game" placeholder="Search by name…" showTrigger={false} />
          <ComboboxEmpty>No matching games</ComboboxEmpty>
          <ComboboxList>
            {(item: (typeof options)[number]) => (
              <ComboboxItem key={item.value} value={item} className="wrap-anywhere whitespace-normal">
                {item.label}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {options.length > libraryPageSize && (
        <p className="muted">Showing up to {libraryPageSize} matches. Type a name to narrow the list.</p>
      )}
      {instance && (
        <InstanceTools key={instance.id} api={api} instance={instance} open={open} extensions={extensions} />
      )}
    </section>
  );
  return (
    <div className="stack">
      <div className="section-heading">
        <h1>Game support</h1>
        <Button variant="outline" onClick={() => extensions(instance?.id)}>
          Manage extensions
        </Button>
      </div>
      {initialId && tools}
      <section className="stack">
        <h2>Game collections</h2>
        <p className="muted">
          Built-in support works in safe mode. Disable an extension to hide its collections and tools while keeping your
          games.
        </p>
        {library.pending ? (
          <Pending>Reading collections…</Pending>
        ) : (
          !library.error && <ul className="rows">{groups.map(row)}</ul>
        )}
      </section>
      {!initialId && tools}
    </div>
  );
}
