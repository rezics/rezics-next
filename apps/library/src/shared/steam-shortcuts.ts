import type { SteamShortcutPreview } from '@rezics/launcher-core';

export type SteamAccount = { id: string; name?: string };
export type SteamReview = Omit<SteamShortcutPreview, 'revision' | 'appId' | 'gameId'> & { ticket: string };

export interface SteamShortcutDesktopApi {
  readSteamAccounts(requestId: string, browse: boolean): Promise<SteamAccount[] | null>;
  previewSteamShortcut(requestId: string, instanceId: string, accountId: string, title: string): Promise<SteamReview>;
  applySteamShortcut(requestId: string, ticket: string, steamStopped: boolean, confirmWrite: boolean): Promise<void>;
  discardSteamShortcut(requestId: string, ticket?: string): Promise<void>;
}
