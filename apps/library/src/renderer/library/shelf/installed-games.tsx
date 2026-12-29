import { installSourceLabel, type Instance } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { Button } from '@rezics/ui/shadcn/button';
import type { ReactNode } from 'react';
import { BookOpen, Box, Download, Heart, Play, Wrench } from 'lucide-react';
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@rezics/ui/shadcn/dropdown-menu';
import { GameArt } from './library-covers';
import { installationLabel, readingMetadata } from '../model/library-model';
import type { LibraryState } from '../model/library-state';
import { ShelfCard, type CardPosition } from './shelf-card';
import { bundledInstancePresentation } from '../../../plugins/builtin-plugins';

export function GameIcon({ instance }: { instance: Instance }) {
  const Icon = bundledInstancePresentation(instance)?.Icon ?? (instance.kind === 'visual-novel' ? BookOpen : Box);
  return <Icon aria-hidden="true" />;
}

export function instanceMetadata(instance: Instance, includeSource = true) {
  if (instance.openSource) return ['Open-source game', instance.openSource.version];
  const labels = bundledInstancePresentation(instance)
    ?.metadata(instance)
    .filter((value) => value !== false) ?? [instance.kind === 'visual-novel' ? 'Visual novel' : 'Local game'];
  const source = instance.installSource;
  return includeSource && source && source.platform !== 'unknown' ? [...labels, installSourceLabel(source)] : labels;
}

export function installationMetadata(instance: Instance, edition: string | undefined) {
  const labels = instanceMetadata(instance, !edition);
  return edition && !labels.some((label) => label === edition) ? [...labels, edition] : labels;
}

const lastPlayedDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export function GameTile({
  instance,
  position,
  open,
  library,
  actions,
  primary,
}: {
  instance: Instance;
  position: CardPosition;
  open: (game: Instance) => void;
  library: LibraryState;
  actions: ReactNode;
  primary: { label: string; disabled: boolean; run: () => void };
}) {
  const favorite = library.index.favorites.has(instance.id);
  const edition = library.index.editionLabels.get(instance.id);
  const timestamp = library.index.lastPlayed[instance.id];
  const played = edition && instance.kind === 'local' && timestamp ? new Date(timestamp) : undefined;
  const label = installationLabel(instance.name, edition);
  const collection = library.current;
  return (
    <ShelfCard
      {...position}
      id={'installed-' + instance.id}
      game={instance}
      label={label}
      cover={<GameArt game={instance} compact={position.compact} deferred={position.deferred} />}
      open={() => open(instance)}
      primary={{
        ...primary,
        icon:
          primary.label === 'Set up' ? (
            <Wrench />
          ) : primary.label === 'Install' ? (
            <Download />
          ) : primary.label === 'Continue' ? (
            <BookOpen />
          ) : (
            <Play />
          ),
      }}
      favorite={
        <Button
          className="ui-touch-target"
          size="icon-sm"
          variant="ghost"
          aria-pressed={favorite}
          title={favorite ? 'Unfavorite across workspaces' : 'Favorite across workspaces'}
          aria-label={(favorite ? 'Unfavorite ' : 'Favorite ') + label}
          disabled={library.locked}
          onClick={() => library.membership('favorites', instance, !favorite)}
        >
          <Heart fill={favorite ? 'currentColor' : 'none'} />
        </Button>
      }
      actions={
        <>
          {actions}
          {actions && <DropdownMenuSeparator />}
          <DropdownMenuGroup>
            <DropdownMenuLabel>Across workspaces</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => library.setDialog({ type: 'manage', game: instance })}>
              Collections and cover
            </DropdownMenuItem>
            {collection && collection.mode !== 'dynamic' && (
              <DropdownMenuItem
                className="wrap-anywhere"
                disabled={library.locked}
                onClick={() => library.membership(collection.id, instance, false)}
              >
                Remove from {collection.title}
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
        </>
      }
    >
      <strong>{instance.name}</strong>
      {edition && <small className="installation-id">{edition}</small>}
      <MetaLine
        className="muted"
        items={
          played && Number.isFinite(played.valueOf())
            ? [
                <time key="played" dateTime={played.toISOString()} title={played.toLocaleString()}>
                  Last played {lastPlayedDate.format(played)}
                </time>,
              ]
            : (readingMetadata(instance, library.index.journals) ?? instanceMetadata(instance, !edition))
        }
      />
    </ShelfCard>
  );
}
