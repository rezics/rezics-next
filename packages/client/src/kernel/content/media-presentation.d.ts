import type { Actor } from '../request/access.ts';
import { type DownloadContext } from './media-download.ts';
import type { MediaDependencies } from './media.ts';
import type { DocumentImagePresentation } from './contract/document-media.ts';
export type { DocumentImagePresentation } from './contract/document-media.ts';
export type DocumentMediaPage = Readonly<{
    images: readonly DocumentImagePresentation[];
}>;
/** Exact media keys only. Each image advertises one actual largest WebP (or
 * AVIF) derivative, verified by the same source/final authority as its bytes.
 * Enumeration and authorization release every checkout before foreign anchors.
 */
export declare function readDocumentMediaPresentations(deps: MediaDependencies, actor: Actor, ids: readonly string[], context: DownloadContext): Promise<DocumentMediaPage>;
