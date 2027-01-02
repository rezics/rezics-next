import { defaultTransfers } from '../../shared/task-hub';
import type { OpenSourceDownload, OpenSourceReleaseReview } from '@rezics/launcher-contract';
import type { DesktopApi } from '../../shared/desktop';
import type { TaskSnapshot } from '../../shared/task-hub';

const gigabyte = 1024 ** 3;

export const voyage: OpenSourceDownload = {
  packageId: 'studio.voyage',
  releaseId: 'voyage-may',
  version: '1.4.2',
  title: 'Voyage to the Outer Islands',
  artifact: {
    platform: 'win32',
    arch: 'x64',
    size: 18 * gigabyte,
    sha256: 'abcd'.repeat(16),
    payload: { size: 1732608, sha256: '98ef'.repeat(16) },
  },
  bytes: 7 * gigabyte,
  indexBytes: 1732608,
  key: '1'.repeat(64),
  revision: '2'.repeat(64),
};

export function voyageReview(bytes: number, saved = voyage): OpenSourceReleaseReview {
  const { packageId, releaseId, title, version } = saved;
  const { payload, ...build } = saved.artifact;
  const url = 'https://downloads.example.org/voyage' + (payload ? '.zip' : '.exe');
  const artifact = { ...build, url, ...(payload && { payload: { ...payload, url: url + '.index' } }) };
  return {
    ...(saved.indexBytes && { retainedIndexBytes: saved.indexBytes }),
    package: { id: packageId, title, publisher: 'Tidewater Studio', summary: '', kind: 'native-game' },
    release: {
      packageId,
      id: releaseId,
      version,
      artifacts: [artifact],
      provenance: { repository: 'https://github.com/tidewater/voyage', commit: 'a23c'.repeat(10), license: 'MIT' },
      compatibility: { kind: 'native-game' },
      requires: [],
    },
    artifact,
    revision: (releaseId === voyage.releaseId ? '3' : '7').repeat(64),
    retainedBytes: bytes,
    space: { status: 'ready', requiredBytes: String(2 * artifact.size - bytes), availableBytes: String(78 * gigabyte) },
  };
}

export function interruptedGames(queued = false): Partial<DesktopApi> {
  let downloads: OpenSourceDownload[] = [
    { ...voyage },
    {
      ...voyage,
      releaseId: 'voyage-june',
      key: '6'.repeat(64),
      artifact: { ...voyage.artifact, sha256: 'cdab'.repeat(16) },
      bytes: voyage.artifact.size,
    },
    {
      ...voyage,
      releaseId: 'voyage-april',
      repairInstanceId: 'game-voyage-april',
      key: '8'.repeat(64),
      bytes: 2 * gigabyte,
    },
    {
      ...voyage,
      packageId: 'greenway.rail',
      releaseId: 'rail-spring',
      title: 'Railway Engineer · Mountain Pass',
      version: '0.9.0',
      key: '4'.repeat(64),
      artifact: { ...voyage.artifact, size: 3 * gigabyte, sha256: '5'.repeat(64) },
      bytes: gigabyte / 2,
    },
  ];
  const hub: TaskSnapshot = {
    revision: 0,
    transfers: defaultTransfers,
    gameDownloadsRevision: 0,
    persistent: true,
    tasks: [],
  };
  if (queued) {
    downloads = [];
    hub.transfers = {
      ...defaultTransfers,
      playing: true,
      limitKiB: 1024,
      plan: { parallel: 1, limitKiB: 4000, playingKiB: 1024, fromHour: 0, untilHour: 0 },
    };
    hub.tasks = ['Voyage to the Outer Islands · 1.4.2', 'Harbor Pilot · 2.0', 'Night Train · 83 MiB patch'].map(
      (liveTitle, index) => ({
        id: String(index),
        liveTitle,
        kind: 'game-install',
        state: index ? 'queued' : 'running',
        updatedAt: Date.now(),
        ...(!index && {
          networkBytes: 3 * gigabyte,
          reusedBytes: 4 * gigabyte,
          bytesPerSecond: 1024 ** 2,
          etaSeconds: 11400,
          progress: { completed: 7 * gigabyte, total: 18 * gigabyte },
          livePhase: 'downloading' as const,
        }),
      }),
    );
  }
  let tasks: Parameters<DesktopApi['onTasksChanged']>[0] | undefined;
  let progress: Parameters<DesktopApi['onPackageInstallProgress']>[0] | undefined;
  const active = new Map<string, { key: string; stop: () => void }>();
  function publish() {
    hub.revision++;
    hub.gameDownloadsRevision++;
    tasks?.(structuredClone(hub));
  }
  async function pause(id: string) {
    const attempt = active.get(id);
    if (!attempt) return false;
    attempt.stop();
    active.delete(id);
    hub.tasks = hub.tasks.map((task) =>
      task.id === id ? { id, kind: task.kind, state: 'cancelled', updatedAt: Date.now() } : task,
    );
    publish();
    return true;
  }
  function start(saved: OpenSourceDownload, id: string, stop: () => void, fromTransfer = false) {
    const { artifact, repairInstanceId } = saved;
    const title = saved.title + ' · ' + saved.version + ' · ' + saved.packageId + ' / ' + saved.releaseId;
    const total = artifact.size;
    const bytes = Math.min(saved.bytes + gigabyte, total);
    const additionalBytes = bytes - saved.bytes;
    const phase = bytes === total ? 'verifying' : 'downloading';
    saved.bytes = bytes;
    saved.revision = crypto.randomUUID().replaceAll('-', '').repeat(2);
    active.set(id, { key: saved.key, stop });
    hub.tasks.unshift({
      id,
      liveTitle: title,
      livePhase: phase,
      kind: repairInstanceId ? 'game-repair' : 'game-install',
      ...(repairInstanceId && { instanceId: repairInstanceId }),
      state: 'running',
      updatedAt: Date.now(),
      progress: { completed: bytes, total },
      ...(fromTransfer ? { reusedBytes: additionalBytes } : { networkBytes: additionalBytes }),
    });
    publish();
    if (!repairInstanceId) {
      const position = artifact.payload ? 2 : 1;
      progress?.(id, {
        phase,
        title,
        position,
        total: position,
        bytes,
        totalBytes: total,
        ...(fromTransfer && { reusedBytes: additionalBytes }),
      });
    }
  }

  return {
    async setGameTransferPlan(plan) {
      hub.transfers = { ...hub.transfers, plan, limitKiB: plan.playingKiB || plan.limitKiB };
      const running = hub.tasks.find((item) => item.state === 'running');
      if (running && hub.transfers.limitKiB) {
        running.bytesPerSecond = hub.transfers.limitKiB * 1024;
        running.etaSeconds = Math.ceil((11 * gigabyte) / running.bytesPerSecond);
      }
      publish();
    },
    async prioritizeGameDownload(id) {
      const index = hub.tasks.findIndex((task) => task.id === id);
      hub.tasks.splice(1, 0, ...hub.tasks.splice(index, 1));
      publish();
    },
    readTasks: async () => structuredClone(hub),
    onTasksChanged(listener) {
      tasks = listener;
      return () => {
        tasks = undefined;
      };
    },
    async dismissTask(id) {
      hub.tasks = hub.tasks.filter((task) => task.id !== id);
      publish();
    },
    onPackageInstallProgress(listener) {
      progress = listener;
      return () => {
        progress = undefined;
      };
    },
    cancelPackageInstall: pause,
    cancelTask: pause,
    async listOpenSourceDownloads() {
      const items = downloads.filter((item) => ![...active.values()].some(({ key }) => item.key === key));
      return { items: structuredClone(items), nextCursor: null };
    },
    async discardOpenSourceDownload(key, revision) {
      const saved = downloads.find((item) => item.key === key);
      if (!saved || saved.revision !== revision || [...active.values()].some((task) => task.key === key))
        throw new Error('The saved game download changed. Review it again before discarding.');
      downloads = downloads.filter((item) => item.key !== key);
      publish();
    },
    async reviewOpenSourceRelease(ref) {
      const saved = downloads.find((item) => item.releaseId === ref.releaseId);
      if (!saved || saved.packageId !== voyage.packageId) throw new Error('This release is no longer available.');
      return voyageReview(saved.bytes, saved);
    },
    async installOpenSourceRelease(ref, id, fromTransfer) {
      const saved = downloads.find((item) => item.releaseId === ref.releaseId);
      if (!saved || ref.revision !== voyageReview(saved.bytes, saved).revision)
        throw new Error('Review the release again.');
      return new Promise<false>((settle) => start(saved, id, () => settle(false), fromTransfer));
    },
    async repairOpenSourceGame(instanceId) {
      const saved = downloads.find((item) => item.repairInstanceId === instanceId);
      if (!saved) throw new Error('Select the installed copy.');
      return new Promise<never>((_, reject) =>
        start(saved, crypto.randomUUID(), () => reject(new Error('Task cancelled.'))),
      );
    },
  };
}
