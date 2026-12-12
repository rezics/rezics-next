import type { CommandAttempt } from '../command/command.ts';
import type { AccessClient } from '../request/access.ts';
import type { ReportDependencies, ReportReadContext } from './reports.ts';
export type ReportManuscriptSelection = Readonly<{
    catalogueId: string;
    sha256: string;
    publicationId?: string;
    occurrenceId?: string;
    language?: string;
}>;
/** A chapter needs exact frozen membership even for the author. No report path
 * requests working text or stores a title, body or author's identity. */
export declare function prepareManuscriptReport(deps: ReportDependencies, documentId: string, revisionId: string | null, selection: ReportManuscriptSelection | undefined, context: ReportReadContext, attempt?: CommandAttempt): Promise<{
    fingerprint: string;
    verify(client: AccessClient): Promise<boolean>;
} | null>;
