import type { Instance } from './index.ts';

// Local labels work offline. They never identify a REZICS account, a holding or a store license.
export const importPlatforms = {
  unknown: 'Unknown',
  steam: 'Steam',
  gog: 'GOG',
  epic: 'Epic Games Store',
  itch: 'itch.io',
  xbox: 'Xbox',
  ea: 'EA app',
  ubisoft: 'Ubisoft Connect',
  standalone: 'Standalone',
  other: 'Other platform',
} as const;

export const installPlatforms = {
  ...importPlatforms,
  rezics: 'REZICS releases',
  minecraft: 'Minecraft Java',
} as const;

export type InstallPlatform = keyof typeof installPlatforms;
export type InstallSource =
  | { platform: 'steam'; steamAppId?: string }
  | { platform: Exclude<keyof typeof importPlatforms, 'steam'> };

export function isInstallPlatform(value: unknown): value is InstallPlatform {
  return typeof value === 'string' && Object.hasOwn(installPlatforms, value);
}

export function parseInstallSource(input: unknown): InstallSource {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    !('platform' in input) ||
    typeof input.platform !== 'string' ||
    !Object.hasOwn(importPlatforms, input.platform) ||
    Object.keys(input).some((key) => key !== 'platform' && key !== 'steamAppId')
  )
    throw new Error('Choose an installation source.');
  if ('steamAppId' in input) {
    if (input.platform !== 'steam' || typeof input.steamAppId !== 'string' || !/^[1-9]\d{0,9}$/u.test(input.steamAppId))
      throw new Error('Invalid Steam AppID.');
    return { platform: 'steam', steamAppId: input.steamAppId };
  }
  if (input.platform === 'steam') return { platform: 'steam' };
  return { platform: input.platform as Exclude<keyof typeof importPlatforms, 'steam'> };
}

export function installedFrom(game: Instance): InstallPlatform | undefined {
  if (game.kind === 'minecraft') return game.minecraft?.prepared ? 'minecraft' : undefined;
  if (game.openSource) return 'rezics';
  return game.installSource?.platform ?? 'unknown';
}
