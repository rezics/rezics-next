import type { Instance } from '@rezics/launcher-contract';
import type { LibraryReader, LibraryRef } from '@rezics/library-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { forCloudAccount, type CloudBridge } from '../../../shared/cloud';
import type { DesktopApi } from '../../../shared/desktop';
import { typedShelves } from '../../../shared/library-cloud';
import { Failure } from '../../actions';
import { InstallationFilters, type InstallationFilter } from '../../installation-filter';
import { useOnlineCatalogue } from '../../launcher-mode';
import { editionNames } from '../model/library-model';
import { Results } from './results';
import type { Source } from './online';

export type GameShelfProps = {
  api: CloudBridge & Pick<DesktopApi, 'searchInstallGames'>;
  resources: Pick<LibraryReader, 'save'>;
  accountId?: string | null | undefined;
  active?: boolean | undefined;
  instances: readonly Instance[];
  editions?: ReadonlyMap<string, string>;
  instancesError?: string | undefined;
  reloadInstances(): void;
  openGame(instance: Instance): void;
  openResource(ref: LibraryRef): void;
  addGame?: (() => void) | undefined;
  connect?: (() => void) | undefined;
};

const choices: { id: Source; title: string }[] = [
  ...typedShelves.flatMap(({ source, title }) => (source.kind === 'shelf' ? [{ id: source.id, title }] : [])),
  { id: 'owned', title: 'Games I own' },
  { id: 'collections', title: 'Collections' },
  { id: 'device', title: 'On this device' },
  { id: 'catalogue', title: 'Catalogue' },
];

export function GameShelf(props: GameShelfProps) {
  return <Shelf key={props.accountId ?? 'offline'} {...props} />;
}

function Shelf(props: GameShelfProps) {
  const { api, accountId, instances, instancesError, reloadInstances, addGame, connect } = props;
  const online = useOnlineCatalogue();
  const [visited, setVisited] = useState(props.active !== false);
  const [source, setSource] = useState<Source>(accountId ? 'video-games' : 'device');
  const [filter, setFilter] = useState<InstallationFilter>('all');
  const [query, setQuery] = useState('');
  const [generation, setGeneration] = useState(0);
  const cloud = useMemo(() => (accountId ? forCloudAccount(api, accountId) : undefined), [accountId, api]);
  const editions = useMemo(() => props.editions ?? editionNames(instances), [props.editions, instances]);
  // A different account can sign in while an installation detail is open.
  if (!visited && props.active === false) return null;
  if (!visited) setVisited(true);
  const catalogue = source === 'catalogue';
  if (catalogue && !online.visible) setSource('device');
  const hint = source === 'device' ? 'Search games on this device' : 'Filter this page and device';
  return (
    <div className="@container grid min-w-0 gap-4">
      <div className="section-heading">
        <h1>Games</h1>
        {addGame && (
          <Button variant="outline" className="ui-control" onClick={addGame}>
            <Plus aria-hidden="true" /> Import game
          </Button>
        )}
      </div>
      <div className="actions" role="group" aria-label="Game source">
        {choices
          .filter(({ id }) => cloud || id === 'device' || id === 'catalogue')
          .map(({ id, title }) => (
            <Button
              key={id}
              size="sm"
              className="ui-control-sm"
              variant={source === id ? 'secondary' : 'ghost'}
              aria-pressed={source === id}
              disabled={id === 'catalogue' && !online.visible && !online.open}
              onClick={() => {
                if (id === 'catalogue' && !online.visible) online.open?.();
                setSource(id);
              }}
            >
              {id === 'catalogue' && !cloud ? 'Browse Catalogue online' : title}
            </Button>
          ))}
      </div>
      {!cloud && !catalogue && (
        <div className="actions">
          <p className="muted">
            {online.open
              ? 'Connect an account to see private shelves, owned games and Collections.'
              : 'Reconnect to search the public Catalogue. Your local games are still available.'}
          </p>
          {connect && (
            <Button size="sm" variant="outline" onClick={connect}>
              Connect to REZICS
            </Button>
          )}
        </div>
      )}
      {!catalogue && (
        <div className="actions">
          <label className="installed-search">
            <Search aria-hidden="true" />
            <Input
              id="game-shelf-search"
              name="gameFilter"
              type="search"
              maxLength={160}
              placeholder={source === 'device' ? 'Search this device' : 'Find on page or device'}
              aria-label={hint}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {!instancesError && <InstallationFilters value={filter} change={setFilter} instances={instances} />}
        </div>
      )}
      <Failure error={instancesError} retry={reloadInstances} />
      <Results
        key={source + generation}
        {...props}
        cloud={cloud}
        source={source}
        editions={editions}
        filter={instancesError || catalogue ? 'all' : filter}
        query={catalogue ? '' : query}
        restart={() => setGeneration((old) => old + 1)}
      />
    </div>
  );
}
