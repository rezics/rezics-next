import { type AnonymousSubjectDecision, type AnonymousSubjectReadObservation } from '../access/anonymous-subject-read.ts';
import type { AccessClient } from '../request/access.ts';
import { type BookSummaryClosingObservation, type BookSummaryPublicationInputs } from './book-summary-publication-inputs.ts';
import type { CopyWorkListPresentationDependencies, CopyWorkListPresentationOptions, CopyWorkSearchEvidencePort } from './copy-work-reader-port.ts';
import { type BookListPublication, type BookListPublicationBasis, type BookListPublicationResult } from './list-presentation.ts';
import { type SubjectSummaryBatchAuthorizer } from './subject-reading-application.ts';
import type { SubjectSummary, SummaryCoverState } from './summaries.ts';
export type BookCardPublication = Readonly<{
    format: 1;
    original: string;
    languages: readonly string[];
    summary: SubjectSummary;
    coverState: SummaryCoverState;
    summaryInputs: BookSummaryPublicationInputs;
    list: string | BookListPublication;
}>;
export type BookCardVariant = Omit<BookCardPublication, 'format' | 'original' | 'list'> & {
    result: BookListPublicationResult;
};
export type BookCardPublicationBundle = Readonly<{
    format: 2;
    /** The store records the profile set attempted by its publisher. */
    profileRevision?: string;
    release: BookSummaryPublicationInputs['basis']['release'];
    list: string;
    variants: Record<string, BookCardVariant>;
}>;
export declare function encodeBookCardPublicationBundle(bundle: BookCardPublicationBundle, basis: BookListPublicationBasis, maxBytes: number): string | undefined;
export declare function bookCardPublicationVariant(original: string, basis: BookListPublicationBasis, variant: BookCardVariant): BookCardPublication;
/** Check ordered Book membership without hydrating its display or related facts. */
export declare function prepareBookCardMembership(deps: CopyWorkListPresentationDependencies, originals: readonly string[]): Promise<((client: AccessClient) => Promise<boolean>) | undefined>;
type BookCardLookahead = Readonly<{
    id: string;
    changed(): never;
}>;
type PublishedBookSummary = Pick<BookCardPublication, 'original' | 'languages' | 'summary' | 'summaryInputs'>;
/** Admit the same published summary on the Detail snapshot using its exact selected edition and cover. */
export declare function preparePublishedBookSummary(deps: CopyWorkListPresentationDependencies, original: string, languages: readonly string[], digest: string, prepareDecisions: () => Promise<SubjectSummaryBatchAuthorizer>): Promise<{
    confirm: (client: AccessClient, card: PublishedBookSummary, observedInputs: BookSummaryClosingObservation, observedDecide?: AnonymousSubjectDecision, detailLabels?: Record<string, string> | null) => Promise<SubjectSummary | undefined>;
    anonymousSubjectRead: Readonly<{
        read<Row, Result>(client: AccessClient, load: (client: AccessClient, databaseDeadline: string) => Promise<{
            row: Row;
            observation?: AnonymousSubjectReadObservation;
        }>, close: (row: Row, decide?: AnonymousSubjectDecision) => Promise<Result>): Promise<Result>;
    }> | undefined;
} | undefined>;
/** Build a private publication for the original Book. A reader still needs to close its native dependencies. */
export declare function prepareBookCardPublication(deps: CopyWorkListPresentationDependencies, original: string, options: CopyWorkListPresentationOptions, evidence: CopyWorkSearchEvidencePort): Promise<(BookCardPublication & {
    list: string;
}) | undefined>;
/** Native input and its closing authority are shared by every locally supported profile. */
export declare function prepareBookCardPublicationBundle(deps: CopyWorkListPresentationDependencies, original: string, profiles: readonly (readonly string[])[], evidence: CopyWorkSearchEvidencePort): Promise<{
    bundle: Readonly<{
        format: 2;
        /** The store records the profile set attempted by its publisher. */
        profileRevision?: string;
        release: BookSummaryPublicationInputs['basis']['release'];
        list: string;
        variants: Record<string, BookCardVariant>;
    }>;
    listBasis: BookListPublicationBasis;
    prepare(): Promise<(client: AccessClient) => Promise<boolean>>;
} | undefined>;
/** Open trusted local publications in rank order. Provisional values belong to the supplied FINAL transaction. */
export declare function openPublishedBookCards(deps: CopyWorkListPresentationDependencies, originals: readonly string[], options: CopyWorkListPresentationOptions, evidence: CopyWorkSearchEvidencePort, publications: ReadonlyMap<string, BookCardPublication>): {
    summaries: Map<string, SubjectSummary>;
    facts: import("./copy-work-reader-port.ts").CopyWorkListPresentationResult;
    prepare(lookahead?: BookCardLookahead, onStaleCover?: (original: string) => void): Promise<(client: AccessClient) => Promise<boolean>>;
} | undefined;
export {};
