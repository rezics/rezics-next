import type { AccessClient } from '../request/access.ts';
import type { HostedChapterTarget, HostedPostTarget } from './hosted-chapters-model.ts';
import { type ContentReadDependencies } from './reads.ts';
export type ProtectedWorkReleaseSource = Readonly<{
    workId: string;
    programmeId: string;
    catalogueId: string;
    publicationRevisionId: string;
    occurrenceId: string;
    bodyLanguage: string;
    target: HostedChapterTarget;
}>;
export declare function isProtectedWorkPost(target: HostedChapterTarget): target is HostedPostTarget;
declare const preparedSource: unique symbol;
export type ProtectedWorkSourceGuard = Readonly<{
    [preparedSource]: true;
    target: HostedPostTarget;
    check(client: AccessClient): Promise<boolean>;
    recheck(): Promise<boolean>;
}>;
/**
 * Observe metadata for an exact protected source home. This does not issue consent,
 * prove placement membership, admit a buyer or read bytes. It is not usable by
 * ordinary Book or Post disclosure.
 */
export declare function prepareProtectedWorkReleaseSource(deps: Pick<ContentReadDependencies, 'pool' | 'access'>, input: ProtectedWorkReleaseSource, deadline: number): Promise<ProtectedWorkSourceGuard | null>;
export {};
