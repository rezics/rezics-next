import { gameCue } from '../../game-cue';
import { OffsetPageNavigation } from '@rezics/ui/page-navigation';
import { installedFrom, type Instance } from '@rezics/launcher-contract';
import type { LibraryRef } from '@rezics/library-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowRight, BookmarkPlus } from 'lucide-react';
import { useState } from 'react';
import { Identifier } from '../../identifier';
import { installationLabels } from '../model/library-model';
import { LibraryArt } from '../shelf/library-art';
import { GameArt } from '../shelf/library-covers';
import type { SaveChoice } from './index';
import type { GameMatch } from './matches';

type CopyProps = {
  disabled: boolean;
  editions: ReadonlyMap<string, string>;
  platforms: ReturnType<typeof installationLabels>;
  open(game: Instance, trigger: HTMLButtonElement): void;
};

function installation(game: Instance, props: CopyProps) {
  const platform = installedFrom(game);
  const edition = props.editions.get(game.id);
  if (!platform) return [edition, 'Needs setup'].filter(Boolean).join(' · ');
  return edition || (platform === 'unknown' ? 'Local installation' : props.platforms[platform]);
}

function Copies({ games, title, ...props }: CopyProps & { games: Instance[]; title: string | null }) {
  const [start, setStart] = useState(0);
  const from = start < games.length ? start : 0;
  const size = 6;
  return (
    <div className="flex max-w-full flex-wrap items-center gap-2">
      {games.slice(from, from + size).map((game) => {
        const label = installation(game, props);
        const name = game.name === title ? label : game.name + ' · ' + label;
        return (
          <Button
            disabled={props.disabled}
            key={game.id}
            variant="outline"
            className="ui-control-sm h-auto min-h-8 max-w-full px-2 whitespace-normal wrap-anywhere"
            size="sm"
            aria-label={'Open ' + game.name + ' · ' + label}
            onClick={(event) => props.open(game, event.currentTarget)}
          >
            Open <bdi>{name}</bdi>
          </Button>
        );
      })}
      <OffsetPageNavigation
        label={title ? 'Copies of ' + title : 'Game copies'}
        offset={from}
        size={size}
        total={games.length}
        onOffsetChange={setStart}
        disabled={!!props.disabled}
        showRange={false}
      />
    </div>
  );
}

export function Games({
  games,
  save,
  installations,
  ...props
}: CopyProps & {
  games: GameMatch[];
  installations: 'loading' | 'unavailable' | 'ready';
  save(choice: SaveChoice | LibraryRef, trigger: HTMLButtonElement): void;
}) {
  const [saved, setSaved] = useState(() => new Map<string, LibraryRef>());
  const peers = identityPeers(
    games,
    (row) => row.subjectId,
    (row) => [row.title],
  );
  return (
    <ul className="rows" aria-label="Online titles">
      {games.map((game) => {
        const { subjectId, title, copies, position, repeated } = game;
        const reference = saved.get(subjectId);
        const group = peers.get(subjectId);
        const name = title || copies[0]?.name || 'Title unavailable';
        const label =
          [name, gameCue(game)].filter(Boolean).join(' · ') +
          (!title || group ? ' ' + shortenIdentifier(subjectId, group) : '');
        const first = copies[0];
        return (
          <li key={subjectId + '/' + position} className="row-item flex min-w-0 items-start gap-3 py-3">
            <span aria-hidden="true" className="relative block h-16 w-12 shrink-0 overflow-hidden rounded-md">
              {first ? <GameArt game={first} compact deferred /> : <LibraryArt seed={subjectId} kind="local" compact />}
            </span>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 self-center">
              <div className="row-text">
                <strong>
                  <bdi>{name}</bdi>{' '}
                  {(!title || group) && <Identifier value={subjectId} label="Catalogue Subject" peers={group} />}
                </strong>
                {gameCue(game) && <bdi className="muted">{gameCue(game)}</bdi>}
                <span className="muted">
                  {installations === 'loading'
                    ? 'Checking installations…'
                    : installations === 'unavailable'
                      ? 'Installations unavailable'
                      : !first
                        ? 'No linked installation'
                        : copies.length === 1
                          ? 'On this device'
                          : copies.length + ' local copies'}
                  {repeated && ' · Entry ' + position + ' on this page'}
                </span>
              </div>
              {!!first && <Copies games={copies} title={title} {...props} />}
            </div>
            <Button
              size="sm"
              variant="ghost"
              className={copies.length > 2 ? 'ui-control-sm px-1.5' : 'ui-control-sm self-center px-1.5'}
              aria-label={(reference ? 'Open resource for ' : 'Save as game · ') + label}
              disabled={props.disabled}
              onClick={(event) =>
                save(
                  reference ?? {
                    game,
                    remember: (ref) => setSaved((previous) => new Map(previous).set(subjectId, ref)),
                  },
                  event.currentTarget,
                )
              }
            >
              {reference ? (
                <>
                  Resource <ArrowRight aria-hidden="true" />
                </>
              ) : (
                <>
                  <BookmarkPlus aria-hidden="true" /> Save
                </>
              )}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
