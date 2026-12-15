import type { AccessClient } from '../request/access.ts';
import type { BookCardPublication } from '../semantic/book-card-publication.ts';
import type { CopyWorkListPresentationDependencies, CopyWorkListPresentationVisit } from '../semantic/copy-work-reader-port.ts';
import type { BookPageSummaries } from '../semantic/summaries.ts';
import type { DiscoveryPage } from './discovery.ts';
import { type BookPageDisclosureCheck, type BookPagePresentationClose } from './public-filter-coverage-page.ts';
import type { SubjectSnapshot } from './source.ts';
export type BookCardPublicationReader = ((client: AccessClient, originals: readonly string[], languages: readonly string[]) => Promise<ReadonlyMap<string, BookCardPublication>>) & {
    discard?(client: AccessClient, publications: ReadonlyMap<string, BookCardPublication>): Promise<void>;
    supportsLanguages?(languages: readonly string[]): boolean;
};
export type PreparedBookCardOpening = Readonly<{
    kind: 'prepared';
    ids: readonly string[];
    selection: BookPageSummaries & {
        retainCandidateClose(check: BookPageDisclosureCheck): void;
    };
    stage(page: DiscoveryPage): {
        close: BookPagePresentationClose;
        afterFinish(page: DiscoveryPage): DiscoveryPage;
    };
}>;
/** The ranked window chooses originals. Stored packets supply presentation only. */
export declare function openPreparedBookCardPage(input: {
    deps: CopyWorkListPresentationDependencies;
    originals: readonly string[];
    limit: number;
    languages: readonly string[];
    openingTerms?: ReadonlyMap<number, SubjectSnapshot>;
    read: BookCardPublicationReader;
    readStock(): Promise<{
        selection: BookPageSummaries;
        list(ids: readonly string[]): Promise<CopyWorkListPresentationVisit>;
    }>;
}): Promise<PreparedBookCardOpening | undefined>;
