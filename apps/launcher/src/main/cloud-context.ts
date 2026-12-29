import type { DeviceAccess } from '@rezics/launcher-core';
import type { LauncherHost } from './host';
import type { localGameDesktop } from './plugins/local-game';
import type { CloudSync } from './sync-queue';

export type CloudAccount = { accountId: string; signal: AbortSignal };

export type CloudContext = Pick<LauncherHost, 'core' | 'overlay' | 'tasks'> & {
  prepareAgentRepair?: ReturnType<typeof localGameDesktop>['prepareAgentRepair'];
  pickAssetPath(kind: 'file' | 'project'): Promise<string | null>;
  dataDir: string;
  catalogUrl: string;
  locale: string;
  currentAccount(): CloudAccount | undefined;
  authorize(scopes: readonly string[]): Promise<CloudAccount & DeviceAccess>;
  changed(): void;
  sync: CloudSync;
};
