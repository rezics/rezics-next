import type { LeafOptions } from '../semantic/scope-leaf-evidence.ts';
import type { WorkAllowance, WorkReceipt } from './scope-execution.ts';
import { type ScopeNameSortTuple } from './scope-ordered.ts';
import type { BoundScopeRuntime } from './service-scope.ts';
type Window = Readonly<{
    rows: readonly Readonly<{
        id: string;
        key: ScopeNameSortTuple;
    }>[];
    basis: string;
    confirm(allowance: WorkAllowance): Promise<WorkReceipt>;
}>;
export type CompleteBookWindow = (Window & {
    work: WorkReceipt;
}) | {
    work: WorkReceipt;
};
/** A complete, bounded public Book population, before the Zone applies its own
 * pinned predicate and reader authority. A Collection rank only proves the set.
 * Only the actual exhausted NAME query supplies order and keys. */
export declare function readZoneBookWindow(runtime: BoundScopeRuntime, options: LeafOptions, releaseDigest: string, pageSize: number, allowance: WorkAllowance, type?: 'schema:Book' | 'bf:Instance'): Promise<CompleteBookWindow>;
export {};
