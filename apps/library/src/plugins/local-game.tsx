import {
  installSourceLabel,
  installPlatforms,
  localGamePlugin,
  type Instance,
  type LocalGameSettings,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { CircleAlert, CircleCheck, FolderOpen, Gamepad2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useId } from 'react';
import { Failure, Pending, useAction, useRemote } from '../renderer/actions';
import type { DesktopApi } from '../shared/desktop';
import type { OfferRepair } from '../shared/agent-cloud';
import { LocalGameForm } from './local-game-settings';
import { ModProfiles, LocalGameSetup } from './thunderstore';

type PanelProps = {
  api: Pick<
    DesktopApi,
    | 'readLocalGameSettings'
    | 'reviewLocalGameLocations'
    | 'updateLocalGameSettings'
    | 'previewProviderSave'
    | 'applyProviderSave'
    | 'onInstalledChanged'
    | 'pickPath'
    | 'openInstanceFolder'
    | 'searchInstallGames'
    | 'searchInstallPlatforms'
  >;
  instance: Instance;
  running: boolean;
};

function useSettings(api: PanelProps['api'], id: string) {
  const remote = useRemote(useCallback(() => api.readLocalGameSettings(id), [api, id]));
  const reload = remote.reload;
  useEffect(() => api.onInstalledChanged(reload), [api, reload]);
  return remote;
}

function Detail({ label, value, note }: { label: string; value: string; note?: string | undefined }) {
  return (
    <div className="grid min-w-0 gap-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <dt className="muted">{label}</dt>
      <dd className="grid min-w-0 gap-1 text-sm [overflow-wrap:anywhere]">
        <span className="select-text">{value}</span>
        {note && <span className="muted">{note}</span>}
      </dd>
    </div>
  );
}

function Installation({ data, running }: { data: LocalGameSettings; running: boolean }) {
  const { issues, openSource, launchArguments } = data;
  const saveNote = data.saveSuggestion
    ? `Review detected ${data.saveSuggestion.engine} saves in Settings.`
    : data.defaultSaveDirectory
      ? issues.saveDirectory
        ? 'No accessible save folder yet. Check again after saving in the game.'
        : 'Default location'
      : (issues.saveDirectory ?? 'Custom location');
  const blocked = issues.executable || issues.workingDirectory || issues.launchArguments;
  const status = running
    ? 'Session active'
    : blocked
      ? openSource
        ? 'Repair needed'
        : 'Check launch settings'
      : 'Launch files available';
  const StatusIcon = blocked && !running ? CircleAlert : CircleCheck;
  return (
    <div className="grid min-w-0 gap-2">
      <div role="status" className="actions text-sm font-medium">
        <StatusIcon aria-hidden="true" className="size-4" />
        {status}
      </div>
      {openSource && (
        <p className="muted">
          {blocked
            ? 'Use Repair game to recover the installed release.'
            : 'Launcher verifies this release before each launch.'}{' '}
          Launcher manages its files and launch settings.
        </p>
      )}
      <dl className="min-w-0 divide-y">
        <Detail
          label="Installed from"
          value={openSource ? installPlatforms.rezics : installSourceLabel(data.installSource)}
          note={
            data.installSource?.platform === 'steam' && data.installSource.steamAppId
              ? 'Steam AppID ' + data.installSource.steamAppId
              : data.installSource?.platform === 'custom'
                ? data.installSource.platformId
                : undefined
          }
        />
        {openSource && (
          <>
            <Detail label="Version" value={openSource.version} />
            <Detail label="Package" value={openSource.packageId} />
            <Detail label="Release" value={openSource.releaseId} />
          </>
        )}
        <Detail
          label="Game executable"
          value={data.executable}
          note={issues.executable && (openSource ? 'Executable unavailable.' : issues.executable)}
        />
        <Detail
          label="Working folder"
          value={data.workingDirectory}
          note={issues.workingDirectory && (openSource ? 'Folder unavailable.' : issues.workingDirectory)}
        />
        <Detail label="Save folder" value={data.saveDirectory} note={saveNote} />
        {!openSource && (
          <Detail
            label="Launch arguments"
            value={launchArguments.length ? `${launchArguments.length} configured` : 'None'}
            note={issues.launchArguments}
          />
        )}
      </dl>
    </div>
  );
}

function LocalGameOverview({
  api,
  instance,
  running,
  selectPanel,
}: PanelProps & { selectPanel: (panel: string, focus: string) => void }) {
  const heading = useId();
  const remote = useSettings(api, instance.id);
  const folder = useAction();
  const data = remote.data;
  const managed = instance.openSource ?? data?.openSource;
  return (
    <section className="stack min-w-0" aria-labelledby={heading}>
      <div className="section-heading">
        <h2 id={heading}>{managed ? 'Open-source installation' : 'Local installation'}</h2>
        <div className="actions">
          <Button size="sm" variant="ghost" disabled={remote.pending} onClick={remote.reload}>
            <RefreshCw aria-hidden="true" data-icon="inline-start" /> Check again
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!data || !!data.issues.workingDirectory || folder.pending}
            onClick={() => void folder.run(() => api.openInstanceFolder(instance.id))}
          >
            <FolderOpen aria-hidden="true" data-icon="inline-start" /> Open working folder
          </Button>
          {!managed && (
            <Button size="sm" variant="outline" onClick={() => selectPanel('settings', 'local-settings-heading')}>
              {data?.issues.executable || data?.issues.workingDirectory ? 'Locate game' : 'Edit settings'}
            </Button>
          )}
        </div>
      </div>
      {remote.pending && !data && <Pending>Checking game files…</Pending>}
      <Failure error={remote.error} retry={remote.reload} />
      <Failure error={folder.error} />
      {data && <Installation data={data} running={running} />}
    </section>
  );
}

function LocalGameSettingsPanel({
  api,
  instance,
  selectPanel,
  offerRepair,
  running,
  refresh,
  resolveLaunchIssue,
}: PanelProps & {
  selectPanel: (panel: string, focus: string) => void;
  refresh: () => void;
  offerRepair?: OfferRepair | undefined;
  resolveLaunchIssue?: (kind: 'executable') => Promise<void>;
}) {
  const heading = 'local-settings-heading';
  const remote = useSettings(api, instance.id);
  const data = remote.data;
  return (
    <section className="stack min-w-0" aria-labelledby={heading}>
      <h2 id={heading} tabIndex={-1}>
        Local game settings
      </h2>
      {remote.pending && !data && <Pending>Loading game settings…</Pending>}
      <Failure error={remote.error} retry={remote.reload} />
      {data &&
        (instance.openSource || data.openSource ? (
          <Installation data={data} running={running} />
        ) : (
          <LocalGameForm
            key={instance.id}
            api={api}
            instanceId={instance.id}
            settings={data}
            offerRepair={offerRepair}
            running={running}
            loading={remote.pending}
            reload={remote.reload}
            openSaves={() => selectPanel('saves', 'saves-heading')}
            refresh={(launchChanged) => {
              if (launchChanged) void resolveLaunchIssue?.('executable');
              refresh();
            }}
          />
        ))}
    </section>
  );
}

export const localGameFrontend = {
  manifest: localGamePlugin,
  panels: {
    overview: { label: 'Overview', Component: LocalGameOverview },
    thunderstore: { label: 'Mod profiles', Component: ModProfiles },
    settings: { label: 'Settings', Component: LocalGameSettingsPanel },
  },
  instance: {
    Icon: Gamepad2,
    LaunchSetup: LocalGameSetup,
    canLaunch: () => true,
    metadata: () => ['Local game'],
  },
};
