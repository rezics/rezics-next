export declare const REALM_CHARACTERS_CATEGORY = "characters";
export declare const REALM_CATEGORY_KEYS: readonly ["characters", 'works', 'concepts'];
export type RealmCategory = (typeof REALM_CATEGORY_KEYS)[number];
export declare const REALM_CATEGORY_SUBJECT_TYPES: {
    readonly characters: 'wd:Q95074';
    readonly works: 'schema:CreativeWork';
    readonly concepts: 'skos:Concept';
};
/** Only Works includes subtypes from the released Subject type closure. */
export declare function realmCategoryMatches(key: RealmCategory, summary: {
    type: string;
    types: readonly string[];
}): boolean;
