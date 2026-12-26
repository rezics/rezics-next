import type { AccessClient, Actor } from '../request/access.ts';
import { type HostedPointDisclosureEligibility } from './hosted-publication-point-eligibility.ts';
import { type HostedPointSelection, type HostedPointSelectionReads, type HostedPublicationPointInput } from './hosted-publication-point-selection.ts';
import { type HostedLanguageSnapshotRow } from './hosted-chapter-languages.ts';
import type { HostedDependencies } from './hosted-chapters-model.ts';
import type { HostedVersionSnapshot } from './hosted-version-model.ts';
export type HostedPublicationPointReads = HostedPointSelectionReads & Readonly<{
    publicationSnapshot(id: string): Promise<HostedVersionSnapshot & {
        gamebookEntryId: string | null;
    }>;
}>;
export type HostedPointPreparationContext = Readonly<{
    actor: Actor;
    deadline: number;
}>;
export type HostedPublicationPointPreparation = Readonly<{
    selection: HostedPointSelection;
    gamebookEntryId: string | null;
    disclosureEligibility: HostedPointDisclosureEligibility;
    languageRows: readonly HostedLanguageSnapshotRow[] | null;
    /** Run in the command finalizer before receipt and outbox writes. */
    final(client: AccessClient): Promise<void>;
}>;
/** Prepare exact snapshot point reads and changed targets. */
export declare function prepareHostedPublicationPoint(deps: HostedDependencies, catalogueId: string, operation: HostedPublicationPointInput, reads: HostedPublicationPointReads, context: HostedPointPreparationContext): Promise<HostedPublicationPointPreparation>;
