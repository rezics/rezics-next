import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Search } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { PlatformChoice } from '../../../shared/library-cloud';
import { Failure, Pending } from '../../actions';
import { Identifier } from '../../identifier';
import { InstallationFilters, type InstallationFilter } from '../../installation-filter';
import { CataloguePicker } from '../../platform-picker';
import { installationLabels } from '../model/library-model';
import { SourceName, sourcePeers, sourceTitle } from '../sources/source-labels';
import { Games } from './games';
import type { GamePickerProps, SaveChoice } from './index';
import { matchGames } from './matches';
import type { useGameSource, Source } from './online';

type ResultsProps = Pick<GamePickerProps, 'api' | 'library' | 'openGame' | 'saved' | 'active'> & {
  remote: ReturnType<typeof useGameSource>;
  source: Source;
  review(choice: SaveChoice): void;
  restart(): void;
};

function Collections({
  directory,
  pending,
  choose,
  browse,
  heading,
}: ReturnType<typeof useGameSource> & { heading: RefObject<HTMLDivElement | null> }) {
  if (directory?.status !== 'ready') return null;
  const peers = sourcePeers(directory.choices);
  return (
    <section className="grid min-w-0 gap-2" aria-label="My Collections">
      <div className="section-heading" ref={heading} tabIndex={-1}>
        <h2>My Collections</h2>
        <span className="muted" role="status">
          Page {directory.number}
        </span>
      </div>
      {!directory.choices.length && <p className="muted">No Collections on this page.</p>}
      <ul className="rows">
        {directory.choices.map((choice) => (
          <li className="row-item row-content" key={choice.source.id}>
            <SourceName choice={choice} peers={peers.get(choice.source.id)} />
            <Button
              variant="outline"
              size="sm"
              className="ui-control-sm"
              aria-label={'View ' + sourceTitle(choice, peers.get(choice.source.id))}
              disabled={pending}
              onClick={() => choose(choice)}
            >
              View
            </Button>
          </li>
        ))}
      </ul>
      <div className="actions">
        {directory.number > 1 && (
          <Button variant="outline" disabled={pending} onClick={() => browse()}>
            First Collections page
          </Button>
        )}
        {directory.next && (
          <Button
            className="justify-self-start"
            variant="outline"
            disabled={pending}
            onClick={() => browse(directory.next ?? undefined)}
          >
            Next Collections page
          </Button>
        )}
      </div>
    </section>
  );
}

export function Results({ api, active, library, source, remote, restart, openGame, review, saved }: ResultsProps) {
  const { page, pending, search, turn } = remote;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<InstallationFilter>('all');
  const [publicGame, setPublicGame] = useState<PlatformChoice>();
  const catalogue = source === 'catalogue';
  const field = useId();
  const { index, error, data, reload } = library;
  const issue = error ?? data?.issue;
  const installations = issue ? 'unavailable' : data ? 'ready' : 'loading';
  const { all: instances, editionLabels } = index;
  const result = page?.result;
  const selection = page?.selection;
  const games = useMemo(() => {
    const entries = publicGame ? [{ subjectId: publicGame.id, title: publicGame.title }] : (result?.entries ?? []);
    return installations === 'ready'
      ? matchGames(entries, instances, filter, query)
      : matchGames(entries, [], 'all', query);
  }, [result, publicGame, instances, installations, filter, query]);
  const platforms = useMemo(() => installationLabels(instances), [instances]);
  const heading = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  useLoadingFeedback(active && pending, 'activity');

  useLayoutEffect(() => {
    if (!active || !trigger.current) return;
    const frame = requestAnimationFrame(() => {
      const target = trigger.current?.isConnected ? trigger.current : heading.current;
      target?.focus();
      target?.scrollIntoView?.({ block: 'nearest' });
      trigger.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);

  useLayoutEffect(() => {
    if (!active || pending || !moved.current) return;
    moved.current = false;
    heading.current?.focus();
  }, [pending, page, publicGame, active, remote.directory]);

  const choose = (item: Parameters<typeof remote.choose>[0]) => {
    moved.current = true;
    remote.choose(item);
  };
  const changeSource = (source === 'owned' || source === 'collections') && (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      className="ui-control-sm justify-self-start"
      onClick={restart}
    >
      {source === 'owned' ? 'Change platform' : 'Change Collection'}
    </Button>
  );
  return (
    <>
      {catalogue && (
        <div hidden={!!publicGame}>
          <section className="grid min-w-0 gap-2" aria-label="Public Catalogue">
            <label htmlFor={field} className="font-semibold">
              Find a game in the public Catalogue
            </label>
            <p className="muted">
              This search sends your title, link or ID to REZICS. Local filters stay on this device.
            </p>
            <CataloguePicker
              gameField={field}
              keepPageOnChoose
              disabled={pending}
              run={remote.run}
              search={api.searchInstallGames}
              action={() => 'Choose game'}
              choose={(item) => {
                moved.current = true;
                setPublicGame(item);
              }}
            />
          </section>
        </div>
      )}
      {pending && !result && <Pending>{catalogue ? 'Finding games…' : 'Reading your Library…'}</Pending>}
      <Failure
        error={remote.error}
        retry={catalogue ? undefined : page?.problem && page.problem !== 'revoked' ? () => turn() : restart}
      />
      {page?.problem && changeSource}
      {source === 'owned' && !selection && search && (
        <section className="grid min-w-0 gap-2" aria-label="Choose a platform">
          <p className="muted">
            Search the public Catalogue for a platform to see the games you marked as owned there.
          </p>
          <CataloguePicker
            disabled={pending}
            run={remote.run}
            search={search}
            choose={choose}
            action={(platform) => 'Owned on ' + platform.title}
          />
        </section>
      )}
      {source === 'collections' && (
        <Collections
          {...remote}
          heading={heading}
          choose={choose}
          browse={(next) => {
            moved.current = true;
            remote.browse(next);
          }}
        />
      )}
      {(result || publicGame) && (
        <section className="grid min-w-0 gap-2" aria-label="Online games" aria-busy={pending}>
          <div ref={heading} tabIndex={-1} className="grid min-w-0 gap-2">
            {publicGame && (
              <>
                <div className="section-heading">
                  <Identifier value={publicGame.id} label="Catalogue game" full />
                  <Button
                    variant="outline"
                    size="sm"
                    className="ui-control-sm"
                    onClick={() => {
                      setPublicGame(undefined);
                      requestAnimationFrame(() => document.getElementById(field)?.focus());
                    }}
                  >
                    Back to search
                  </Button>
                </div>
                {publicGame.description && (
                  <p className="muted wrap-anywhere">
                    <bdi>{publicGame.description}</bdi>
                  </p>
                )}
              </>
            )}
            {selection && changeSource && (
              <div className="section-heading">
                <h2 className="min-w-0 wrap-anywhere">
                  {'source' in selection ? (
                    <>
                      <bdi>{selection.title === selection.source.id ? 'Unnamed collection' : selection.title}</bdi>{' '}
                      <Identifier value={selection.source.id} label="Collection" />
                    </>
                  ) : (
                    <>
                      Owned on <bdi>{selection.title}</bdi> <Identifier value={selection.id} label="Platform" />
                    </>
                  )}
                </h2>
                {changeSource}
              </div>
            )}
            {source === 'collections' && <p className="muted">Collections can include other kinds of work.</p>}
            {result && (
              <div className="actions">
                <label className="installed-search">
                  <Search aria-hidden="true" />
                  <Input
                    name="gameFilter"
                    type="search"
                    maxLength={160}
                    placeholder="Filter this page"
                    aria-label="Filter this page"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
                {installations === 'ready' && (
                  <InstallationFilters value={filter} change={setFilter} instances={instances} />
                )}
              </div>
            )}
            <Failure error={issue} retry={reload} />
            {result?.metadataUnavailable && (
              <p className="muted" role="status">
                {source === 'owned'
                  ? 'Some copies could not be classified as games. This page may be incomplete.'
                  : 'Some Catalogue titles are unavailable.'}
              </p>
            )}
          </div>
          {!games.length && (
            <p className="muted">
              {query || filter !== 'all' ? 'No matches on this page.' : 'No visible titles on this page.'}
            </p>
          )}
          <Games
            key={publicGame?.id ?? page?.number}
            editions={editionLabels}
            platforms={platforms}
            games={games}
            disabled={pending}
            installations={installations}
            novel={source === 'visual-novels'}
            open={(game, button) => {
              trigger.current = button;
              openGame(game);
            }}
            save={(choice, button) => {
              trigger.current = button;
              if ('game' in choice) review(choice);
              else saved(choice);
            }}
          />
          {page && result && (
            <nav className="section-heading" aria-label="Online games pages">
              <span className="muted" role="status">
                Page {page.number} · {games.length} {games.length === 1 ? 'title' : 'titles'}
              </span>
              <div className="actions">
                {page.number > 1 && (
                  <Button
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      moved.current = true;
                      turn();
                    }}
                  >
                    First page
                  </Button>
                )}
                {result.next && (
                  <Button
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      moved.current = true;
                      turn(result.next ?? undefined);
                    }}
                  >
                    Next page
                  </Button>
                )}
              </div>
            </nav>
          )}
        </section>
      )}
    </>
  );
}
