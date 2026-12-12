import { bundledTypeDescriptions } from '@rezics/definitions/bundled-display';
import type { DiscoveryKinds } from '../../search/discovery';
import type { HomeKinds } from './home-feed-kinds';

/** Enrich only the admitted metadata window on the server. The locale can change while this window is open. */
export function homeKindDescriptions(kinds: DiscoveryKinds): HomeKinds {
  return {
    ...kinds,
    values: kinds.values.map((kind) => {
      const descriptions = bundledTypeDescriptions(kind.id);
      return descriptions ? { ...kind, descriptions } : kind;
    }),
  };
}
