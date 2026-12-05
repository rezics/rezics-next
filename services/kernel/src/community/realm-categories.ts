export const REALM_CHARACTERS_CATEGORY = 'characters';
export const REALM_CATEGORY_SUBJECT_TYPES = { [REALM_CHARACTERS_CATEGORY]: 'wd:Q95074' } as const;
export type RealmCategory = keyof typeof REALM_CATEGORY_SUBJECT_TYPES;
