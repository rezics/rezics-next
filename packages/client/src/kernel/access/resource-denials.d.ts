import { type AuthoritativeTime, type CommandTransaction } from '../command/command.ts';
import type { Resource } from '../request/access.ts';
export { ResourceAccessWriteDeniedError } from './resource-access-errors.ts';
export type ResourceDenialWrite = {
    resource: Resource;
    subjectId: string;
    subjectRole: '';
    action: string;
    reason: 'resource' | 'suspension' | 'realm_ban';
    at: AuthoritativeTime;
};
/** The caller's command must already be authorized on this resource. `at` is that attempt's T. */
export declare function requireResourceCommand(tx: CommandTransaction, resource: Resource, at?: AuthoritativeTime): string;
/** Opens one denial interval from T, preserving an interval already in effect at T. */
export declare function recordResourceDenial(tx: CommandTransaction, input: ResourceDenialWrite & {
    expiresAt?: string;
}): Promise<void>;
/** Closes the denial in effect at T. If no interval contains T, leaves the key unchanged. */
export declare function endResourceDenial(tx: CommandTransaction, input: ResourceDenialWrite): Promise<void>;
