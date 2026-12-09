import { type AccessWorkAccounting } from '../work.ts';
import type { Pool } from 'pg';
import { type CommandAuthorization, type AuthoritativeTime, type CommandOutcome } from '../../command/command.ts';
import type { AccessClient, AccountActor, AccessContext, Resource } from '../../request/access.ts';
import { isExposureGroup } from '@rezics/access';
import openGroupsAtPartition from './open-groups-at-partition.sql.d.ts';
export declare const GLOBAL_CONTEXT: Resource;
export { isExposureGroup };
export declare const CHECKIN_GLOBAL_XP_GATE = "checkin_global_xp";
export declare const CHECKIN_SPACE_XP_GATE = "checkin_space_xp";
export declare const KNOWLEDGE_COLLABORATION_GATE = "knowledge_collaboration";
export declare const KNOWLEDGE_PORTABILITY_GATE = "knowledge_portability";
export declare const PAYMENT_METHODS_GATE = "payment_methods";
export declare const DEVICE_AUTHORIZATION_GATE = "device_authorization";
export declare const DEVICE_AUTHORIZATION_GATE_ACTION: "gate:device_authorization";
export declare const LAUNCHER_RELEASE_HANDOFF_GATE = "launcher_release_handoff";
export declare const GEO_READ_GATE = "geo_read";
export declare const GEO_IMPORT_GATE = "geo_import";
export declare const GEO_MANAGE_GATE = "geo_manage";
/** Studio admissions borrow the ordinary action scope and require the exact Global account grant. */
export declare const studioFeatureGates: Map<string, string>;
export declare function isGeoExposureGroup(group: string): boolean;
/** Grant-only groups require the account's exact platform grant. */
export declare function requiresExplicitExposureGrant(group: string): boolean;
export declare function gateAuthorityActions(group: string): readonly string[];
export declare function readExplicitExposureGrant(client: AccessClient, group: string, accountId: string, at?: string): Promise<boolean>;
export type ExposureState = {
    open: boolean;
    at: string;
};
/** Opening admission for an anonymous request requiring all of these groups. */
export declare function areExposureGroupsOpen(pool: Pool, groups: readonly string[], at: Date, deadline: number): Promise<boolean>;
export declare function requireExposurePartition(client: AccessClient, home: number): Promise<void>;
/**
 * Read a bounded page of temporal openings with its Global partition witness.
 * The caller owns the native time through the end of the snapshot.
 */
export declare function readExposureGroups(pool: Pool, groups: readonly string[], time: AuthoritativeTime, deadline: number): Promise<{
    group: string;
    at: string;
    open: boolean;
}[]>;
/** Observe group openings on the caller's existing snapshot with its native time. */
export declare function readExposureGroupsAt(client: AccessClient, groups: readonly string[], time: AuthoritativeTime): Promise<{
    group: string;
    at: string;
    open: boolean;
}[]>;
declare function exposureGroupsFromRow(row: Awaited<ReturnType<typeof openGroupsAtPartition.run>>, groups: readonly string[], at: string): {
    group: string;
    at: string;
    open: boolean;
}[];
/** Observe the openings and lend their time to the caller's current Access check on the same snapshot. */
export declare function withCurrentExposureGroups<T>(client: AccessClient, groups: readonly string[], clock: (() => Date) | undefined, check: (groups: ReturnType<typeof exposureGroupsFromRow>, time: AuthoritativeTime) => Promise<T>): Promise<T>;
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
