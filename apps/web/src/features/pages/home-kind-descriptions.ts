import { bundledTypeDescriptions } from '@rezics/definitions/bundled-display';
import type { DiscoveryKinds } from '../../search/discovery';
import type { HomeKindPage } from './home-feed-kinds';

/** Only the requested page of filter metadata needs its published descriptions. */
export function homeKindDescriptions(kinds: DiscoveryKinds): HomeKindPage {
  return {
    ...kinds,
    values: kinds.values.map((kind) => {
      const descriptions = bundledTypeDescriptions(kind.id);
      return descriptions ? { ...kind, descriptions } : kind;
    }),
  };
}
