import type { DiscoveryTarget } from './account-discovery.ts';
/** The two distinct publications being compared within this request. */
export type RecoveryPair = Readonly<{
    discovery: Readonly<DiscoveryTarget>;
    book: boolean;
    release: string;
    head: number;
    subjectGeneration: number;
    subjectUuid: string;
}>;
/** A native read cut travels only between the admitted result, its HTTP projection and its own Suggest reads. */
export type RecoveryCut = Readonly<{
    owner: object;
    asOf: string;
    digest: string;
    pair?: RecoveryPair;
}>;
export declare function recordRecoveryCut(observation: object, cut: RecoveryCut): void;
export declare function recoveryCut(observation: object): RecoveryCut | undefined;
export declare function carryRecoveryCut<T extends object>(source: object, target: T): T;
export declare function sameRecoveryCut(parent: RecoveryCut, at: string, part: RecoveryCut | undefined, partAt: string): boolean;
