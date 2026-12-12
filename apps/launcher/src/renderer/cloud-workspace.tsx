import { StorageInventory } from './save-inventory';
import { CloudPanel as Agent } from './agent-cloud';
import type { Instance } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowLeft, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { forCloudAccount } from '../shared/cloud';
import type { DesktopApi } from '../shared/desktop';
import { CloudPanel as Activity } from './activity-cloud';
import { CloudPanel as Sources } from './library-cloud';
import { CloudPanel as Profiles } from './profiles-cloud';
import { CloudPanel as Saves } from './saves-cloud';
import { CloudPanel as Sync } from './sync-cloud';
import { GameIcon, instanceMetadata } from './installed-games';
import type { CloudProps } from './cloud-props';

const destinations = [
  { id: 'sources', label: 'Library sources', Panel: Sources },
  { id: 'profiles', label: 'Game profiles', Panel: Profiles },
  { id: 'saves', label: 'Cloud saves', Panel: Saves },
  { id: 'activity', label: 'Activity', Panel: Activity },
  { id: 'agent', label: 'Agent review', Panel: Agent },
  { id: 'sync', label: 'Data and sync', Panel: Sync },
] as const;
type Destination = (typeof destinations)[number]['id'];

function InstallationPicker({ games, choose }: { games: Instance[]; choose(id: string): void }) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(24);
  const needle = query.trim().toLowerCase();
  const matches = needle ? games.filter((game) => (game.name + ' ' + game.id).toLowerCase().includes(needle)) : games;
  if (!games.length) return <p className="muted">Add a game to your local Library to connect an installation.</p>;
  return (
    <div className="grid min-w-0 gap-2">
      <Input
        type="search"
        aria-label="Find a local installation"
        placeholder="Find an installation by name or ID"
        value={query}
        onChange={(event) => {
          setLimit(24);
          setQuery(event.target.value);
        }}
      />
      {!matches.length && <p role="status">No matching installations.</p>}
      {matches.slice(0, limit).map((game) => (
        <Button
          key={game.id}
          variant="outline"
          className="h-auto justify-start whitespace-normal text-left"
          onClick={() => choose(game.id)}
        >
          <GameIcon instance={game} />
          <span className="grid min-w-0 gap-1 wrap-anywhere">
            {game.name}
            <span className="muted text-xs">{[...instanceMetadata(game), game.id].join(' · ')}</span>
          </span>
        </Button>
      ))}
      {limit < matches.length && (
        <Button variant="ghost" onClick={() => setLimit(limit + 24)}>
          Show more installations
        </Button>
      )}
    </div>
  );
}

export function CloudWorkspace({
  accountId,
  api,
  instances,
  initialId,
  openGame,
  refresh,
  localOnly = false,
}: {
  accountId: string;
  localOnly?: boolean;
  api: DesktopApi;
  instances: Instance[];
  initialId: string | undefined;
  openGame(game: Instance): void;
  refresh(): void;
}) {
  const [page, select] = useState<Destination>(initialId ? 'profiles' : 'sources');
  const [id, choose] = useState(initialId);
  const instance = instances.find((game) => game.id === id);
  const scoped = useMemo(() => forCloudAccount(api, accountId), [api, accountId]);
  const props: CloudProps = {
    api: scoped,
    accountId,
    instances,
    instance,
    refresh,
    openGame(target) {
      const game = instances.find((entry) => entry.id === target);
      if (game) openGame(game);
    },
  };
  if (localOnly) return <Sync {...props} localOnly />;
  const { Panel } = destinations.find((destination) => destination.id === page)!;
  const perGame = page !== 'sources' && page !== 'sync';
  return (
    <section aria-label="Connected Library" className="stack">
      <div role="group" aria-label="Choose account tools" className="actions">
        {destinations.map(({ id: target, label }) => (
          <Button
            key={target}
            size="sm"
            variant={page === target ? 'secondary' : 'ghost'}
            aria-pressed={page === target}
            onClick={() => select(target)}
          >
            {label}
          </Button>
        ))}
      </div>
      {perGame &&
        (instance ? (
          <div className="section-heading">
            <div className="grid min-w-0 gap-1 wrap-anywhere">
              <strong>{instance.name}</strong>
              <span className="muted text-xs">{[...instanceMetadata(instance), instance.id].join(' · ')}</span>
            </div>
            <div className="actions">
              <Button size="sm" variant="outline" onClick={() => openGame(instance)}>
                <ArrowLeft aria-hidden="true" /> Open game
              </Button>
              <Button size="sm" variant="ghost" onClick={() => choose(undefined)}>
                <Search aria-hidden="true" /> Change installation
              </Button>
            </div>
          </div>
        ) : (
          <InstallationPicker games={instances} choose={choose} />
        ))}
      {page === 'saves' && <StorageInventory api={scoped} />}
      <Panel key={perGame ? instance?.id : page} {...props} />
    </section>
  );
}
