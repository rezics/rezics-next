import { type CompositionDocument } from '@rezics/composition';
import type { ZonePublic } from './contract.ts';
import type { ZoneHead } from './resource-head.ts';
/** Separate lifecycle evidence survives all ordinary resource state changes. */
export declare function zoneWithheld(row: ZoneHead, pointer: string): boolean;
export declare function zoneReadable(row: ZoneHead): boolean;
export declare function zonePageVisible(row: ZoneHead, index: number): boolean;
export type ZonePageTarget = {
    path: string;
} | {
    id: string;
};
export declare function publicZonePage(row: ZoneHead, target: ZonePageTarget): {
    id: string;
    route: string;
    document: CompositionDocument;
};
/** Only the explicitly closed shell crosses the metadata boundary. */
export declare function zonePublic(row: ZoneHead): ZonePublic;
/** Copy the admitted document, never the retained original. Appearance tokens are omitted;
 * covered text is empty safe text. Unexpected covered subtrees conceal the page. */
export declare function publicDocument(row: ZoneHead, index: number): CompositionDocument;
