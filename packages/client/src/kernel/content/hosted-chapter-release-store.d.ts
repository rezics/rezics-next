import type { AccessClient } from '../request/access.ts';
export type ReleaseKey = Readonly<{
    occurrenceId: string;
    language: string;
    chapterRole?: import('./hosted-chapters-model.ts').HostedChapterRole;
}>;
type Selection = Readonly<{
    publicationId: string;
}> | Readonly<{
    stageId: string;
    candidate?: {
        generationId: string;
        sequence: bigint;
    };
}>;
/** The empty language key denotes the canonical selection, never a guessed language.
 * Prepared sets use their stage ID. Point releases keep the activated set's identity. */
export declare function recordHostedChapterReleases(client: AccessClient, catalogueId: string, selection: Selection, keys: readonly ReleaseKey[]): Promise<void>;
export declare function hostedSerialStart(client: AccessClient, catalogueId: string, language: string | null): Promise<{
    occurrenceId: string;
    revisionId: string;
    startedAt: string;
} | null>;
export type ChapterReleasePosition = Readonly<{
    releasedAt: string;
    occurrenceId: string;
    workId: string;
}>;
/** Seek both indexes independently. New prepared occurrences all share the
 * activation timestamp. Neither branch walks a withdrawn generation. */
export declare function hostedChapterReleasePage(client: AccessClient, stream: Readonly<{
    catalogueId: string;
    revisionId: string;
    language: string | null;
    workId: string;
}>, before: ChapterReleasePosition | null, limit: number): Promise<{
    occurrenceId: string;
    releasedAt: string;
}[]>;
export {};
