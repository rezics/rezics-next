import type { Actor } from '../request/access.ts';
import type { ContentReadDependencies } from './reads.ts';
import { type ModerationDirectoryAuthorityReader, type ModerationDirectoryCandidateReader } from './moderation-directory-authority.ts';
import type { ModerationDirectoryInput, ModerationDirectoryPage } from './moderation-directory-schemas.ts';
/** Named absent candidate dependency retained for callers without native composition. */
export declare function nativeModerationCandidateReferencesUnavailable(): Promise<ModerationDirectoryPage>;
export type ModerationDirectoryDependencies = ContentReadDependencies & Readonly<{
    readModerationAuthority?: ModerationDirectoryAuthorityReader;
    readModerationCandidates?: ModerationDirectoryCandidateReader;
}>;
/** Bounded native directory assembly. References establish coverage only; every
 * selected scope obtains native permission and source/parent disclosure twice.
 * An absent authority-currentness port keeps the mounted product unavailable.
 */
export declare function readNativeModerationDirectory(actor: Actor, input: ModerationDirectoryInput, dependencies?: ModerationDirectoryDependencies, context?: Readonly<{
    deadline: number;
    credential?: string;
}>): Promise<ModerationDirectoryPage>;
