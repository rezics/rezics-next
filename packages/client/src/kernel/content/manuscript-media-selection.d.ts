import type { HostedDocumentTarget } from './hosted-chapters-model.ts';
export type ManuscriptMediaSelection = HostedDocumentTarget & Readonly<{
    publicationId?: string;
    occurrenceId?: string;
    language?: string;
}>;
/** Missing release coordinates select owner-only chapter access. A partial
 * release must never degrade to that path, including for a signed-in author. */
export declare function validManuscriptSelection(selection: ManuscriptMediaSelection): boolean;
export declare function manuscriptMediaSelectionFromQuery(query: Readonly<{
    manuscriptCatalogueId?: string;
    manuscriptDocumentId?: string;
    manuscriptRevisionId?: string;
    manuscriptSha256?: string;
    manuscriptPublicationId?: string;
    manuscriptOccurrenceId?: string;
    manuscriptLanguage?: string;
}>): ManuscriptMediaSelection | undefined;
