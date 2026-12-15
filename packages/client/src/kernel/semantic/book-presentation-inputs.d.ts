import type { Item } from './item.ts';
import type { SubjectReadRow } from './subject-reading-application.ts';
export type PublicStamp = {
    epoch: number;
    revision: string;
    links: string;
    lineage: string;
};
export type BookPresentationBasis = {
    original: PublicStamp;
    target?: PublicStamp & {
        id: string;
    };
    revision: number;
    digest: string;
    head: number;
};
type Display = {
    id: string;
    type: string;
    allowed: boolean;
    stamp: PublicStamp | null;
};
/** The title revision covers assertions and adoptions. Detail additionally
 * exposes rejected alternatives, including on an otherwise empty property. */
export declare function noRejectedAlternativeSql(route: string, id: string): string;
/** Capture at the native read that supplied the value. A later standalone
 * probe cannot bind an earlier label, withheld slot or reference. */
export declare function capturePublicStampSql(route: string, id: string): string;
export declare function rememberNativeBook(rows: SubjectReadRow[], stamp: PublicStamp | null, head: number, count: number): void;
/** Only original communal catalogue facts without account, Source, media
 * or personal attribution. Require every compact slot to have survived
 * disclosure, including any single noncreative classification reference. */
export declare function rememberPublicPresentation(subject: Item, rows: SubjectReadRow[], summary?: Display, reference?: Display): void;
export declare function publicPresentationOf(subject: Item): BookPresentationBasis | undefined;
export {};
