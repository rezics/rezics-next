import { withQueryAccounting, type QueryAccounting } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { OpenSearchResponseTooLargeError, type OpenSearch, type SearchRequestOptions } from './opensearch.ts';
import {
  PUBLIC_FILTER_PREPARATION_BYTE_LIMIT,
  PUBLIC_FILTER_PREPARATION_INPUT_LIMIT,
  publicFilterBudgetExceeded,
} from './public-filter-budget.ts';
import { treeByteLength } from './public-filter-codec.ts';

const ready = () => new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
// Rollback must always be able to release the reader's advisory lock.
const cleanup = /^\s*ROLLBACK\b/i;
const transactionControl = /^\s*(?:BEGIN|COMMIT|ROLLBACK|SET LOCAL)\b/i;

/** A disposable allowance for one visit, shared by its raw windows, current
 * Source/Access reads, and closing native view check. */
export function createHomeOrderBudget(engine: OpenSearch, deadline: number) {
  const cost = { bytes: 0, rows: 0, candidates: 0, inputKeys: 0, accessPoints: 0, dependencyPoints: 0 };
  const check = () => {
    const inputs = Math.max(cost.candidates, cost.inputKeys);
    if (publicFilterBudgetExceeded(cost, inputs, PUBLIC_FILTER_PREPARATION_INPUT_LIMIT)) throw ready();
  };
  const bytes = (value: number) => {
    cost.bytes += value;
    check();
  };
  const accounting: QueryAccounting = {
    async query(sql, operands, dispatch) {
      if (cleanup.test(sql)) return dispatch();
      if (!transactionControl.test(sql)) cost.dependencyPoints++;
      bytes(Buffer.byteLength(sql) + treeByteLength(operands, 'value'));
      const result = await dispatch();
      for (const reply of Array.isArray(result) ? result : [result]) {
        if (reply === null || typeof reply !== 'object' || !('rows' in reply) || !Array.isArray(reply.rows)) continue;
        cost.rows += reply.rows.length;
        bytes(treeByteLength(reply.rows, 'value'));
      }
      return result;
    },
    connection: (dispatch) => dispatch(),
  };
  function run<T>(execute: () => Promise<T>): Promise<T> {
    return withQueryAccounting(accounting, execute);
  }
  const search: OpenSearch = {
    ...engine,
    async request<T>(
      method: Parameters<OpenSearch['request']>[0],
      path: string,
      body?: unknown,
      options?: SearchRequestOptions,
    ) {
      cost.dependencyPoints++;
      bytes(Buffer.byteLength(path));
      // The transport spends only this page's remaining bytes and refuses an
      // oversized second reply before decoding it. Preserve the retained
      // logical data charge when it exceeds the exact wire byte count.
      let wireBytes = 0;
      try {
        const response = await engine.request<T>(method, path, body, {
          ...options,
          work: {
            bytes: PUBLIC_FILTER_PREPARATION_BYTE_LIMIT - cost.bytes,
            deadline,
            settle(size) {
              wireBytes += size;
              bytes(size);
            },
          },
        });
        bytes(Math.max(0, treeByteLength(body, 'value') + treeByteLength(response.body, 'value') - wireBytes));
        return response;
      } catch (error) {
        if (error instanceof OpenSearchResponseTooLargeError) throw ready();
        throw error;
      }
    },
  };
  return {
    search,
    run,
    observedCost: () => ({ ...cost }),
    raw(candidates: number) {
      cost.candidates += candidates;
      cost.rows += candidates;
      check();
    },
    owner<T>(keys: number, execute: () => Promise<T>): Promise<T> {
      cost.inputKeys += keys;
      cost.accessPoints += keys;
      check();
      return run(execute);
    },
  };
}
