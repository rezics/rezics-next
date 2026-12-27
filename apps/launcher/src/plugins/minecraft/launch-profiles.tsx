import {
  minecraftLoaderNames,
  minecraftLoaderVersion,
  type MinecraftLaunchProfiles as ProfileStatus,
  type MinecraftSelection,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Failure, useAction, useRemote } from '../../renderer/actions';
import { useConnection } from '../../renderer/launcher-mode';
import type { DesktopApi } from '../../shared/desktop';
import type { LaunchSetup } from '../builtin-plugins';

export type LaunchProfileApi = Pick<
  DesktopApi,
  'readMinecraftLaunchProfiles' | 'restoreMinecraftLaunchProfiles' | 'onLaunchReportChanged'
>;

export function versionLabel(selection: MinecraftSelection) {
  return [`Minecraft ${selection.version}`, minecraftLoaderNames[selection.loader], minecraftLoaderVersion(selection)]
    .filter(Boolean)
    .join(' ');
}

export function useLaunchProfiles(api: LaunchProfileApi, instanceId: string, enabled: boolean) {
  const read = useRemote<ProfileStatus | { state: 'restored' } | null>(
    useCallback(
      () => (enabled ? api.readMinecraftLaunchProfiles(instanceId) : Promise.resolve(null)),
      [api, instanceId, enabled],
    ),
  );
  const reload = read.reload;
  useEffect(() => {
    if (!enabled) return;
    return api.onLaunchReportChanged((id) => {
      if (id === instanceId) reload();
    });
  }, [api, enabled, instanceId, reload]);
  return read;
}

type ProfileRead = ReturnType<typeof useLaunchProfiles>;
export const InstanceLaunchProfiles = createContext<ProfileRead | null>(null);

export function requiredInstallation(status: ProfileRead['data'], online: boolean): LaunchSetup['requiredChoice'] {
  if (status?.state !== 'unavailable' && status?.state !== 'repairable') return;
  const destination = { label: 'Open Installation', panel: 'overview', recovery: 'repair' } as const;
  if (status.state === 'repairable')
    return {
      ...destination,
      focusId: 'minecraft-restore-profiles',
      message: 'Launch profiles need repair. A local copy is available.',
    };
  if (status.reason === 'storage')
    return {
      ...destination,
      focusId: 'minecraft-recheck-profiles',
      message: 'Check access to the launch profile folder.',
    };
  return {
    ...destination,
    focusId: online ? 'minecraft-verify' : 'minecraft-recheck-profiles',
    message: 'A launch profile is missing or damaged.',
  };
}

type ProfileProps = { api: LaunchProfileApi; instanceId: string; openInstallation?: (focusId: string) => void };

export function MinecraftLaunchProfiles(props: ProfileProps) {
  const shared = useContext(InstanceLaunchProfiles);
  return shared ? <ProfileControls {...props} read={shared} /> : <StandaloneProfiles {...props} />;
}

function StandaloneProfiles(props: ProfileProps) {
  const read = useLaunchProfiles(props.api, props.instanceId, true);
  return <ProfileControls {...props} read={read} />;
}

function ProfileControls({ api, instanceId, openInstallation, read }: ProfileProps & { read: ProfileRead }) {
  const online = useConnection();
  const action = useAction();
  const result = useRef<HTMLParagraphElement>(null);
  const [recheck, setRecheck] = useState<'pending' | 'matched'>();
  const { reload, data: status } = read;
  useEffect(() => {
    if (recheck !== 'pending' || read.pending) return;
    setRecheck(status?.state === 'ready' ? 'matched' : undefined);
    if (document.activeElement === document.body) result.current?.focus();
  }, [recheck, read.pending, status]);
  if (read.error) return <Failure error={read.error} retry={reload} />;
  if (!status) return null;
  const busy = read.pending || action.pending;
  if (status.state === 'ready' || status.state === 'restored') {
    const restored = status.state === 'restored';
    if (!restored && !recheck && openInstallation) return null;
    return (
      <p role="status" tabIndex={-1} ref={result} className="text-sm text-muted-foreground">
        {restored ? 'Launch profiles restored. Try Play again.' : 'Launch profiles match the installed version.'}
      </p>
    );
  }
  if (status.state === 'unverified')
    return openInstallation ? null : (
      <p className="muted">No saved profile checksums. Use Verify and repair online to record them.</p>
    );
  const target = status.state === 'repairable' ? status : undefined;
  const installation = requiredInstallation(status, online);
  const title =
    target?.profiles.length === 2
      ? 'Game and loader profiles'
      : target?.profiles[0] === 'loader'
        ? 'Loader profile'
        : 'Game profile';
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      {target ? (
        <>
          <p className="font-medium wrap-anywhere">
            {title} · {versionLabel(target.selection)}
          </p>
          <p>
            An exact local copy can repair these shared launch files. The version, Java, worlds and mods stay unchanged.
          </p>
        </>
      ) : (
        <div role="status" className="grid gap-1">
          <strong>
            {status.state === 'unavailable' && status.reason === 'storage'
              ? 'Check the launch profile folder for file links or access problems.'
              : 'No matching local copy of the game or loader profile.'}
          </strong>
          {openInstallation ? (
            <p>
              {online
                ? 'Open Installation in Overview to verify and repair files online.'
                : 'You can open Installation in Overview now. Reconnect to verify and repair files.'}
            </p>
          ) : (
            online && <p>Online repair verifies the installation and downloads missing or damaged files.</p>
          )}
        </div>
      )}
      <Failure error={action.error} />
      <div className="actions">
        {target && (
          <Button
            id={openInstallation ? undefined : 'minecraft-restore-profiles'}
            className="scroll-my-36"
            size="sm"
            disabled={busy}
            focusableWhenDisabled
            onClick={() =>
              void action.run(async () => {
                try {
                  await api.restoreMinecraftLaunchProfiles(instanceId, target.revision);
                  read.accept({ state: 'restored' });
                  requestAnimationFrame(() => result.current?.focus());
                } catch (error) {
                  reload();
                  throw error;
                }
              })
            }
          >
            Restore launch profiles
          </Button>
        )}
        {!target && openInstallation && installation && (
          <Button size="sm" variant="outline" onClick={() => openInstallation(installation.focusId)}>
            Open Installation for repair
          </Button>
        )}
        <Button
          id={openInstallation ? undefined : 'minecraft-recheck-profiles'}
          className="scroll-my-36"
          size="sm"
          variant="ghost"
          disabled={busy}
          focusableWhenDisabled
          onClick={() => {
            setRecheck('pending');
            void action.run(async () => reload());
          }}
        >
          {read.pending ? 'Checking local profiles…' : 'Recheck local profiles'}
        </Button>
      </div>
    </div>
  );
}
