import {
  isActiveMinecraftPreparation,
  visualNovelPlugin,
  type Instance,
  type MinecraftPreparation,
  type Session,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { bundledInstancePresentation, type LaunchSetup } from '../../../plugins/builtin-plugins';
import type { DesktopApi } from '../../../shared/desktop';
import { Failure, Pending, useAction } from '../../actions';
import { useAutomaticBackup } from '../../saves';
import type { LibraryState } from '../model/library-state';
import { installationLabel } from '../model/library-model';
import { activeGameLabel, launchGame } from './game-launch';

type QuickPlayOptions = {
  active: boolean;
  api: DesktopApi;
  library: LibraryState;
  session: Session | null;
  preparations: ReadonlyMap<string, MinecraftPreparation>;
  open: (instance: Instance) => void;
  openPanel: (instance: Instance, panel: string, focusId?: string) => void;
  onLaunched: (instance: Instance) => void;
};

type Attempt = Pick<LibraryState, 'workspaceId' | 'groupId' | 'filter' | 'device'> & {
  instance: Instance;
  checking: boolean;
};
type Backup = ReturnType<typeof useAutomaticBackup>;

export function useQuickPlay({
  active,
  api,
  library,
  session,
  preparations,
  open,
  openPanel,
  onLaunched,
}: QuickPlayOptions) {
  const [attempt, setAttempt] = useState<Attempt>();
  const launch = useAction();
  const preparing = useMemo(() => {
    for (const preparation of preparations.values()) if (isActiveMinecraftPreparation(preparation)) return true;
    return false;
  }, [preparations]);
  const unavailable = (game: Instance) =>
    !active || !!session || library.pending || !!library.error || (game.kind === 'minecraft' && preparing);
  const { workspaceId, groupId, filter, device } = library;
  const selected = attempt && library.index.byId.get(attempt.instance.id);
  // A check belongs to this shelf and installation snapshot. Never replay the click on a replacement.
  if (
    attempt &&
    (attempt.workspaceId !== workspaceId ||
      attempt.groupId !== groupId ||
      attempt.filter !== filter ||
      attempt.device !== device ||
      !selected ||
      (attempt.checking && (selected !== attempt.instance || unavailable(selected))))
  )
    setAttempt(undefined);

  function action(instance: Instance) {
    const provider = bundledInstancePresentation(instance);
    const ready = provider?.canLaunch(instance);
    const install = instance.kind === 'minecraft' && !ready;
    const failed = selected?.id === instance.id && !attempt?.checking && !!launch.error;
    const setup = failed || !provider?.LaunchSetup || !ready;
    const busy = attempt?.checking || launch.pending;
    const disabled = busy || unavailable(instance);
    // The provider collection already has a Continue shortcut for reviewing the setup.
    const reading =
      instance.kind === 'visual-novel' &&
      groupId !== visualNovelPlugin.collection.id &&
      library.index.journals?.get(instance.id)?.status === 'reading';
    let label = reading ? 'Continue' : 'Play';
    if (setup) label = install ? 'Install' : 'Set up';
    if (isActiveMinecraftPreparation(preparations.get(instance.id))) label = 'Preparing…';
    if (busy && selected?.id === instance.id) label = 'Starting…';
    if (session?.instanceId === instance.id) label = activeGameLabel(session);
    return {
      label,
      disabled,
      run() {
        if (disabled) return;
        if (install) return openPanel(instance, 'overview', 'minecraft-preparation-heading');
        if (setup) {
          setAttempt(undefined);
          return open(instance);
        }
        setAttempt({ instance, workspaceId, groupId, filter, device, checking: true });
      },
    };
  }

  function decide(instance: Instance, setup: LaunchSetup, backup: Backup) {
    const reviewSaves = !backup.status || backup.status.state === 'running';
    const choice = setup.requiredChoice;
    if (reviewSaves || choice || setup.blocked) {
      setAttempt(undefined);
      if (reviewSaves) return openPanel(instance, 'saves', 'saves-heading');
      if (choice) return openPanel(instance, choice.panel, choice.focusId);
      if (instance.modProfile) return openPanel(instance, 'thunderstore', 'mod-profiles');
      return open(instance);
    }
    setAttempt((current) => current && { ...current, checking: false });
    void launch.run(async () => {
      try {
        await launchGame(api, instance, setup);
      } catch (error) {
        if (instance.kind === 'local' && !instance.openSource) library.reload();
        throw error;
      }
      onLaunched(instance);
    });
  }

  const feedback: ReactNode = selected && attempt && (
    <PlayFeedback
      key={selected.id}
      api={api}
      instance={selected}
      name={installationLabel(selected.name, library.index.editionLabels.get(selected.id))}
      openPanel={openPanel}
      check={attempt.checking ? decide : undefined}
      launch={launch}
    />
  );
  return { action, feedback };
}

type FeedbackProps = Pick<QuickPlayOptions, 'api' | 'openPanel'> & {
  instance: Instance;
  name: string;
  launch: ReturnType<typeof useAction>;
  check: ((instance: Instance, setup: LaunchSetup, backup: Backup) => void) | undefined;
};

function PlayFeedback({ api, instance, name, openPanel, launch, check }: FeedbackProps) {
  const backup = useAutomaticBackup(api, instance.id);
  const Provider = bundledInstancePresentation(instance)?.LaunchSetup;
  if (check && Provider)
    return (
      <Provider api={api} instance={instance} instanceUnavailable={false} preparing={false}>
        {(setup) => <LaunchDecision setup={setup} backup={backup} decide={() => check(instance, setup, backup)} />}
      </Provider>
    );
  return (
    <>
      {launch.pending && <Pending>Starting {name}…</Pending>}
      {launch.error && (
        <div className="grid gap-2">
          <Failure reveal error={name + ' · ' + launch.error} />
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            onClick={() => openPanel(instance, 'logs', 'launch-log-heading')}
          >
            View launch log
          </Button>
        </div>
      )}
      {backup.status?.state === 'running' && <Pending>Backing up saves for {name}…</Pending>}
      {backup.status?.state === 'failed' && (
        <div className="grid gap-2">
          <Failure error={name + ' · Automatic backup failed.'} />
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            onClick={() => openPanel(instance, 'saves', 'saves-heading')}
          >
            Open save history
          </Button>
        </div>
      )}
    </>
  );
}

function LaunchDecision({ setup, backup, decide }: { setup: LaunchSetup; backup: Backup; decide: () => void }) {
  const decided = useRef(false);
  useEffect(() => {
    if (decided.current || (!backup.status && backup.error === undefined)) return;
    if (setup.checking && backup.status && backup.status.state !== 'running') return;
    decided.current = true;
    decide();
  }, [setup, backup, decide]);
  return <Pending>Checking launch setup…</Pending>;
}
