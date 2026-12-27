import { minecraftLoaderNames, minecraftLoaderVersion, type MinecraftSelection } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Failure, useAction, useRemote } from '../../renderer/actions';
import { useConnection } from '../../renderer/launcher-mode';
import type { DesktopApi } from '../../shared/desktop';

export type LaunchProfileApi = Pick<
  DesktopApi,
  'readMinecraftLaunchProfiles' | 'restoreMinecraftLaunchProfiles' | 'onLaunchReportChanged'
>;

export function versionLabel(selection: MinecraftSelection) {
  return [`Minecraft ${selection.version}`, minecraftLoaderNames[selection.loader], minecraftLoaderVersion(selection)]
    .filter(Boolean)
    .join(' ');
}

export function MinecraftLaunchProfiles({
  api,
  instanceId,
  openInstallation,
}: {
  api: LaunchProfileApi;
  instanceId: string;
  openInstallation?: () => void;
}) {
  const read = useRemote(useCallback(() => api.readMinecraftLaunchProfiles(instanceId), [api, instanceId]));
  const online = useConnection();
  const action = useAction();
  const [restored, setRestored] = useState(false);
  const result = useRef<HTMLParagraphElement>(null);
  const reload = read.reload;
  useEffect(
    () =>
      api.onLaunchReportChanged((id) => {
        if (id === instanceId) {
          setRestored(false);
          reload();
        }
      }),
    [api, instanceId, reload],
  );
  const status = read.data;
  if (read.error) return <Failure error={read.error} retry={reload} />;
  if (!status) return null;
  const busy = read.pending || action.pending;
  if (status.state === 'ready') {
    if (!restored && openInstallation) return null;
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
            size="sm"
            disabled={busy}
            onClick={() =>
              void action.run(async () => {
                try {
                  await api.restoreMinecraftLaunchProfiles(instanceId, target.revision);
                  setRestored(true);
                  read.accept({ state: 'ready' });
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
        {!target && openInstallation && (
          <Button size="sm" variant="outline" onClick={openInstallation}>
            Open Installation for repair
          </Button>
        )}
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void action.run(async () => reload())}>
          {read.pending ? 'Checking local profiles…' : 'Recheck local profiles'}
        </Button>
      </div>
    </div>
  );
}
