import type { Actor } from '../request/access.ts';
import type { ContentReadDependencies } from './reads.ts';
import type { ModerationDirectoryPage } from './moderation-directory-schemas.ts';
export type ModerationDirectoryItem = Extract<ModerationDirectoryPage, {
    state: 'ready';
}>['items'][number];
export type ModerationDirectoryScope = ModerationDirectoryItem['scope'];
export type ModerationScopeObservation = Readonly<{
    item: ModerationDirectoryItem;
    /** Server-only original identity/security witness; never a public authority. */
    witness: string;
}>;
/** Exact existing queue authority and original native parent disclosure. This
 * does not read report, appeal, decision or case rows. Null conceals an unknown,
 * removed or unreadable exact source identically; an HTTP adapter uses 404.
 * Call again at final composition and compare the ORIGINAL witness.
 */
export declare function observeNativeModerationScope(deps: ContentReadDependencies, actor: Actor, scope: ModerationDirectoryScope, deadline: number): Promise<ModerationScopeObservation | null>;
