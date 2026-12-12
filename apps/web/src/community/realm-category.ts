import type { RealmPublicationCategory } from './contract/visit';

/** Only the native type closure can put a subtype on the Works shelf. */
export function matchesCategory(
  summary: { type: string; types: readonly string[] },
  category: RealmPublicationCategory,
): boolean {
  switch (category) {
    case 'characters':
      return summary.type === 'wd:Q95074';
    case 'concepts':
      return summary.type === 'skos:Concept';
    case 'works':
      return summary.type === 'schema:CreativeWork' || summary.types.includes('schema:CreativeWork');
  }
}
