import { editionNames } from './library/model/library-model';
import type { Instance } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useState } from 'react';
import { GameIcon, instanceMetadata } from './library/shelf/installed-games';

export function InstallationPicker({ games, choose }: { games: Instance[]; choose(id: string): void }) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(24);
  const needle = query.trim().toLowerCase();
  const editions = editionNames(games);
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
            <span className="muted text-xs">
              {[...new Set([...instanceMetadata(game), editions.get(game.id)].filter(Boolean))].join(' · ')}
            </span>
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
