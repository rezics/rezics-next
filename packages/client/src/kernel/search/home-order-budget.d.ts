import { type OpenSearch } from './opensearch.ts';
/** A disposable allowance for one visit, shared by its raw windows, current
 * Source/Access reads, and closing native view check. */
export declare function createHomeOrderBudget(engine: OpenSearch, deadline: number): {
    search: OpenSearch;
    run: <T>(execute: () => Promise<T>) => Promise<T>;
    observedCost: () => {
        bytes: number;
        rows: number;
        candidates: number;
        inputKeys: number;
        accessPoints: number;
        dependencyPoints: number;
    };
    raw(candidates: number): void;
    owner<T>(keys: number, execute: () => Promise<T>): Promise<T>;
};
