import { type OpenSearch } from './opensearch.ts';
import type { IndexedSubject } from './source.ts';
export declare const MATCH_ATOM_LIMITS: Readonly<{
    count: 128;
    scanBytes: number;
    valueBytes: 1024;
}>;
export type MatchAtom = {
    field: 'title' | 'alias' | 'description';
    language: string;
    value: string;
};
export declare function publicMatchAtoms(subject: IndexedSubject): Generator<MatchAtom>;
/** Preserve projected name order and keep native identities where a flat field combines distinct atoms. */
export declare function subjectMatchText(subject: IndexedSubject): {
    names: string[];
    descriptions: string[];
    match_atoms?: MatchAtom[];
};
export declare function matchAtom(value: unknown): value is MatchAtom;
/** The optional nested analyzer must obey the same token and offset recipe as the original flat field. */
export declare function matchAtomIndexFormat(mappings: unknown): 'legacy' | 'attributed' | 'invalid';
export declare function readPhysicalMatchAtomFormat(search: OpenSearch, index: string): Promise<'legacy' | 'attributed'>;
