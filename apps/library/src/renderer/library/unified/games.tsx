import { installedFrom, type Instance } from '@rezics/launcher-contract';
import type { LibraryRef } from '@rezics/library-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowRight, BookmarkPlus } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Identifier } from '../../identifier';
import { installationLabels } from '../model/library-model';
import { LibraryArt } from '../shelf/library-art';
import { GameArt } from '../shelf/library-covers';
import type { GameShelfProps } from './index';
import type { ShelfGame } from './matches';
import { SaveGame } from './save-game';

type CopyProps = {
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
      {games.length > size && (
        <Button size="sm" variant="ghost" onClick={() => setStart(from + size < games.length ? from + size : 0)}>
          {from + size < games.length ? 'Next copies' : 'First copies'}
        </Button>
      )}
    </div>
  );
}

export function OnlineGames({
  games,
  resources,
  personal,
  active = true,
  openResource,
  instancesError,
  novel,
  ...props
}: CopyProps &
  Pick<GameShelfProps, 'resources' | 'active' | 'openResource' | 'instancesError'> & {
    games: ShelfGame[];
    novel: boolean;
    personal: boolean;
  }) {
  const control = useRef<HTMLButtonElement | null>(null);
  const [saving, setSaving] = useState<ShelfGame>();
  const [saved, setSaved] = useState<Map<string, LibraryRef>>(() => new Map());
  if (!active && saving) setSaving(undefined);
  const peers = identityPeers(
    games,
    (row) => row.subjectId,
    (row) => [row.title],
  );
  return (
    <>
      <ul className="rows" aria-label="Online titles">
        {games.map((game) => {
          const { subjectId, title, copies, occurrences } = game;
          const reference = saved.get(subjectId);
          const group = peers.get(subjectId);
          const name = title || copies[0]?.name || 'Title unavailable';
          const label = name + (!title || group ? ' ' + shortenIdentifier(subjectId, group) : '');
          const first = copies[0];
          return (
            <li key={subjectId} className="row-item flex min-w-0 items-start gap-3 py-3">
              <span aria-hidden="true" className="relative block h-16 w-12 shrink-0 overflow-hidden rounded-md">
                {first ? (
                  <GameArt game={first} compact deferred />
                ) : (
                  <LibraryArt seed={subjectId} kind={novel ? 'visual-novel' : 'local'} compact />
                )}
              </span>
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 self-center">
                <div className="row-text">
                  <strong>
                    <bdi>{name}</bdi>{' '}
                    {(!title || group) && <Identifier value={subjectId} label="Catalogue Subject" peers={group} />}
                  </strong>
                  <span className="muted">
                    {instancesError
                      ? 'Installations unavailable'
                      : !first
                        ? 'No linked installation'
                        : copies.length === 1
                          ? 'On this device'
                          : copies.length + ' local copies'}
                    {occurrences > 1 && ' · ' + occurrences + ' entries'}
                  </span>
                </div>
                {!!first && <Copies games={copies} title={title} {...props} />}
              </div>
              <Button
                size="sm"
                variant="ghost"
                className={copies.length > 2 ? 'ui-control-sm px-1.5' : 'ui-control-sm self-center px-1.5'}
                aria-label={(reference ? 'Open resource for ' : 'Save as game · ') + label}
                onClick={(event) => {
                  control.current = event.currentTarget;
                  if (reference) openResource(reference);
                  else setSaving(game);
                }}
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
      {saving && active && (
        <SaveGame
          game={saving}
          personal={personal}
          resources={resources}
          close={() => {
            setSaving(undefined);
            requestAnimationFrame(() => control.current?.focus());
          }}
          saved={(ref) => {
            setSaved(new Map(saved).set(saving.subjectId, ref));
            setSaving(undefined);
            openResource(ref);
          }}
        />
      )}
    </>
  );
}

export function DeviceGames({
  games,
  other,
  filtered,
  ...props
}: CopyProps & {
  games: Instance[];
  other: boolean;
  filtered: boolean;
}) {
  const [position, setPosition] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useLayoutEffect(() => {
    if (moved.current) heading.current?.focus();
    moved.current = false;
  }, [position]);
  function move(next: number) {
    moved.current = true;
    setPosition(next);
  }
  const size = 24;
  const start = position < games.length ? position : 0;
  const name = other ? 'Other games on this device' : 'On this device';
  return (
    <section className="grid min-w-0 gap-2" aria-label={name}>
      <div className="section-heading">
        <h2 ref={heading} tabIndex={-1}>
          {name}
        </h2>
        {!!games.length && (
          <span className="muted" role="status">
            {games.length > size ? start + 1 + '–' + Math.min(start + size, games.length) + ' of ' : ''}
            {games.length} {games.length === 1 ? 'game' : 'games'}
          </span>
        )}
      </div>
      {!games.length && (
        <p className="muted">{filtered ? 'No local games match these filters.' : 'Import a game to use it here.'}</p>
      )}
      <ul className="rows">
        {games.slice(start, start + size).map((game) => {
          const label = installation(game, props);
          return (
            <li className="row-item row-content" key={game.id}>
              <span aria-hidden="true" className="relative block h-16 w-12 shrink-0 overflow-hidden rounded-md">
                <GameArt game={game} compact deferred />
              </span>
              <div className="row-text">
                <strong>
                  <bdi>{game.name}</bdi>
                </strong>
                <span className="muted">
                  <bdi>{label}</bdi>
                </span>
              </div>
              <Button
                className="ui-control-sm"
                variant="outline"
                size="sm"
                aria-label={'Open ' + game.name + ' · ' + label}
                onClick={(event) => props.open(game, event.currentTarget)}
              >
                Open <ArrowRight aria-hidden="true" />
              </Button>
            </li>
          );
        })}
      </ul>
      {games.length > size && (
        <nav className="actions" aria-label="Local games pages">
          <Button variant="outline" disabled={!start} onClick={() => move(start - size)}>
            Previous games
          </Button>
          <Button variant="outline" disabled={start + size >= games.length} onClick={() => move(start + size)}>
            Next games
          </Button>
        </nav>
      )}
    </section>
  );
}
