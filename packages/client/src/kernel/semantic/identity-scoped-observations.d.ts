import type { Pool } from 'pg';
import type { WorkContext } from '../work/registry.ts';
import { type CommandTransaction, type AuthoritativeTime } from '../command/command.ts';
import { type NativeSourceIdentity } from '../library/native-source-custody.ts';
import { type LibraryScopeEffectSeal, type LibraryScopeEffectsKey } from '../library/identity-scope-effects.ts';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import type { NativePublicOutputApplication } from '../library/contract/native-public-output.ts';
import { type ForeignLibraryDriverManifest } from '../library/identity-foreign-driver-manifest.ts';
import type * as S from './identity-scope-types.ts';
import type { IdentityNativeReceipt } from './identity-adapters/identity-epoch-contract.ts';
import type { IdentityPrearmTicketData } from './identity-epoch-prearm-contract.ts';
import type { IdentitySourceConsumerContext, IdentitySourceScopeConsumerWork } from './identity-source-consumer-custody.ts';
type NativePublicOutputPort = NativePublicOutputApplication<CommandTransaction, Pool, AuthoritativeTime>;
/** Resolve the retained registration/capture using the existing Source frame.
 * The historical capture allowance is never consulted as a remaining balance.
 */
export declare function readIdentityScopeConsumerWork(pool: Pool, ticket: IdentityPrearmTicketData, context: IdentitySourceConsumerContext): Promise<IdentitySourceScopeConsumerWork | null>;
/** Only exact original owner statements have known accounting. In particular,
 * Library seal and receiving SQL need their owners' actual footprints; unfamiliar
 * SQL remains undefined and is refused by NativeCollectionWork before dispatch.
 * Each native projection below is fixed or schema-bounded (seal <=4096 bytes).
 */
export declare function scopeConsumerFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined;
type FrozenLibrarySource = {
    route: number;
    collectionId: string;
    generation: string;
    accountId: string;
    incarnation: string;
    ownerEpoch: number;
    deadline: number;
};
export declare function libraryScopeSourceKey(identity: Pick<NativeSourceIdentity, 'route' | 'collectionId' | 'incarnation' | 'scope'>, binding: {
    accountId: string;
} | Pick<Extract<NativeSourceIdentity, {
    scope: 'public_output';
}>, 'outputGeneration' | 'activation'>): string;
/** Incarnation identifies the Source; per-effect receiving hints never create a second Source registry. */
export declare function identityScopeAddress(key: S.IdentityScopeKey): {
    partition: number;
    source: string;
    scope: string;
};
/** Released Source-local proof of the six roles at this exact verified EOF.
 * This is one operand for job-home completion, without publication authority.
 */
export declare function readForeignLibraryRoleClosure(pool: Pool, input: LibraryScopeEffectsKey & Readonly<{
    registration: string;
    captureId: string;
    sealDigest?: string;
    preparation?: Readonly<{
        pageId: string;
        native: IdentityNativeReceipt;
    }>;
    deadline: number;
}>): Promise<Readonly<{
    manifest: ForeignLibraryDriverManifest;
    finish: IdentityNativeReceipt;
    version: string;
}> | null>;
export declare function createIdentityScopedObservations(pool: Pool, suppliedNativePublicOutput?: NativePublicOutputPort): S.IdentityScopedObservations & {
    advanceFrozenLibrarySourceRetirement(input: FrozenLibrarySource): Promise<boolean>;
    advanceTerminalEverythingRetirement(input: {
        route: number;
        accountId: string;
        collectionId: string;
        captureId: string;
        deadline: number;
    }): Promise<'progress' | 'released' | 'waiting'>;
};
export declare function nextIdentityScopeRepairHomes(pool: Pool): Promise<number[]>;
export declare function nextIdentityScopeRepairTarget(pool: Pool, partition: number): Promise<S.IdentityScopeKey | null>;
/** Retained fair repair shares the native maintenance queue; workflow arguments contain only a home. */
export declare function advanceScheduledIdentityScopeRepair({ pool, env }: Pick<WorkContext, 'pool' | 'env'>, key: S.IdentityScopeKey): Promise<S.IdentityScopeRepairResult>;
export declare function registerIdentityScopedObservationWork({ pool, client, env }: WorkContext): Promise<void>;
/** Source-owned unsafe receiving, also used for exact closed-attempt cancellation reconciliation. */
export declare function receiveScopePreparation(pool: Pool, ticket: IdentityPrearmTicketData, cancellation?: IdentityNativeReceipt): Promise<IdentityNativeReceipt>;
/** Source-local native obligation, called only after the terminal owner has checked
 * Library's current seal in this same command. Rechecking here prevents an unrelated
 * seal, a completed prefix, or a released receipt read from becoming a durable fence.
 * The returned component is usable only within this transaction until commit.
 */
export declare function retainIdentityScopeConsumerFence(tx: CommandTransaction, ticket: IdentityPrearmTicketData, seal: LibraryScopeEffectSeal): Promise<IdentityNativeReceipt | null>;
export {};
