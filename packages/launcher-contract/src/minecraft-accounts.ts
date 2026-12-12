import type { MinecraftAccount } from './index.ts';

export type MinecraftPlayingAccount = MinecraftAccount & { kind: 'offline' | 'microsoft' };

export type MinecraftMicrosoftAccount = MinecraftAccount & {
  kind: 'microsoft';
  state: 'ready' | 'renew-online' | 'needs-sign-in';
  validUntil?: number;
};

export type MinecraftOfflineProfile = MinecraftAccount & {
  kind: 'offline';
  ownerId?: string;
  state: 'ready' | 'link-required' | 'needs-sign-in' | 'name-conflict';
  validUntil?: number;
};

export type MinecraftSavedAccount = MinecraftMicrosoftAccount | MinecraftOfflineProfile;
export type MinecraftOfflineInput = { name: string; ownerId?: string | null };
export type MinecraftOfflinePatch = Partial<MinecraftOfflineInput>;

export interface MinecraftOfflineApi {
  createMinecraftOfflineProfile(input: MinecraftOfflineInput): Promise<MinecraftOfflineProfile>;
  editMinecraftOfflineProfile(id: string, input: MinecraftOfflinePatch): Promise<MinecraftOfflineProfile>;
}

export const minecraftOfflineName = /^[A-Za-z0-9_]{3,16}$/u;
export const minecraftOfflineId = /^offline:[a-f0-9]{12}4[a-f0-9]{3}[89ab][a-f0-9]{15}$/u;
export const minecraftOfflineNameHint = 'Use 3 to 16 letters A–Z, numbers or underscores.';

export function minecraftOfflineInput(value: unknown, create: true): MinecraftOfflineInput;
export function minecraftOfflineInput(value: unknown, create: false): MinecraftOfflinePatch;
export function minecraftOfflineInput(value: unknown, create: boolean): MinecraftOfflinePatch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Enter an offline profile.');
  const keys = Object.keys(value);
  if (!keys.length || keys.some((key) => key !== 'name' && key !== 'ownerId')) {
    throw new Error('Only an offline name and a Microsoft owner can be set.');
  }
  const result: MinecraftOfflinePatch = {};
  if (create || keys.includes('name')) {
    if (!('name' in value) || typeof value.name !== 'string' || !minecraftOfflineName.test(value.name)) {
      throw new Error(minecraftOfflineNameHint);
    }
    result.name = value.name;
  }
  if (keys.includes('ownerId')) {
    if (
      !('ownerId' in value) ||
      (value.ownerId !== null && (typeof value.ownerId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/u.test(value.ownerId)))
    ) {
      throw new Error('Select a saved Microsoft owner or leave the profile unlinked.');
    }
    result.ownerId = value.ownerId;
  }
  return result;
}
