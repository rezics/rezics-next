import type { LIBRARY_DEVICE_SCOPES } from '@rezics/auth-contract';

type Scope = (typeof LIBRARY_DEVICE_SCOPES)[number];
type Label = readonly [english: string, simplified: string, traditional: string];
export type DevicePermission = { label: Label; scopes: readonly Scope[] };

export const gameObservationScope = 'launcher:observe';

export const libraryPermissions = [
  {
    label: ['Read Library shelves and progress', '读取游戏库列表和进度', '讀取遊戲庫清單和進度'],
    scopes: ['library_entry:list', 'progress_session:list'],
  },
  {
    label: ['Read personal and team resources', '读取个人和团队资源', '讀取個人與團隊資源'],
    scopes: ['library_resource:read'],
  },
  {
    label: ['Create, edit or delete personal and team resources', '创建、编辑或删除个人和团队资源', '建立、編輯或刪除個人與團隊資源'],
    scopes: ['library_resource:write'],
  },
  {
    label: ['Read account information to list my teams', '读取账号信息以列出我的团队', '讀取帳號資訊以列出我的團隊'],
    scopes: ['account:read'],
  },
] as const satisfies readonly DevicePermission[];

export const additionalPermissions = [
  {
    label: ['Read Subjects for collections and activity', '读取收藏和动态中的条目', '讀取收藏與動態中的條目'],
    scopes: ['subject:read'],
  },
  {
    label: ['List private Library copies and their details', '列出游戏库中的私人副本及其详情', '列出遊戲庫中的私人副本及詳細資訊'],
    scopes: ['copy:list'],
  },
  { label: ['Read online collections', '读取在线收藏', '讀取線上收藏'], scopes: ['collection:read'] },
  {
    label: ['Read Launcher settings, profiles and journals', '读取启动器设置、配置和日志', '讀取啟動器設定、設定檔與日誌'],
    scopes: ['app_data:read'],
  },
  {
    label: ['Save or remove Launcher data', '保存或移除启动器数据', '儲存或移除啟動器資料'],
    scopes: ['app_data:write'],
  },
  {
    label: ['Read private saves and worlds', '读取私人存档和世界', '讀取私人存檔與世界'],
    scopes: ['private_file:read'],
  },
  {
    label: ['Upload or remove private saves and worlds', '上传或移除私人存档和世界', '上傳或移除私人存檔與世界'],
    scopes: ['private_file:write'],
  },
  { label: ['Read Footprints', '读取足迹', '讀取足跡'], scopes: ['footprint:read'] },
  { label: ['Write Footprints', '写入足迹', '寫入足跡'], scopes: ['footprint:write'] },
  {
    label: ['Read Library entries and sessions', '读取游戏库条目和游玩记录', '讀取遊戲庫條目與遊玩記錄'],
    scopes: ['library_entry:read', 'progress_session:read'],
  },
  {
    label: ['Update Library entries', '更新游戏库条目', '更新遊戲庫條目'],
    scopes: ['library_entry:update'],
  },
  {
    label: ['Record and update progress', '记录和更新进度', '記錄與更新進度'],
    scopes: ['progress_session:create', 'progress_session:update'],
  },
  { label: ['Rate games', '为游戏评分', '為遊戲評分'], scopes: ['rating:vote'] },
  {
    label: ['Report extension releases', '举报扩展版本', '檢舉擴充功能版本'],
    scopes: ['launcher:report'],
  },
  {
    label: [
      'Allow game diagnostics when enabled in Settings',
      '允许发送游戏诊断数据（需在设置中另行开启）',
      '允許傳送遊戲診斷資料（需另於設定中開啟）',
    ],
    scopes: [gameObservationScope],
  },
] as const satisfies readonly DevicePermission[];

export const devicePermissions = [...libraryPermissions, ...additionalPermissions] as const;

// A renewed grant can retain just one operation from a grouped checkbox.
export const partialPermissions: Partial<Record<Scope, Label>> = {
  'library_entry:list': ['List Library entries', '列出游戏库条目', '列出遊戲庫條目'],
  'progress_session:list': ['List progress sessions', '列出进度记录', '列出進度記錄'],
  'library_entry:read': ['Read Library entries', '读取游戏库条目', '讀取遊戲庫條目'],
  'progress_session:read': ['Read progress sessions', '读取进度记录', '讀取進度記錄'],
  'progress_session:create': ['Record progress', '记录进度', '記錄進度'],
  'progress_session:update': ['Update progress', '更新进度', '更新進度'],
};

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
