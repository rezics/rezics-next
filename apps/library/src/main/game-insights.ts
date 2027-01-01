import { createKernelClient } from '@rezics/client';
import type { PackageInstallControl, ReleaseRef, Session } from '@rezics/launcher-contract';
import type { Launcher } from '@rezics/launcher-core';
import { randomUUID } from 'node:crypto';
import { serviceRoot } from './activity-native';
import type { createRezicsDevice, DeviceOptions } from './rezics-device';

type Device = Pick<ReturnType<typeof createRezicsDevice>, 'currentAccount' | 'authorize'>;
type Observation = Parameters<ReturnType<typeof createKernelClient>['launcher']['studio']['observations']['post']>[0];
type Stage = Observation['stages'][number];
type Viewer = NonNullable<ReturnType<Device['currentAccount']>>;

/** Network reporting is optional. No local job, path, credential or game log enters an observation. */
export function gameInsights(
  core: Pick<Launcher, 'readLocalGameSettings'>,
  device: Device,
  options: Pick<DeviceOptions, 'catalogUrl' | 'fetcher'>,
  consentAccount = process.env.REZICS_GAME_METRICS_ACCOUNT,
) {
  const attempted = new Set<string>();
  let boundary: AbortSignal | undefined;

  function viewer() {
    if (!consentAccount) return;
    const current = device.currentAccount(true);
    if (!current || current.accountId !== consentAccount || current.signal.aborted) return;
    if (boundary !== current.signal) {
      attempted.clear();
      boundary = current.signal;
    }
    return current;
  }

  async function send(user: Viewer, ref: ReleaseRef, stages: Stage[]) {
    const { platform, arch } = process;
    if (user.signal.aborted || (platform !== 'linux' && platform !== 'win32') || (arch !== 'x64' && arch !== 'arm64'))
      return;
    const grant = await device.authorize(['launcher:report']);
    if (user.signal.aborted || grant.signal.aborted || grant.accountId !== user.accountId) return;
    const client = createKernelClient(serviceRoot(options.catalogUrl), {
      fetch: grant.signedFetch(options.fetcher ?? fetch),
    });
    await client.launcher.studio.observations.post(
      {
        packageId: ref.packageId,
        releaseId: ref.releaseId,
        day: new Date().toISOString().slice(0, 10),
        consent: true,
        platform,
        arch,
        stages,
      },
      {
        headers: { 'idempotency-key': JSON.stringify(randomUUID()) },
        fetch: {
          cache: 'no-store',
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.any([grant.signal, user.signal, AbortSignal.timeout(5000)]),
        },
      },
    );
  }

  async function installed(user: Viewer, id: string, stage: Stage) {
    if (user.signal.aborted || !id.startsWith('game-')) return;
    const { openSource } = await core.readLocalGameSettings(id);
    if (openSource) await send(user, openSource, [stage]);
  }

  return {
    async impression<T>(ref: ReleaseRef, read: () => Promise<T>) {
      const user = viewer();
      const result = await read();
      if (user) void send(user, ref, ['impression']).catch(() => {});
      return result;
    },
    async transfer<T>(
      ref: ReleaseRef,
      control: PackageInstallControl,
      install: (control: PackageInstallControl) => Promise<T>,
    ) {
      const user = viewer();
      if (!user) return install(control);
      const key = JSON.stringify([ref.packageId, ref.releaseId]);
      const stages = new Set<Stage>();
      let failure: Stage = 'download-error';
      let position: number | undefined;
      let origin: string | undefined;
      try {
        const value = await install({
          ...control,
          report(progress) {
            if (progress.phase === 'downloading') {
              // A ZIP's index and payload may be on different hosts. Compare retries within one file.
              if (position !== progress.position) {
                if (progress.bytes > 0 || attempted.has(key)) stages.add('retry');
                position = progress.position;
                origin = undefined;
              } else if (failure === 'verification-error') {
                stages.add('verification-error');
                stages.add('retry');
              } else if (origin && progress.sourceOrigin && progress.sourceOrigin !== origin) stages.add('retry');
              origin = progress.sourceOrigin ?? origin;
              stages.add('download');
              failure = 'download-error';
            } else if (progress.phase === 'verifying') {
              if (progress.position === progress.total) stages.add('downloaded');
              failure = 'verification-error';
            } else if (progress.phase === 'staging' || progress.phase === 'publishing') {
              if (stages.has('downloaded')) stages.add('verified');
              failure = 'update-error';
            }
            control.report?.(progress);
          },
        });
        if (!user.signal.aborted && stages.has('download')) {
          stages.add('downloaded');
          stages.add('verified');
          if (stages.has('retry')) stages.add('recovered');
          attempted.delete(key);
        }
        return value;
      } catch (error) {
        if (!user.signal.aborted && !control.signal?.aborted && stages.has('download')) {
          stages.add(failure);
          if (attempted.size >= 64) attempted.delete(attempted.values().next().value!);
          attempted.add(key);
        }
        throw error;
      } finally {
        if (stages.size && !user.signal.aborted) void send(user, ref, [...stages]).catch(() => {});
      }
    },
    async launch(id: string, start: () => Promise<Session>) {
      const user = viewer();
      try {
        const session = await start();
        if (user && session.pid > 0 && !session.protection?.failed)
          void installed(user, id, 'first-launch').catch(() => {});
        return session;
      } catch (error) {
        if (user) void installed(user, id, 'launch-error').catch(() => {});
        throw error;
      }
    },
    async repair<T>(id: string, run: () => Promise<T>) {
      const user = viewer();
      try {
        const result = await run();
        if (user) void installed(user, id, 'recovered').catch(() => {});
        return result;
      } catch (error) {
        if (user) void installed(user, id, 'update-error').catch(() => {});
        throw error;
      }
    },
  };
}
