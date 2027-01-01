import type { LIBRARY_DEVICE_SCOPES } from '@rezics/auth-contract';

type DevicePermission = {
  label: string;
  chinese?: readonly [simplified: string, traditional: string];
  scopes: readonly (typeof LIBRARY_DEVICE_SCOPES)[number][];
};

export const gameObservationScope = 'launcher:observe';

export const libraryPermissions = [
  { label: 'Read Library shelves and progress', scopes: ['library_entry:list', 'progress_session:list'] },
  { label: 'Read personal and team resources', scopes: ['library_resource:read'] },
  { label: 'Create, edit or delete personal and team resources', scopes: ['library_resource:write'] },
  { label: 'Read account information to list my teams', scopes: ['account:read'] },
] as const satisfies readonly DevicePermission[];

export const additionalPermissions = [
  { label: 'Read Subjects for collections and activity', scopes: ['subject:read'] },
  { label: 'List private Library copies and their details', scopes: ['copy:list'] },
  { label: 'Read online collections', scopes: ['collection:read'] },
  { label: 'Read Launcher settings, profiles and journals', scopes: ['app_data:read'] },
  { label: 'Save or remove Launcher data', scopes: ['app_data:write'] },
  { label: 'Read private saves and worlds', scopes: ['private_file:read'] },
  { label: 'Upload or remove private saves and worlds', scopes: ['private_file:write'] },
  { label: 'Read Footprints', scopes: ['footprint:read'] },
  { label: 'Write Footprints', scopes: ['footprint:write'] },
  { label: 'Read Library entries and sessions', scopes: ['library_entry:read', 'progress_session:read'] },
  {
    label: 'Update Library entries',
    scopes: ['library_entry:update'],
  },
  { label: 'Record and update progress', scopes: ['progress_session:create', 'progress_session:update'] },
  { label: 'Rate games', scopes: ['rating:vote'] },
  {
    label: 'Report extension releases',
    chinese: ['举报扩展版本', '檢舉擴充功能版本'],
    scopes: ['launcher:report'],
  },
  {
    label: 'Allow game diagnostics when enabled in Settings',
    chinese: ['允许发送游戏诊断数据（需在设置中另行开启）', '允許傳送遊戲診斷資料（需另於設定中開啟）'],
    scopes: [gameObservationScope],
  },
] as const satisfies readonly DevicePermission[];

export const devicePermissions = [...libraryPermissions, ...additionalPermissions] as const;

export type DeviceRequest = { name: string; remember: boolean; scopes: string[] };

export type DeviceState = {
  account?: { id: string; name: string; scopes: string[]; remembered: boolean };
  offer?: { userCode: string; verificationUri: string };
  connected: boolean;
  localOnly?: true;
  warning?: string;
  blocked?: true;
};

export interface RezicsDeviceApi {
  readRezicsDevice(): Promise<DeviceState>;
  setRezicsConnected(connected: boolean, keepLocal?: boolean): Promise<void>;
  signInRezicsDevice(id: string, request: DeviceRequest): Promise<void>;
  openRezicsVerification(id: string): Promise<void>;
  cancelRezicsSignIn(id: string): Promise<void>;
  signOutRezicsDevice(revoke: boolean): Promise<void>;
  onRezicsDeviceChanged(listener: () => void): () => void;
}

export const deviceCommands = [
  'readRezicsDevice',
  'setRezicsConnected',
  'signInRezicsDevice',
  'openRezicsVerification',
  'cancelRezicsSignIn',
  'signOutRezicsDevice',
] as const satisfies readonly (keyof RezicsDeviceApi)[];
