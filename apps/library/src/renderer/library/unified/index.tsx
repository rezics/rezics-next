import type { Instance } from '@rezics/launcher-contract';
import type { LibraryReader, LibraryRef } from '@rezics/library-contract';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { useMemo, useState } from 'react';
import { forCloudAccount } from '../../../shared/cloud';
import type { DesktopApi } from '../../../shared/desktop';
import { typedShelves } from '../../../shared/library-cloud';
import { useAction } from '../../actions';
import { useOnlineCatalogue } from '../../library-mode';
import type { LibraryState } from '../model/library-state';
import type { GameMatch } from './matches';
import { useGameSource, type Source } from './online';
import { Results } from './results';
import { SaveGame } from './save-game';

export type GamePickerProps = {
  api: Pick<DesktopApi, 'runCloudCommand' | 'searchInstallGames'>;
  resources: Pick<LibraryReader, 'save'>;
  accountId: string | null;
  library: Pick<LibraryState, 'index' | 'data' | 'error' | 'reload'>;
  active: boolean;
  openGame(instance: Instance): void;
  saved(ref: LibraryRef): void;
  close(): void;
};

const choices: { value: Source; label: string }[] = [
  ...typedShelves.flatMap(({ source, title }) => (source.kind === 'shelf' ? [{ value: source.id, label: title }] : [])),
  { value: 'owned', label: 'Games I own' },
  { value: 'collections', label: 'Collections' },
  { value: 'catalogue', label: 'Catalogue' },
];

export function GamePicker(props: GamePickerProps) {
  const online = useOnlineCatalogue();
  const accountId = online.visible ? props.accountId : null;
  return <Picker key={accountId ?? 'guest'} {...props} accountId={accountId} online={online} />;
}

type PickerProps = GamePickerProps & { online: ReturnType<typeof useOnlineCatalogue> };

function Picker(props: PickerProps) {
  const [visited, setVisited] = useState(props.active);
  const [source, setSource] = useState<Source>(props.accountId ? 'video-games' : 'catalogue');
  const [generation, setGeneration] = useState(0);
  // A new account can connect while an installation is open. Wait for a visible visit.
  if (!visited && !props.active) return null;
  if (!visited) setVisited(true);
  return (
    <Review
      key={source + generation}
      {...props}
      source={source}
      choose={setSource}
      restart={() => setGeneration((old) => old + 1)}
    />
  );
}

export type SaveChoice = { game: GameMatch; remember(ref: LibraryRef): void };

function Review({
  source,
  choose,
  restart,
  online,
  ...props
}: PickerProps & { source: Source; choose(source: Source): void; restart(): void }) {
  const { active, api, accountId, close, resources, saved } = props;
  const cloud = useMemo(() => (accountId ? forCloudAccount(api, accountId) : undefined), [api, accountId]);
  // Keep the private handle outside the dialog portal during an installation or resource visit.
  const remote = useGameSource(cloud, accountId, source);
  const [choice, setChoice] = useState<SaveChoice>();
  const action = useAction();
  const back = () => setChoice(undefined);

  return (
    <ResponsiveDialog
      open={active}
      onOpenChange={(open) => {
        if (!active || open || action.pending) return;
        if (choice) back();
        else close();
      }}
      title={choice ? 'Save as a game' : 'Find a game'}
      description={
        choice
          ? 'Choose an installation separately on each device.'
          : !online.visible
            ? 'Connect an account for private shelves, owned games and Collections.'
            : accountId
              ? 'Save a private game or open a linked installation.'
              : 'Save a game on this device or open a linked installation.'
      }
      closeLabel={choice ? 'Back' : 'Close'}
      finalFocus={() => false}
      className="gap-4 sm:max-w-2xl"
    >
      <div hidden={!!choice} inert={!active}>
        <div className="grid min-w-0 gap-3">
          {accountId && (
            <div className="actions" role="group" aria-label="Game source">
              {choices.map(({ value, label }) => (
                <Button
                  key={value}
                  size="sm"
                  className="ui-control-sm"
                  variant={source === value ? 'secondary' : 'ghost'}
                  aria-pressed={source === value}
                  onClick={() => choose(value)}
                >
                  {label}
                </Button>
              ))}
            </div>
          )}
          {online.visible ? (
            <Results
              {...props}
              active={active && !choice}
              source={source}
              restart={restart}
              remote={remote}
              review={setChoice}
            />
          ) : online.open ? (
            <Button className="ui-control justify-self-start" onClick={online.open}>
              Browse Catalogue online
            </Button>
          ) : (
            <p className="muted">Reconnect to search the public Catalogue. You can still import a local game.</p>
          )}
        </div>
      </div>
      {choice && (
        <SaveGame
          game={choice.game}
          personal={!!accountId}
          resources={resources}
          action={action}
          saved={(ref) => {
            choice.remember(ref);
            back();
            saved(ref);
          }}
        />
      )}
    </ResponsiveDialog>
  );
}
