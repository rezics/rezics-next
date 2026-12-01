import type { AccessClient } from '../../request/access.ts';
export { CHECKIN_GLOBAL_XP_GATE, CHECKIN_SPACE_XP_GATE } from './catalogue.ts';
export declare const CONTRIBUTION_PROGRESS_GATE = "contribution_progress";
export type CheckInXpScope = Readonly<{
    kind: 'global';
} | {
    kind: 'space';
    spaceId: string;
}>;
/** The first-post trial uses the collocated native Account and its exact Global grant. */
export declare function lockNativeContributionAdmission(client: AccessClient, input: Readonly<{
    accountId: string;
    node: string;
}>): Promise<boolean>;
/** Read the scope's platform admission. The consumer separately checks the exact Space's authority. */
export declare function readNativeCheckInAdmission(client: AccessClient, input: Readonly<{
    accountId: string;
    scope: CheckInXpScope;
}>): Promise<boolean>;
/** Hold the native Account and selected attendance homes on the caller's write transaction. */
export declare function lockNativeCheckInAccount(client: AccessClient, input: Readonly<{
    accountId: string;
    scope: CheckInXpScope;
}>): Promise<boolean>;
/** Hold the active Account, exact grant and supplied native source homes on the XP write transaction. */
export declare function lockNativeCheckInAdmission(client: AccessClient, input: Readonly<{
    accountId: string;
    node?: string | undefined;
    scope: CheckInXpScope;
    sourceIds?: readonly string[];
}>): Promise<boolean>;
