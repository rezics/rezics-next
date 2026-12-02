import type { CommandTransaction } from '../command/command.ts';
import type { GeoSubscriptionCondition, GeoSubscriptionState } from './geo-subscriptions.ts';
export declare const MAX_GEO_SUBSCRIPTIONS = 20;
export type GeoSubscription = Readonly<{
    id: string;
    condition: GeoSubscriptionCondition;
    state: GeoSubscriptionState;
    revision: number;
    createdAt: string;
    updatedAt: string;
    enrolledAt: string | null;
}>;
type Owner = Readonly<{
    route: number;
    accountId: string;
}>;
type SubscriptionRevision = Pick<GeoSubscription, 'id' | 'state' | 'revision'>;
export declare function listGeoSubscriptions(db: CommandTransaction, owner: Owner): Promise<GeoSubscription[]>;
export declare function readGeoSubscription(db: CommandTransaction, owner: Owner, id: string, lock?: boolean): Promise<GeoSubscription | null>;
export declare function insertGeoSubscription(tx: CommandTransaction, owner: Owner, { id, condition, state, at, }: {
    id: string;
    condition: GeoSubscriptionCondition;
    state: GeoSubscriptionState;
    at: string;
}): Promise<SubscriptionRevision | null>;
export declare function reviseGeoSubscription(tx: CommandTransaction, owner: Owner, { id, condition, state, at, }: {
    id: string;
    condition: GeoSubscriptionCondition;
    state: GeoSubscriptionState;
    at: string;
}): Promise<SubscriptionRevision>;
export declare function deleteGeoSubscription(tx: CommandTransaction, owner: Owner, id: string): Promise<void>;
export {};
