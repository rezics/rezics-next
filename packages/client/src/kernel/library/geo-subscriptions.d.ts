import type { GeoWindow } from '@rezics/geo-contract';
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { type CommandAttempt, type CommandTransaction } from '../command/command.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { type GeoSubscription } from './geo-subscription-store.ts';
export type { GeoSubscription } from './geo-subscription-store.ts';
type RadiusWindow = Extract<GeoWindow, {
    kind: 'radius';
}>;
export type GeoSubscriptionCondition = Readonly<{
    kind: 'area';
    areaSubjectId: string;
}> | Readonly<Omit<RadiusWindow, 'center'> & {
    center: Readonly<RadiusWindow['center']>;
}>;
export type GeoSubscriptionState = 'active' | 'paused';
export type GeoSubscriptionReceipt = Readonly<{
    id: string;
    revision: number;
    state: GeoSubscriptionState | 'deleted';
}>;
type Versioned = Readonly<{
    id: string;
    expectedRevision: number;
}>;
type Create = Readonly<{
    condition: GeoSubscriptionCondition;
    state?: GeoSubscriptionState;
}>;
type Edit = Versioned & Readonly<{
    condition?: GeoSubscriptionCondition;
    state?: GeoSubscriptionState;
}>;
export type GeoSubscriptionGrant<Evidence = undefined> = Readonly<{
    action: string;
    read(actor: AccountActor, deadline: number): Promise<void>;
    prepare?(actor: AccountActor, attempt: CommandAttempt, deadline: number): Promise<Evidence>;
    authorize(tx: CommandTransaction, actor: AccountActor, attempt: CommandAttempt, evidence: Evidence | undefined, deadline: number): Promise<void>;
}>;
type Options<Evidence> = Readonly<{
    pool: Pool;
    access: Access;
    clock?: KernelClock;
    grant: GeoSubscriptionGrant<Evidence>;
    normalizeCondition(condition: unknown): GeoSubscriptionCondition;
    prepareCondition?(actor: AccountActor, condition: GeoSubscriptionCondition, deadline: number): Promise<void>;
}>;
/** Account-owned settings. Only the source store retains the normalized window. */
export declare function createGeoSubscriptionCommands<Evidence>({ pool, access, clock, grant, normalizeCondition, prepareCondition, }: Options<Evidence>): {
    create(actor: Actor, input: Create, requestKey: string, deadline?: number): Promise<import("../command/command.ts").CommandOutcome<Readonly<{
        id: string;
        revision: number;
        state: GeoSubscriptionState | 'deleted';
    }>>>;
    update(actor: Actor, input: Edit, requestKey: string, deadline?: number): Promise<import("../command/command.ts").CommandOutcome<Readonly<{
        id: string;
        revision: number;
        state: GeoSubscriptionState | 'deleted';
    }>>>;
    remove(actor: Actor, input: Versioned, requestKey: string, deadline?: number): Promise<import("../command/command.ts").CommandOutcome<Readonly<{
        id: string;
        revision: number;
        state: GeoSubscriptionState | 'deleted';
    }>>>;
    read(actor: Actor, id: string, deadline?: number): Promise<GeoSubscription | null>;
    list(actor: Actor, deadline?: number): Promise<GeoSubscription[]>;
};
