import { type HostedReadingAddress, type HostedProgressSource, type HostedReadingClearInput, type HostedReadingDocumentPosition, type HostedReadingSaveInput } from './contract/hosted-reading.ts';
export declare const HOSTED_READING_UUID: RegExp;
export type HostedReadingRow = Readonly<{
    catalogue_id: string;
    publication_revision_id: string;
    occurrence_id: string;
    body_language: string | null;
    target_post_id: string | null;
    target_document_id: string | null;
    target_revision_id: string;
    target_sha256: string;
    document_block_id: string | null;
    document_offset: number | null;
    revision: string;
}>;
export declare function hostedReadingUuid(value: unknown): value is string;
export declare function hostedReadingPositionFromRow(blockId: string | null, offset: number | null): HostedReadingDocumentPosition | null;
export declare function addressFromRow(row: HostedReadingRow): HostedReadingAddress;
export declare function parseHostedReadingPosition(value: unknown): HostedReadingDocumentPosition | null;
export declare function validHostedDocumentAddress(address: Extract<HostedProgressSource, {
    targetDocumentId: string;
}>): boolean;
export declare function validateHostedProgressSource(value: unknown, failure?: 'invalid_request' | 'dependency_unavailable'): HostedProgressSource;
export declare function validateHostedReadingSave(value: unknown): HostedReadingSaveInput;
export declare function validateHostedReadingClear(value: unknown): HostedReadingClearInput;
