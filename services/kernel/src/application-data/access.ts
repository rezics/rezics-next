import { DEVICE_AUTHORIZATION_CLIENT_ID, WEBSITE_CLIENT_ID } from '@rezics/auth-contract';
import type { AccountActor } from '../request/access.ts';

export const launcherAccess = {
  clientId: DEVICE_AUTHORIZATION_CLIENT_ID,
  operation: 'application_data',
  read: 'app_data:read',
  write: 'app_data:write',
} as const;

export const gameSaveAccess = {
  clientId: WEBSITE_CLIENT_ID,
  operation: 'game_save',
  read: 'game_save:read',
  write: 'game_save:write',
} as const;

export const atlasAccess = {
  clientId: WEBSITE_CLIENT_ID,
  operation: 'application_data.atlas',
  read: 'app_data:read',
  write: 'app_data:write',
} as const;

const products = [launcherAccess, atlasAccess, gameSaveAccess] as const;
export type ApplicationAccess = (typeof products)[number];

/** Restrict discovery to the same product credential as the mounted operation. */
export function applicationDataClient(actor: AccountActor, action: string) {
  return (
    actor.requestedBy === null &&
    products.some(
      (product) => actor.clientId === product.clientId && (action === product.read || action === product.write),
    )
  );
}
