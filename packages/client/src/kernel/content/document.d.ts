import { type DocumentSnapshot } from '@rezics/document';
export { MAX_DOCUMENT_BYTES } from './document-limits.ts';
/** Byte identity is separate from current authority over the selected revision. */
export declare function readCanonicalBody(bytes: Buffer, digest: string): DocumentSnapshot | null;
export declare function verifiedPostBytes(body: DocumentSnapshot, digest: string): Buffer<ArrayBuffer> | null;
export declare class InvalidDocumentError extends Error {
    constructor(message?: string);
}
export declare class DocumentTooLargeError extends Error {
    constructor();
}
/** Accept a current SPDX license identifier or a syntactically valid local LicenseRef. */
export declare function isSpdxLicense(value: unknown): value is string;
/** Accept UUIDs that carry a routable REZICS route; existence is intentionally not checked. */
export declare function isRoutableSubjectId(value: unknown): value is string;
export interface ValidatedContentDocument {
    snapshot: DocumentSnapshot;
    canonicalBytes: Uint8Array;
    sha256: string;
    searchText: string;
    licence: string;
    subjectIds: string[];
}
/** Validate untrusted content metadata and prepare its immutable storage projections. */
export declare function validateContentDocument(input: unknown): ValidatedContentDocument;
