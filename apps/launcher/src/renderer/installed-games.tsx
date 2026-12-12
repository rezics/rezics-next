import type { Instance, WorkbenchContext } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { BookOpen, Box, Search } from 'lucide-react';
import { Fragment, useRef, useState } from 'react';
import { bundledInstancePresentation } from '../plugins/builtin-plugins';

export function GameIcon({ instance }: { instance: Instance }) {
  const Icon = bundledInstancePresentation(instance)?.Icon ?? (instance.kind === 'visual-novel' ? BookOpen : Box);
  return <Icon aria-hidden="true" />;
}

export function instanceMetadata(instance: Instance) {
  if (instance.openSource) return ['Open-source game', instance.openSource.version];
  return (
    bundledInstancePresentation(instance)?.metadata(instance) ?? [
      instance.kind === 'visual-novel' ? 'Visual novel' : 'Local game',
    ]
  );
}

const preference = 'rezics.launcher.libraryLayout';
const builtIn = 'installed';
const kindNames = { minecraft: 'Minecraft', 'visual-novel': 'Visual novels', local: 'Local games' };
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function readLayout() {
  try {
    return window.localStorage.getItem(preference) ?? builtIn;
  } catch {
    return builtIn;
  }
}

export function InstalledGames({
  libraries,
  instances,
  playing,
  query,
  setQuery,
  open,
}: {
  libraries: WorkbenchContext['libraries'];
  instances: Instance[];
  playing: string | undefined;
  query: string;
  setQuery: (query: string) => void;
  open: (instance: Instance) => void;
}) {
  const search = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState(readLayout);
  const [temporary, setTemporary] = useState(false);
  const layout = libraries.find((item) => item.id === selected);
  const layouts = [
    { value: builtIn, label: 'Default layout' },
    ...libraries.map(({ id, title, extension }) => ({ value: id, label: `${title} · ${extension}` })),
  ];

  function changeLayout(view: string | null) {
    if (!view) return;
    setSelected(view);
    try {
      window.localStorage.setItem(preference, view);
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }

  const needle = query.trim().toLowerCase();
  const games = instances.filter((instance) =>
    [instance.name, ...instanceMetadata(instance)].filter(Boolean).join(' ').toLowerCase().includes(needle),
  );
  if (layout) {
    const kindsFirst = layout.groupBy === 'kind' || layout.sort === 'kind';
    const direction = layout.descending ? -1 : 1;
    games.sort((left, right) => {
      const kind = kindsFirst ? collator.compare(kindNames[left.kind], kindNames[right.kind]) : 0;
      return direction * (kind || collator.compare(left.name, right.name));
    });
  }
  return (
    <div className="installed-games">
      <div className="installed-tools">
        <label className="installed-search">
          <Search aria-hidden="true" />
          <span className="sr-only">Search installed games</span>
          <Input
            ref={search}
            name="installedQuery"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name, game type or version"
          />
        </label>
        {libraries.length > 0 && (
          <Select name="libraryLayout" items={layouts} value={layout?.id ?? builtIn} onValueChange={changeLayout}>
            <SelectTrigger aria-label="Library layout" title={layout?.extension} className="max-w-full sm:max-w-72">
              <SelectValue className="min-w-0 truncate">{layout?.title ?? 'Default layout'}</SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {layouts.map(({ value, label }) => (
                  <SelectItem key={value} value={value} className="max-w-80 whitespace-normal wrap-anywhere">
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
        <span className="muted" role="status">
          {needle ? `${games.length} of ${instances.length}` : instances.length}{' '}
          {instances.length === 1 ? 'game' : 'games'}
        </span>
      </div>
      {temporary && (
        <p className="muted" role="alert">
          Could not save this layout for next time.
        </p>
      )}
      {games.length ? (
        <ul className="library-grid" data-layout={layout?.layout ?? 'grid'} aria-label="Installed games">
          {games.map((instance, index) => (
            <Fragment key={instance.id}>
              {layout?.groupBy === 'kind' && games[index - 1]?.kind !== instance.kind && (
                <li className="library-group">
                  <h2>{kindNames[instance.kind]}</h2>
                </li>
              )}
              <li>
                <button id={`installed-${instance.id}`} className="game-card" onClick={() => open(instance)}>
                  <span className="game-symbol" data-kind={instance.kind}>
                    <GameIcon instance={instance} />
                  </span>
                  <span className="game-description">
                    <strong>{instance.name}</strong>
                    <MetaLine className="muted" items={instanceMetadata(instance)} />
                    {playing === instance.id && <span className="playing-mark">Playing</span>}
                  </span>
                </button>
              </li>
            </Fragment>
          ))}
        </ul>
      ) : (
        <div className="no-game-match">
          <p>No installed games match “{query}”.</p>
          <Button
            variant="outline"
            onClick={() => {
              setQuery('');
              search.current?.focus();
            }}
          >
            Clear search
          </Button>
        </div>
      )}
    </div>
  );
}
