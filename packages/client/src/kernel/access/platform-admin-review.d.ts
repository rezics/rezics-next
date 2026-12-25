import type { AuthoritativeTime } from '../command/command.ts';
import type { AccessClient, AccountActor } from '../request/access.ts';
/** Trusted preconditions for this profile only. No field grants authority. */
export type AdminReview = {
    accountTransaction: string;
    grantTransaction?: string;
};
export declare class AdminReviewChanged extends Error {
    readonly status = 409;
}
export declare function holdsGovernance(client: AccessClient, at: AuthoritativeTime, accountId: string): Promise<boolean>;
/** Native commands call this on their Global anchor, including retries and receipt replay. */
export declare function adminRoleCurrent(client: AccessClient, at: AuthoritativeTime, actor: AccountActor, suspensionTarget?: string): Promise<boolean>;
export declare function requireReviewedAccount(client: AccessClient, route: number, accountId: string, review?: AdminReview): Promise<void>;
