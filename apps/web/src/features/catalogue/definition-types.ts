import { pickText } from '@rezics/composition';
import type { CreateType } from './create-subject';

/** Labels/help come from emitted metadata. Data-language choices never relabel the definitions. */
export function createTypes(
  release: {
    types: Record<
      string,
      { labels?: Record<string, string>; descriptions?: Record<string, string>; bases?: readonly string[] }
    >;
  },
  locale: string,
): CreateType[] {
  return Object.entries(release.types)
    .flatMap(([id, definition]) => {
      const label = pickText(definition.labels ?? {}, locale).text;
      if (!label) return [];
      const bases = (definition.bases ?? []).filter((base) => typeof base === 'string' && base.length > 0);
      return [
        {
          id,
          label,
          description: pickText(definition.descriptions ?? {}, locale).text,
          ...(bases.length ? { bases } : {}),
        },
      ];
    })
    .sort((a, b) => a.label.localeCompare(b.label, locale));
}
