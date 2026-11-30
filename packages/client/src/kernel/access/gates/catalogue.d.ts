import { type AccessWorkAccounting } from '../work.ts';
import type { Pool } from 'pg';
import { type CommandAuthorization, type AuthoritativeTime, type CommandOutcome } from '../../command/command.ts';
import type { AccessClient, AccountActor, AccessContext, Resource } from '../../request/access.ts';
import { isExposureGroup } from '@rezics/access';
export declare const GLOBAL_CONTEXT: Resource;
export { isExposureGroup };
export declare const CHECKIN_GLOBAL_XP_GATE = "checkin_global_xp";
export declare const CHECKIN_SPACE_XP_GATE = "checkin_space_xp";
/** Private reward and contribution groups require the account's exact platform grant. */
export declare function requiresExplicitExposureGrant(group: string): boolean;
export declare function gateAuthorityActions(group: string): readonly string[];
export declare function readExplicitExposureGrant(client: AccessClient, group: string, accountId: string, at?: string): Promise<boolean>;
export type ExposureState = {
    open: boolean;
    at: string;
};
/**
 * Read a bounded page of temporal openings with its Global partition witness.
 * The caller owns the native time through the end of the snapshot.
 */
export declare function readExposureGroups(pool: Pool, groups: readonly string[], time: AuthoritativeTime, deadline: number): Promise<{
    group: string;
    at: string;
    open: boolean;
}[]>;
/** The exposure read is a single temporal primary-key probe at the kernel's request T. */
export declare function readExposure(pool: Pool, group: string, at: Date | AuthoritativeTime, deadline: number, work?: AccessWorkAccounting, time?: AuthoritativeTime): Promise<ExposureState>;
export type ExposureMutationContext = AccessContext & {
    actor: AccountActor;
};
export type ExposureMutation = {
    group: string;
    key: string;
    authorization: CommandAuthorization;
};
export type ExposureValue = {
    group: string;
    open: boolean;
    changed: boolean;
};
/** Exposure openings share the Global Context partition and its native receipt fence. */
export declare function createExposureCommands(config: {
    pool: Pool;
    clock: () => Date;
}): {
    open: (context: ExposureMutationContext, input: ExposureMutation) => Promise<CommandOutcome<ExposureValue>>;
    close: (context: ExposureMutationContext, input: ExposureMutation) => Promise<CommandOutcome<ExposureValue>>;
};
