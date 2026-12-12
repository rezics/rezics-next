import type { RezicsLibraryPage, RezicsLibraryQuery } from '@rezics/launcher-contract';

export type ShelfKind = RezicsLibraryQuery['kind'];
export type ShelfFailure = {
  status:
    | Exclude<RezicsLibraryPage['status'], 'ready'>
    | 'cancelled'
    | 'expired'
    | 'issuer-unavailable'
    | 'configuration'
    | 'limited';
};
export type ShelfOffer = { status: 'waiting'; userCode: string; verificationUri: string };
export type ShelfPage = {
  status: 'ready';
  entries: { subjectId: string; title: string | null; installationIds: string[] }[];
  hasNext: boolean;
  metadataUnavailable?: true;
  installationsUnavailable?: true;
};

export interface RezicsShelfApi {
  beginRezicsShelf(
    request: string,
    kind: ShelfKind,
    previousRequest?: string,
  ): Promise<ShelfOffer | { status: 'reading' } | ShelfFailure>;
  finishRezicsShelf(request: string): Promise<ShelfPage | ShelfFailure>;
  openRezicsShelfVerification(request: string): Promise<void>;
  cancelRezicsShelf(request: string): Promise<void>;
}
