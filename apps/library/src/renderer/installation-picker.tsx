import { editionNames, gameTerms } from './library/model/library-model';
import type { Instance } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useMemo, useState } from 'react';
import { GameIcon, installationMetadata } from './library/shelf/installed-games';

export function InstallationPicker({ games, choose }: { games: Instance[]; choose(id: string): void }) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(24);
  const needle = query.normalize('NFKC').trim().toLowerCase();
  const editions = useMemo(() => editionNames(games), [games]);
  const matches = needle ? games.filter((game) => gameTerms(game).includes(needle)) : games;
  if (!games.length) return <p className="muted">Add a game to your local Library to connect an installation.</p>;
  return (
    <div className="grid min-w-0 gap-2">
      <Input
        type="search"
        aria-label="Find a local installation"
        placeholder="Find by name, platform or ID"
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
            <span className="muted text-xs">{installationMetadata(game, editions.get(game.id)).join(' · ')}</span>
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
