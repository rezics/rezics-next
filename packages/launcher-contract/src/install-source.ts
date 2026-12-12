import type { Instance } from './index.ts';
import { rezicsSubjectIdPattern } from './subject-id.ts';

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

export type InstallPlatform = keyof typeof installPlatforms | `platform:${string}`;
export type InstallSource =
  | { platform: 'custom'; platformId: string; title: string }
  | { platform: 'steam'; steamAppId?: string }
  | { platform: Exclude<keyof typeof importPlatforms, 'steam'> };

export function isInstallPlatform(value: unknown): value is InstallPlatform {
  if (typeof value !== 'string') return false;
  if (Object.hasOwn(installPlatforms, value)) return true;
  return value.startsWith('platform:') && rezicsSubjectIdPattern.test(value.slice(9)) && value === value.toLowerCase();
}

export function validPlatformTitle(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 160 &&
    !!value.trim() &&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)
  );
}

export function parseInstallSource(input: unknown): InstallSource {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !('platform' in input))
    throw new Error('Choose an installation source.');
  if (input.platform === 'custom') {
    if (
      !('platformId' in input) ||
      typeof input.platformId !== 'string' ||
      !rezicsSubjectIdPattern.test(input.platformId) ||
      !('title' in input) ||
      !validPlatformTitle(input.title) ||
      Object.keys(input).some((key) => !['platform', 'platformId', 'title'].includes(key))
    )
      throw new Error('Choose a valid platform.');
    return { platform: 'custom', platformId: input.platformId.toLowerCase(), title: input.title.trim() };
  }
  if (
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
  const source = game.installSource;
  return source?.platform === 'custom' ? `platform:${source.platformId}` : source?.platform ?? 'unknown';
}

export function installSourceLabel(source: InstallSource | undefined): string {
  return source?.platform === 'custom' ? source.title : installPlatforms[source?.platform ?? 'unknown'];
}
