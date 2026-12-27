import {
  isActiveMinecraftPreparation,
  type Instance,
  type MinecraftPreparation,
  type MinecraftPreparationMode,
  type MinecraftPreparationPhase,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Progress } from '@rezics/ui/shadcn/progress';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Failure, Pending, useAction, useRemote } from '../../renderer/actions';
import { useConnection } from '../../renderer/launcher-mode';
import { DownloadSourceChoice, type DownloadSourceApi, useDownloadSource, VerifiedDownloads } from './download-source';
import { MinecraftLaunchProfiles, type LaunchProfileApi } from './launch-profiles';
import type { DesktopApi } from '../../shared/desktop';

const phaseLabel: Record<MinecraftPreparationPhase, string> = {
  queued: 'Waiting for shared game files…',
  'waiting-for-game': 'Waiting for Minecraft to close…',
  version: 'Checking Minecraft version…',
  loader: 'Preparing mod loader…',
  libraries: 'Checking libraries…',
  assets: 'Checking game assets…',
  java: 'Checking Java runtime…',
  worlds: 'Preparing worlds…',
  verify: 'Verifying installation…',
};

export type ReadPreparationApi = DownloadSourceApi &
  Pick<DesktopApi, 'readMinecraftPreparation' | 'cancelMinecraftPreparation'>;

export function useMinecraftPreparation(
  api: ReadPreparationApi,
  instanceId: string,
  live: MinecraftPreparation | undefined,
) {
  const source = useDownloadSource(api);
  const load = useCallback(() => api.readMinecraftPreparation(instanceId), [api, instanceId]);
  const { data, error, pending, reload } = useRemote(load);
  const attempt = live ?? (data?.instanceId === instanceId ? data : null);
  return {
    source,
    attempt,
    active: isActiveMinecraftPreparation(attempt),
    error: live ? undefined : error,
    pending,
    reload,
  };
}

export function useMinecraftPreparations(
  api: Pick<DesktopApi, 'readMinecraftPreparationActivity' | 'onMinecraftPreparation'>,
  reloadInstances: () => void,
) {
  const [attempts, setAttempts] = useState(() => new Map<string, MinecraftPreparation>());
  useEffect(() => {
    let subscribed = true;
    const received = new Set<string>();
    const unsubscribe = api.onMinecraftPreparation((attempt) => {
      if (!subscribed) return;
      received.add(attempt.instanceId);
      setAttempts((previous) => new Map(previous).set(attempt.instanceId, attempt));
      if (attempt.state === 'ready') reloadInstances();
    });
    void api.readMinecraftPreparationActivity().then(
      (snapshot) => {
        if (!subscribed) return;
        // A phase or terminal event observed during the request is newer than its snapshot.
        const initial = snapshot.filter(({ instanceId }) => !received.has(instanceId));
        setAttempts(
          (previous) => new Map([...previous, ...initial.map((attempt) => [attempt.instanceId, attempt] as const)]),
        );
        reloadInstances();
      },
      () => {},
    );
    return () => {
      subscribed = false;
      unsubscribe();
    };
  }, [api, reloadInstances]);
  return attempts;
}

function preparationStatus(attempt: MinecraftPreparation) {
  if (attempt.state === 'cancelling') return 'Cancelling preparation…';
  if (attempt.state === 'cancelled') return 'Cancelled';
  if (attempt.interrupted) return 'Interrupted';
  if (attempt.state === 'failed') return 'Failed';
  if (attempt.state === 'ready') return 'Ready';
  return phaseLabel[attempt.phase];
}

export function PreparationProgress({ attempt }: { attempt: MinecraftPreparation }) {
  return (
    <div className="grid min-w-0 gap-2">
      <Pending>
        {operations[attempt.mode]} · {preparationStatus(attempt)}
      </Pending>
      <ResourceProgress attempt={attempt} />
      <VerifiedDownloads attempt={attempt} />
    </div>
  );
}

const number = new Intl.NumberFormat();
const attemptTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' });

function ResourceProgress({ attempt }: { attempt: MinecraftPreparation }) {
  const { phase, progress } = attempt;
  if (!progress || (phase !== 'assets' && phase !== 'libraries')) return null;
  const resource = phase === 'assets' ? 'game assets' : 'libraries';
  const { completed, total } = progress;
  const count = `This phase · ${number.format(completed)} of ${number.format(total)} ${resource} checked`;
  return (
    <Progress
      aria-label={`Minecraft ${resource} progress`}
      aria-valuetext={count}
      value={completed}
      max={total}
      className="gap-1"
    >
      <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
    </Progress>
  );
}

const operations: Record<MinecraftPreparationMode, string> = {
  install: 'Install',
  repair: 'Repair',
  upgrade: 'Change version',
};

export function MinecraftPreparationActivity({
  api,
  active,
  interrupted,
  recent,
  instances,
  open,
}: {
  api: Pick<DesktopApi, 'cancelMinecraftPreparation'>;
  active: MinecraftPreparation[];
  interrupted: MinecraftPreparation[];
  recent: MinecraftPreparation | undefined;
  instances: Instance[];
  open: (instance: Instance, mode: MinecraftPreparationMode) => void;
}) {
  const [dismissed, dismiss] = useState(() => new Set<string>());
  const byId = new Map(instances.map((instance) => [instance.id, instance]));
  const recoverable = interrupted
    .filter(({ id, instanceId }) => !dismissed.has(id) && byId.has(instanceId))
    .sort((left, right) => right.updatedAt - left.updatedAt);
  const visible = [...active, ...recoverable];
  if (recent && !dismissed.has(recent.id)) visible.push(recent);
  if (!visible.length) return null;
  return (
    <section className="grid gap-2" aria-labelledby="preparation-activity-heading">
      <h2 id="preparation-activity-heading" className="px-2 text-xs font-semibold">
        Minecraft preparation
      </h2>
      <ul className="grid gap-2">
        {visible.map((attempt) => {
          const instance = byId.get(attempt.instanceId);
          return (
            <PreparationActivityRow
              key={attempt.id}
              api={api}
              instance={instance}
              attempt={attempt}
              open={open}
              dismiss={() => dismiss((previous) => new Set(previous).add(attempt.id))}
            />
          );
        })}
      </ul>
    </section>
  );
}

function PreparationActivityRow({
  api,
  attempt,
  instance,
  open,
  dismiss,
}: {
  api: Pick<DesktopApi, 'cancelMinecraftPreparation'>;
  attempt: MinecraftPreparation;
  instance: Instance | undefined;
  open: (instance: Instance, mode: MinecraftPreparationMode) => void;
  dismiss: () => void;
}) {
  const cancel = useAction();
  const name = instance?.name ?? 'Minecraft instance';
  return (
    <li aria-label={name} className="grid min-w-0 gap-2 rounded-md bg-card p-2">
      <Button
        size="sm"
        variant="ghost"
        className="h-auto min-w-0 justify-start px-0 whitespace-normal [overflow-wrap:anywhere]"
        disabled={!instance}
        onClick={() => {
          if (instance) open(instance, attempt.mode);
        }}
      >
        Open {attempt.mode === 'upgrade' ? 'Version' : 'Installation'} · {name}
      </Button>
      <p role="status" className="text-xs text-muted-foreground">
        {operations[attempt.mode]} · {preparationStatus(attempt)}
      </p>
      {isActiveMinecraftPreparation(attempt) && <ResourceProgress attempt={attempt} />}
      {isActiveMinecraftPreparation(attempt) ? (
        <Button
          className="justify-self-start"
          size="sm"
          variant="outline"
          disabled={cancel.pending || !attempt.cancellable}
          onClick={() => void cancel.run(() => api.cancelMinecraftPreparation(attempt.instanceId, attempt.id))}
        >
          Cancel
        </Button>
      ) : (
        <Button className="justify-self-start" size="sm" variant="ghost" onClick={dismiss}>
          Dismiss
        </Button>
      )}
      <Failure error={cancel.error} />
    </li>
  );
}

export function MinecraftPreparationPanel({
  reviewVersion,
  api,
  instanceId,
  prepared,
  running,
  preparation,
}: {
  api: ReadPreparationApi & LaunchProfileApi & Pick<DesktopApi, 'startMinecraftPreparation'>;
  instanceId: string;
  prepared: boolean;
  reviewVersion: () => void;
  running: boolean;
  preparation: MinecraftPreparation | undefined;
}) {
  const { source, attempt, active, error, pending, reload } = useMinecraftPreparation(api, instanceId, preparation);
  const action = useAction();
  const online = useConnection();
  const install = attempt?.mode !== 'upgrade' ? attempt : null;
  const previousMode = install?.mode;
  const retry =
    (previousMode === 'install' || previousMode === 'repair') &&
    (install?.state === 'failed' || install?.state === 'cancelled');
  const mode: Exclude<MinecraftPreparationMode, 'upgrade'> = retry ? previousMode : prepared ? 'repair' : 'install';
  const startLabel = mode === 'repair' ? 'Verify and repair' : 'Prepare Minecraft';
  const outcome = useRef<HTMLParagraphElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const activeId = useRef<string | undefined>(undefined);
  useEffect(() => {
    // Cancel can become a new verification button under keyboard focus.
    if (install && !active && activeId.current === install.id && document.activeElement === start.current) {
      outcome.current?.focus();
    }
    activeId.current = active ? install?.id : undefined;
  }, [active, install]);

  return (
    <section className="grid min-w-0 gap-3" aria-labelledby="minecraft-preparation-heading">
      <h2 id="minecraft-preparation-heading" className="text-base font-semibold" tabIndex={-1}>
        Installation
      </h2>
      {!attempt && pending && <Pending>Reading installation status…</Pending>}
      <Failure error={error} retry={reload} />
      <Failure error={action.error} />
      {attempt?.mode === 'upgrade' && (attempt.state === 'failed' || attempt.state === 'cancelled') && (
        <div className="actions">
          <span className="muted">
            Last version change {attempt.interrupted ? 'interrupted' : attempt.state}. The current version is unchanged.
          </span>
          <Button size="sm" variant="outline" onClick={reviewVersion}>
            View version change
          </Button>
        </div>
      )}
      {install && !active && (
        <div className="grid min-w-0 gap-1 text-sm">
          <p ref={outcome} role="status" tabIndex={-1} className="flex flex-wrap items-baseline gap-x-2">
            <strong>
              Last {install.mode} · {preparationStatus(install)}
            </strong>
            <time className="text-xs text-muted-foreground" dateTime={new Date(install.updatedAt).toISOString()}>
              {attemptTime.format(install.updatedAt)}
            </time>
          </p>
          {install.state === 'failed' && <Failure error={install.error} />}
          {install.state === 'cancelled' && <p className="muted">A retry can reuse verified downloads.</p>}
          <VerifiedDownloads attempt={install} />
        </div>
      )}
      {prepared && !active && !running && (
        <MinecraftLaunchProfiles key={instanceId} api={api} instanceId={instanceId} />
      )}
      {!online && !active && <p className="muted">Reconnect to download or verify the full installation.</p>}
      {active && attempt && <PreparationProgress attempt={attempt} />}
      <Failure error={source.error} retry={source.reload} />
      <div className="flex flex-wrap items-center gap-2">
        {active ? (
          <Button
            variant="outline"
            size="sm"
            disabled={action.pending || !attempt?.cancellable}
            onClick={() =>
              void action.run(async () => {
                if (attempt) await api.cancelMinecraftPreparation(instanceId, attempt.id);
              })
            }
          >
            Cancel
          </Button>
        ) : (
          <Button
            ref={start}
            id="minecraft-verify"
            className="scroll-my-36"
            focusableWhenDisabled={online && !running}
            variant={prepared ? 'outline' : 'default'}
            size="sm"
            disabled={!online || running || action.pending || (pending && !attempt) || source.pending || !!source.error}
            onClick={() => void action.run(() => api.startMinecraftPreparation(instanceId, mode))}
          >
            {retry ? (mode === 'repair' ? 'Retry repair' : 'Retry preparation') : startLabel}
          </Button>
        )}
        <DownloadSourceChoice source={source} active={active} />
        {running && !active && <p className="text-sm text-muted-foreground">Close Minecraft to check its files.</p>}
      </div>
    </section>
  );
}
