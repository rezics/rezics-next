import { type PublishedFactProof } from './book-list-fact-proof.ts';
import type { Source } from '@rezics/definitions/bulk';
import { type SourceFence, type SourceFenceTuple } from '../content/source-fences.ts';
import { type AccessClient, type ReadDecisions } from '../request/access.ts';
import type { CopyWorkListNativeClose, CopyWorkListOpening, CopyWorkListPresentationDependencies, CopyWorkListPresentationOptions, CopyWorkListPresentationResult, CopyWorkSearchEvidencePort } from './copy-work-reader-port.ts';
import { type MappingGuard } from './list-presentation-identity.ts';
import { type FactRow } from './item.ts';
import { type ListInputHeader as Header } from './list-input-page.ts';
type Dependencies = CopyWorkListPresentationDependencies;
type Origin = {
    id: string;
    candidate: string;
    source: Source | null;
    author: string | null;
    principal_kind: string | null;
    consent_account: string | null;
    disclosed: boolean | null;
    retracted: boolean;
};
type ListRelationLocator = {
    id: string;
    property: string;
    slot: string;
    candidate: string;
    order_key: string;
    source_revision: number;
    source_security_revision: string;
};
type Selected = {
    id: string;
    property: string;
    fact: FactRow;
    origin: Origin;
};
type SlotInput = {
    property: string;
    locators: ListRelationLocator[];
    slots: (string | undefined)[];
};
type SubjectObservation = {
    header: Header;
    slotInputs: SlotInput[];
    selected: Selected[];
    basis: unknown[];
    withheld: string[];
    labels?: Record<string, string>;
};
type Account = {
    id: string;
    state: string;
    fenced: boolean;
    epoch: string;
};
declare function observeListMappings(deps: Dependencies, ids: readonly string[]): Promise<{
    basis: string;
    mappings: import("./identity-epoch-contract.ts").IdentityMapping[];
} | {
    basis: null;
    mappings: import("./identity-epoch-contract.ts").IdentityMapping[];
} | {
    basis: null;
    mappings: import("./identity-epoch-contract.ts").IdentityMapping[];
}>;
type ListMappingObservation = Awaited<ReturnType<typeof observeListMappings>>;
type ListCloseObservation = {
    valid: string[];
    admitted: string[];
    terminals: string[];
    relatedIds: string[];
    itemIds: string[];
    allFinalIds: string[];
    admittedTerminals: Set<string>;
    guard: MappingGuard | undefined;
    openingLineage: string | null;
    sharedHeaders: boolean;
    onePage: boolean;
    originalMapping: ListMappingObservation;
    itemObservations: ListMappingObservation[];
    sources: Map<string, SubjectObservation | null>;
    subjects: Map<string, SubjectObservation | null>;
    related: Map<string, SubjectObservation | null>;
    accountIds: string[];
    authorStates: Map<string, Account>;
    sourceTuples: SourceFenceTuple[];
    fences: Map<string, SourceFence>;
    result: CopyWorkListPresentationResult;
};
export type BookListPublication = {
    format: 2;
    digest: string;
    head: number;
    languages: readonly string[];
    workContext: boolean;
    observation: Omit<ListCloseObservation, 'admittedTerminals' | 'guard' | 'sources' | 'subjects' | 'related' | 'authorStates' | 'sourceTuples' | 'fences' | 'result'> & {
        sources: [string, string][];
        subjects: [string, string][];
        related: [string, string][];
        authorStates: [string, string][];
        revisions: {
            id: string;
            revision: number;
        }[];
        securityFloors?: [string, string][];
        factProof?: PublishedFactProof;
        originalMappingGuard?: MappingGuard;
        result: Parameters<CopyWorkListPresentationResult['set']>[];
    };
};
export type BookListPublicationBasis = Omit<BookListPublication, 'languages' | 'observation'> & {
    observation: Omit<BookListPublication['observation'], 'result'>;
};
export type BookListPublicationResult = BookListPublication['observation']['result'];
/** Native subjects and account roles retained in an owned, trusted publication. */
export declare function bookListPublicationOwners({ observation }: BookListPublicationBasis): {
    subjects: string[];
    accounts: string[];
    revisions: {
        id: string;
        revision: number;
    }[];
};
/** Prepare the full List result and its closing inputs for trusted Book publication storage. */
export declare function prepareBookListPublication(deps: Dependencies, originals: readonly string[], options: CopyWorkListPresentationOptions, evidence: CopyWorkSearchEvidencePort): Promise<string | undefined>;
export declare function bookListPublicationView(basis: BookListPublicationBasis, languages: readonly string[], result: BookListPublicationResult): BookListPublication;
export declare function serializedBookListBasis(basis: BookListPublicationBasis, includeFactProof?: boolean): string | undefined;
export declare function readBookListPublicationBasis(payload: string): BookListPublicationBasis | undefined;
/** Capture provisional List inputs for a caller that owns the current closing check. */
export declare function captureBookListPublications(deps: Dependencies, originals: readonly string[], options: CopyWorkListPresentationOptions, evidence: CopyWorkSearchEvidencePort, additionalProfiles: readonly (readonly string[])[]): Promise<{
    basis: BookListPublicationBasis;
    variants: {
        languages: readonly string[];
        result: BookListPublicationResult;
    }[];
    finish: () => Promise<CopyWorkListPresentationResult | null>;
} | undefined>;
/** The caller retains the ordered originals and owns their final native snapshot. */
export declare function openPublishedBookListPage(deps: Dependencies, publications: readonly Readonly<{
    originals: readonly string[];
    payload: string | BookListPublication;
}>[], options: CopyWorkListPresentationOptions, evidence: CopyWorkSearchEvidencePort): {
    provisional: CopyWorkListPresentationResult;
    prepare(decisions?: Promise<ReadDecisions>): Promise<(client: AccessClient, activation?: Readonly<{
        digest: string;
        head: number;
    }>) => Promise<boolean>>;
} | undefined;
export declare function openPublishedBookList(deps: Dependencies, originals: readonly string[], options: CopyWorkListPresentationOptions, evidence: CopyWorkSearchEvidencePort, payload: string | BookListPublication): CopyWorkListNativeClose | undefined;
/** Retain the first list observation and release the summary checkout before resolving other owners. */
export declare function openBookListPresentationOnSummary(deps: Dependencies, originals: readonly string[], options: CopyWorkListPresentationOptions, evidence: CopyWorkSearchEvidencePort): Promise<CopyWorkListOpening | undefined>;
export declare const prepareNativeListPresentationFacts: (deps: Dependencies, originals: readonly string[], options: CopyWorkListPresentationOptions, evidence: CopyWorkSearchEvidencePort) => Promise<Readonly<{
    finish(): Promise<CopyWorkListPresentationResult | null>;
    nativeClose?(): CopyWorkListNativeClose;
}>>;
export declare function readNativeListPresentationFacts(...args: Parameters<typeof prepareNativeListPresentationFacts>): Promise<CopyWorkListPresentationResult>;
export { readListPresentationFacts } from './copy-work-application.ts';
