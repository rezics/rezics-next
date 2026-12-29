import type { AccountActor } from '../request/access.ts';
import type { ModerationDirectoryScope } from './moderation-directory-source.ts';

/** The mounted reader binds the Access frontier to partition coverage and
 * Realm visibility across the whole candidate range. Content checks its
 * own inventory generation and authorizes each disclosed scope separately.
 */
export type ModerationDirectoryAuthority = Readonly<{
  epoch: string;
  /** Exclusive kernel-clock horizon, including scheduled transitions and bearer. */
  validUntil: number;
  source: 'inventory' | 'grants';
}>;
export type ModerationDirectoryAuthorityReader = (
  input: Readonly<{
    actor: AccountActor;
    scopes: readonly ModerationDirectoryScope[];
    coverage: string;
    deadline: number;
  }>,
) => Promise<ModerationDirectoryAuthority | null>;

/** Private Access candidates may include non-Board resources. The Content reader
 * still owns the precise type, parent and current read-authority checks.
 */
export type ModerationDirectoryCandidateReader = (
  input: Readonly<{
    actor: AccountActor;
    after: readonly [route: number, resourceId: string] | null;
    limit: number;
    deadline: number;
  }>,
) => Promise<
  | (ModerationDirectoryAuthority &
      Readonly<{
        items: readonly Readonly<{ route: number; resourceId: string }>[];
        next: readonly [route: number, resourceId: string] | null;
      }>)
  | null
>;

/** Callers without the mounted authority reader cannot certify a directory page. */
export const nativeModerationAuthorityUnavailable: ModerationDirectoryAuthorityReader = async () => null;
