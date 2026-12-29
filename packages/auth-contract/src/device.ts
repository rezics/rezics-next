/** The headless command is always a single short read, without a refresh token. */
export const DEVICE_AUTHORIZATION_CLIENT_ID = 'rezics-library';
export const DEVICE_AUTHORIZATION_SCOPES = Object.freeze(['library_entry:list', 'progress_session:list'] as const);

/** Registration is the ceiling. Each named Library device receives only its explicitly reviewed subset. */
export const LIBRARY_DEVICE_SCOPES = Object.freeze([
  ...DEVICE_AUTHORIZATION_SCOPES,
  'library_resource:read',
  'library_resource:write',
  'account:read',
  'app_data:read',
  'app_data:write',
  'private_file:read',
  'private_file:write',
  'collection:read',
  'copy:list',
  'subject:read',
  'footprint:read',
  'footprint:write',
  'library_entry:read',
  'library_entry:update',
  'progress_session:read',
  'progress_session:create',
  'progress_session:update',
  'rating:vote',
  'launcher:report',
] as const);
export const DEVICE_NAME_LIMIT = 64;
export const DEVICE_STATUS_PATH = '/device/status';

export function isDeviceName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= DEVICE_NAME_LIMIT &&
    value.trim() === value &&
    !/[\p{C}\p{Zl}\p{Zp}\\/:@]/u.test(value)
  );
}

export function isLibraryDeviceScopeSet(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= LIBRARY_DEVICE_SCOPES.length &&
    new Set(value).size === value.length &&
    value.every((scope) => LIBRARY_DEVICE_SCOPES.includes(scope))
  );
}

/** Both sides hash this exact tuple before a live check. No JWT or account data crosses the status port. */
export function deviceStatusBinding(
  session: string,
  subject: string,
  epoch: number,
  authTime: number,
  methods: readonly string[],
  scope: string,
  jkt: string,
): string {
  return JSON.stringify([session, subject, epoch, authTime, methods, scope, jkt]);
}

export type NamedDevice = { name: string; scopes: string[] };

export function isNamedDevice(value: unknown): value is NamedDevice {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return Object.keys(row).length === 2 && isDeviceName(row.name) && isLibraryDeviceScopeSet(row.scopes);
}
