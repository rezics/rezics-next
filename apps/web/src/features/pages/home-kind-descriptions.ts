import { bundledRelease } from '@rezics/definitions/bundled';
import type { DiscoveryKinds } from '../../search/discovery';
import type { HomeKinds } from './home-feed-kinds';

/** Enrich only the admitted metadata window on the server. The locale can change while this window is open. */
export function homeKindDescriptions(kinds: DiscoveryKinds): HomeKinds {
  return {
    ...kinds,
    values: kinds.values.map((kind) => {
      const descriptions = Object.hasOwn(bundledRelease.types, kind.id)
        ? bundledRelease.types[kind.id]?.descriptions
        : undefined;
      return descriptions ? { ...kind, descriptions } : kind;
    }),
  };
}
