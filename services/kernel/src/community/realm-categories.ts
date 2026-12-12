export const REALM_CHARACTERS_CATEGORY = 'characters';
export const REALM_CATEGORY_KEYS = [REALM_CHARACTERS_CATEGORY, 'works', 'concepts'] as const;
export type RealmCategory = (typeof REALM_CATEGORY_KEYS)[number];

export const REALM_CATEGORY_SUBJECT_TYPES = {
  characters: 'wd:Q95074',
  works: 'schema:CreativeWork',
  concepts: 'skos:Concept',
} as const satisfies Record<RealmCategory, string>;

/** Only Works includes subtypes from the released Subject type closure. */
export function realmCategoryMatches(key: RealmCategory, summary: { type: string; types: readonly string[] }): boolean {
  const type = REALM_CATEGORY_SUBJECT_TYPES[key];
  return summary.type === type || (key === 'works' && summary.types.includes(type));
}
