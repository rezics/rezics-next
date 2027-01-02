export type GameTransferPlan = {
  limitKiB: number;
  playingKiB: number;
  fromHour: number;
  untilHour: number;
  parallel: 1 | 2;
};
export const defaultTransferPlan: GameTransferPlan = {
  limitKiB: 0,
  playingKiB: 0,
  fromHour: 0,
  untilHour: 0,
  parallel: 2,
};
export type GameTransferStatus = {
  plan: GameTransferPlan;
  playing: boolean;
  allowed: boolean;
  limitKiB: number;
};
export const defaultTransfers: GameTransferStatus = {
  plan: defaultTransferPlan,
  playing: false,
  allowed: true,
  limitKiB: 0,
};

export const taskNames = {
  backup: 'Back up saves',
  restore: 'Restore saves',
  upload: 'Upload backup',
  download: 'Download backup',
  sync: 'Sync account data',
  repair: 'Repair files',
  'game-repair': 'Repair installed game',
  'game-install': 'Install open-source game',
  package: 'Install package',
  'mod-install': 'Install Minecraft mod',
  'mod-verify': 'Check Thunderstore files',
  'mod-profile': 'Create BepInEx profile',
  'mod-setup': 'Change BepInEx setup',
  'mod-export': 'Export BepInEx profile',
  'mod-recovery': 'Recover BepInEx files',
} as const;

export type TaskKind = keyof typeof taskNames;
export type TaskState =
  | 'queued'
  | 'running'
  | 'cancelling'
  | 'committing'
  | 'completed'
  | 'cancelled'
  | 'failed'
  | 'interrupted';

export interface LocalTask {
  id: string;
  kind: TaskKind;
  instanceId?: string;
  state: TaskState;
  recoverySnapshotId?: string;
  updatedAt: number;
  /** Active transfers only. Never retained in history. */
  liveTitle?: string;
  release?: import('@rezics/launcher-contract').ReleaseRef;
  livePhase?: 'downloading' | 'verifying' | 'staging';
  networkBytes?: number;
  reusedBytes?: number;
  bytesPerSecond?: number;
  etaSeconds?: number;
  issue?: 'disk' | 'verification' | 'network' | 'review' | 'space';
  progress?: { completed: number; total: number };
}

export function activeTask(task: LocalTask) {
  return ['queued', 'running', 'cancelling', 'committing'].includes(task.state);
}

export function retryableRepair(task: LocalTask, tasks: LocalTask[]) {
  return (
    task.kind === 'game-repair' &&
    !!task.instanceId &&
    !activeTask(task) &&
    task.state !== 'completed' &&
    tasks.find((item) => item.kind === task.kind && item.instanceId === task.instanceId)?.id === task.id
  );
}

export type TaskSnapshot = {
  transfers: GameTransferStatus;
  revision: number;
  /** Recheck saved files on transfer boundaries and remote discard, never on each byte update. */
  gameDownloadsRevision: number;
  persistent: boolean;
  tasks: LocalTask[];
};
export interface TaskHubApi {
  setGameTransferPlan(plan: GameTransferPlan): Promise<void>;
  prioritizeGameDownload(id: string): Promise<void>;
  readTasks(): Promise<TaskSnapshot>;
  cancelTask(id: string): Promise<boolean>;
  retryTask(id: string): Promise<void>;
  dismissTask(id: string): Promise<void>;
  onTasksChanged(listener: (snapshot: TaskSnapshot, finished?: LocalTask) => void): () => void;
}
