import { DEVICE_AUTHORIZATION_CLIENT_ID, WEBSITE_CLIENT_ID } from '@rezics/auth-contract';
import type { AccountActor } from '../request/access.ts';

export const launcherAccess = {
  get clientId(): typeof DEVICE_AUTHORIZATION_CLIENT_ID {
    return DEVICE_AUTHORIZATION_CLIENT_ID;
  },
  operation: 'application_data',
  read: 'app_data:read',
  write: 'app_data:write',
} as const;

export const gameSaveAccess = {
  get clientId(): typeof WEBSITE_CLIENT_ID {
    return WEBSITE_CLIENT_ID;
  },
  operation: 'game_save',
  read: 'game_save:read',
  write: 'game_save:write',
} as const;

export const atlasAccess = {
  get clientId(): typeof WEBSITE_CLIENT_ID {
    return WEBSITE_CLIENT_ID;
  },
  operation: 'application_data.atlas',
  read: 'app_data:read',
  write: 'app_data:write',
} as const;

export const syncAccess = {
  get clientId(): typeof WEBSITE_CLIENT_ID {
    return WEBSITE_CLIENT_ID;
  },
  operation: 'application_data.sync',
  read: 'app_data:read',
  write: 'app_data:write',
} as const;

// Native Book progress has its own exposure and does not enroll the client for Application Data.
export const gamebookAccess = {
  get clientId(): typeof WEBSITE_CLIENT_ID {
    return WEBSITE_CLIENT_ID;
  },
  operation: 'gamebook_progress',
  read: 'progress_session:read',
  write: 'progress_session:update',
} as const;

const products = [launcherAccess, atlasAccess, syncAccess, gameSaveAccess] as const;
export type ApplicationAccess = (typeof products)[number];

// The Website and Launcher share scopes. Discovery must also match the mounted operation when it is known.
function ownsOperation(product: ApplicationAccess, operationId: string) {
  if (product === syncAccess)
    return (
      operationId === 'application_data.sync_heads' ||
      operationId === 'application_data.sync_read' ||
      operationId === 'application_data.sync_write'
    );
  if (product === atlasAccess)
    return operationId === 'application_data.atlas_read' || operationId === 'application_data.atlas_write';
  if (operationId === product.operation + '.read' || operationId === product.operation + '.write') return true;
  return (
    product === launcherAccess &&
    ['application_data.list', 'application_data.export', 'application_data.clear'].includes(operationId)
  );
}

export function applicationDataClient(
  actor: Pick<AccountActor, 'requestedBy' | 'clientId'>,
  action: string,
  operationId?: string,
) {
  return (
    actor.requestedBy === null &&
    products.some(
      (product) =>
        actor.clientId === product.clientId &&
        (action === product.read || action === product.write) &&
        (operationId === undefined || ownsOperation(product, operationId)),
    )
  );
}
