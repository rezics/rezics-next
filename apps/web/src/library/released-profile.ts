import type { LibraryProfile } from '@rezics/definitions';
import type { Release } from '../subject/definitions.ts';

/** Return the exact profile named by the accepting type in this release. */
export function libraryProfile(release: Release, type: string): LibraryProfile | undefined {
  const definition = Object.hasOwn(release.types, type) ? release.types[type] : undefined;
  const profileId = definition?.library?.profileId;
  const registry = release.libraryProfiles;
  if (typeof profileId !== 'string' || !registry || !Object.hasOwn(registry, profileId)) return undefined;
  return registry[profileId];
}
