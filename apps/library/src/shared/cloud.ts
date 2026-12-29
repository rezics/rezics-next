import type { AccountStorage } from './save-inventory';
import { cloudCommands as agent, type CloudApi as Agent } from './agent-cloud';
import { cloudCommands as activity, type CloudApi as Activity } from './activity-cloud';
import { cloudCommands as library, type CloudApi as Library } from './library-cloud';
import { cloudCommands as profiles, type CloudApi as Profiles } from './profiles-cloud';
import { cloudCommands as saves, type CloudApi as Saves } from './saves-cloud';
import { cloudCommands as sync, type CloudApi as Sync } from './sync-cloud';

export type CloudCommands = AccountStorage & Agent & Activity & Library & Profiles & Saves & Sync;
export const cloudCommands = [
  'inspectAccountStorage',
  'removeAccountSave',
  ...agent,
  ...activity,
  ...library,
  ...profiles,
  ...saves,
  ...sync,
] as const satisfies readonly (keyof CloudCommands)[];
export type CloudCommand = (typeof cloudCommands)[number];

export interface CloudBridge {
  runCloudCommand(accountId: string, command: CloudCommand, args: unknown[]): Promise<unknown>;
}

/** Bind the account shown at review time, including calls from a delayed event handler. */
export function forCloudAccount<T extends CloudBridge>(api: T, accountId: string): T & CloudCommands {
  const commands = Object.fromEntries(
    cloudCommands.map((command) => [command, (...args: unknown[]) => api.runCloudCommand(accountId, command, args)]),
  );
  return { ...api, ...commands } as T & CloudCommands;
}
