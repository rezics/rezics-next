import { type HostedSubjectCatalogueRow } from './hosted-catalogue-subject.ts';
import { type HostedDependencies, type HostedChapterRole } from './hosted-chapters-model.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
/** Server-owned, already admitted Work and optional exact Edition.
 * null language selects the canonical body and never implies a locale. */
export type HostedChapterStream = Readonly<{
    workId: string;
    editionId: string | null;
    language: string | null;
    catalogueId?: string;
}>;
export type HostedChapterReleaseQuery = Readonly<{
    source: string;
    works: readonly HostedChapterStream[];
    order: 'latestChapters' | 'updated';
    limit?: number;
    cursor?: string;
}>;
export type HostedChapterRelease = Readonly<{
    workId: string;
    editionId: string | null;
    catalogueId: string;
    releaseRevisionId: string;
    occurrenceId: string;
    title: string;
    chapterRole?: HostedChapterRole;
    language: string | null;
    targetRevisionId: string;
    targetSha256: string;
    releasedAt: string;
}> & (Readonly<{
    targetPostId: string;
}> | Readonly<{
    targetDocumentId: string;
}>);
export type HostedChapterReleasePage = Readonly<{
    items: readonly HostedChapterRelease[];
    nextCursor: string | null;
}>;
export type HostedBookSerialStart = Readonly<{
    startedAt: string;
    startChapter: HostedChapterRelease;
}>;
/** The first explicitly published main chapter is a witness, not a fallback order.
 * Both its original publication and the current occurrence must still be disclosed. */
export declare function readHostedBookSerialStarts(deps: HostedDependencies, works: readonly HostedChapterStream[], context: ReadContext): Promise<ReadonlyMap<string, HostedBookSerialStart | null>>;
/** A bounded merge over a complete admitted batch. A concealed key consumes raw
 * budget, but never reserves a Work in Updated. Resume even after an empty page. */
export declare function listHostedChapterReleases(deps: HostedDependencies, query: HostedChapterReleaseQuery, context: ReadContext): Promise<{
    value: HostedChapterReleasePage;
    anchors: AnchoredPosition[];
}>;
/** Use the discovered association as the stream key, including for an exact Edition.
 * A different current release cannot supply a chapter for this discovery row. */
export declare function latestHostedChapter(deps: HostedDependencies, subjectId: string, publication: HostedSubjectCatalogueRow, context: ReadContext): Promise<{
    value: {
        title: string;
        releasedAt: string;
        occurrenceId: string;
        language: string | null;
        body: {
            revisionId: string;
            sha256: string;
            postId: string;
        } | {
            revisionId: string;
            sha256: string;
            documentId: string;
        };
    };
    anchors: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>[];
} | null>;
