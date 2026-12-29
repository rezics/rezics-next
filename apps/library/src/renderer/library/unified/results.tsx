import type { Instance } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CloudApi, PlatformChoice } from '../../../shared/library-cloud';
import { Failure, Pending } from '../../actions';
import { Identifier } from '../../identifier';
import type { InstallationFilter } from '../../installation-filter';
import { CataloguePicker } from '../../platform-picker';
import { installationLabels } from '../model/library-model';
import { SourceName, sourcePeers, sourceTitle } from '../sources/source-labels';
import { DeviceGames, OnlineGames } from './games';
import type { GameShelfProps } from './index';
import { matchGames } from './matches';
import { useGameSource, type Source } from './online';

type ResultsProps = GameShelfProps & {
  cloud: CloudApi | undefined;
  source: Source;
  editions: ReadonlyMap<string, string>;
  filter: InstallationFilter;
  query: string;
  restart(): void;
};

function Collections({ directory, pending, choose, browse }: ReturnType<typeof useGameSource>) {
  if (directory?.status !== 'ready') return null;
  const peers = sourcePeers(directory.choices);
  return (
    <section className="grid min-w-0 gap-2" aria-label="My Collections">
      <div className="section-heading">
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

export function Results(props: ResultsProps) {
  const { cloud, accountId, source, filter, query, instances, instancesError, active = true, restart } = props;
  const remote = useGameSource(cloud, accountId ?? null, source);
  const { page, pending, search, turn } = remote;
  const catalogue = source === 'catalogue';
  const [publicGame, setPublicGame] = useState<PlatformChoice>();
  const result = page?.result;
  const selection = page?.selection;
  const selected = !!result || !!publicGame;
  const { online, local } = useMemo(() => {
    const entries = publicGame ? [{ subjectId: publicGame.id, title: publicGame.title }] : (result?.entries ?? []);
    return matchGames(entries, instancesError ? [] : instances, filter, query);
  }, [result, publicGame, instances, instancesError, filter, query]);
  const platforms = useMemo(() => installationLabels(instances), [instances]);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const moved = useRef(false);
  useLoadingFeedback(active && pending, 'activity');

  function open(game: Instance, button: HTMLButtonElement) {
    trigger.current = button;
    props.openGame(game);
  }
  useLayoutEffect(() => {
    if (!active || !trigger.current) return;
    const target = trigger.current;
    trigger.current = null;
    const frame = requestAnimationFrame(() => {
      if (target.isConnected) target.focus();
      else document.getElementById('game-shelf-search')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);

  useLayoutEffect(() => {
    if (!active || pending || !moved.current) return;
    moved.current = false;
    heading.current?.focus();
  }, [pending, page, publicGame, active]);

  const choose = (item: Parameters<typeof remote.choose>[0]) => {
    moved.current = true;
    remote.choose(item);
  };
  const next = result?.next;
  const copies = { editions: props.editions, platforms, open };
  const changeSource = (source === 'owned' || source === 'collections') && (
    <Button variant="outline" size="sm" className="ui-control-sm justify-self-start" onClick={restart}>
      {source === 'owned' ? 'Change platform' : 'Change Collection'}
    </Button>
  );
  return (
    <>
      {catalogue && (
        <section className="grid min-w-0 gap-2" aria-label="Public Catalogue">
          <label htmlFor="game-shelf-search" className="font-semibold">
            Find a game in the public Catalogue
          </label>
          <CataloguePicker
            gameField="game-shelf-search"
            disabled={pending}
            run={remote.run}
            search={(term, cursor) => {
              setPublicGame(undefined);
              return props.api.searchInstallGames(term, cursor);
            }}
            action={() => 'Choose game'}
            choose={(item) => {
              moved.current = true;
              setPublicGame(item);
            }}
          />
          <p className="muted">
            This search sends your title, link or ID to REZICS. Local filters stay on this device.
          </p>
        </section>
      )}
      {pending && !result && <Pending>{catalogue ? 'Finding games…' : 'Reading your Library…'}</Pending>}
      <Failure
        error={remote.error}
        retry={catalogue ? undefined : page?.problem && page.problem !== 'revoked' ? () => turn() : restart}
      />
      {page?.problem && changeSource}
      {source === 'owned' && !selection && search && (
        <section className="grid min-w-0 gap-2" aria-label="Choose a platform">
          <h2>Games I own</h2>
          <p className="muted">
            Choose a platform to see copies marked Owned in your private Library, including games you haven’t installed.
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
      {source === 'collections' && <Collections {...remote} choose={choose} />}
      <div
        className={
          selected && local.length
            ? 'grid min-w-0 items-start gap-6 @min-[52rem]:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] @min-[52rem]:gap-9'
            : 'grid min-w-0 gap-4'
        }
      >
        {selected && (
          <section className="grid min-w-0 gap-2" aria-label="Online games" aria-busy={pending}>
            <div className="section-heading">
              <h2 className="min-w-0 wrap-anywhere" tabIndex={-1} ref={heading}>
                {publicGame ? (
                  <>
                    Catalogue game <Identifier value={publicGame.id} label="Catalogue game" full />
                  </>
                ) : !selection ? null : 'source' in selection ? (
                  selection.source.kind === 'shelf' ? (
                    'My Library'
                  ) : (
                    <>
                      <bdi>{selection.title === selection.source.id ? 'Unnamed collection' : selection.title}</bdi>{' '}
                      <Identifier value={selection.source.id} label="Collection" />
                    </>
                  )
                ) : (
                  <>
                    Owned on <bdi>{selection.title}</bdi> <Identifier value={selection.id} label="Platform" />
                  </>
                )}
              </h2>
              {page && (
                <div className="actions">
                  <span className="muted" role="status">
                    Page {page.number} · {online.length} {online.length === 1 ? 'title' : 'titles'}
                  </span>
                  {changeSource}
                </div>
              )}
            </div>
            {publicGame?.description && (
              <p className="muted wrap-anywhere">
                <bdi>{publicGame.description}</bdi>
              </p>
            )}
            {source === 'collections' && <p className="muted">Collections can include other kinds of work.</p>}
            {result?.metadataUnavailable && (
              <p className="muted" role="status">
                {source === 'owned'
                  ? 'Some copies could not be classified as games. This page may be incomplete.'
                  : 'Some Catalogue titles are unavailable.'}
              </p>
            )}
            {!online.length && (
              <p className="muted">
                {query || filter !== 'all' ? 'No matches on this page.' : 'No visible titles on this page.'}
              </p>
            )}
            <OnlineGames
              key={publicGame?.id ?? page?.number}
              {...copies}
              personal={!!accountId}
              games={online}
              resources={props.resources}
              active={active}
              openResource={props.openResource}
              instancesError={instancesError}
              novel={source === 'visual-novels'}
            />
            {page && (next || page.number > 1) && (
              <nav className="actions" aria-label="Online games pages">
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
                {next && (
                  <Button
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      moved.current = true;
                      turn(next);
                    }}
                  >
                    Next page
                  </Button>
                )}
              </nav>
            )}
          </section>
        )}
        {!instancesError && (!selected || local.length > 0) && (
          <DeviceGames
            key={JSON.stringify([filter, query, page?.number])}
            {...copies}
            games={local}
            other={selected}
            filtered={!!query || filter !== 'all'}
          />
        )}
      </div>
    </>
  );
}
