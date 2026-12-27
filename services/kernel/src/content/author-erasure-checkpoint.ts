import type { Pool } from 'pg';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { jsonParameter } from '../database/json.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { partitionOf } from '../route/route.ts';
import { holdAuthorErasureExecution } from '../work/author-erasure-execution.ts';
import advance from './author-erasure-advance.sql';
import begin from './author-erasure-begin.sql';
import lock from './author-erasure-lock.sql';
import type { ErasureCursor } from './author-erasure-turn.ts';

export type Checkpoint = Readonly<{ version: bigint; cursor: ErasureCursor }>;

/** The only mutable row is an operational cursor. It conveys no permission,
 * scheduler state or terminal outcome. Every writer checks the SDK's own claim. */
export function erasureCheckpoints(pool: Pool, route: number, operationId: string, workflowId: string) {
  const key = { route, operation_id: operationId, workflow_id: workflowId };
  async function atomic<T>(body: (tx: CommandTransaction) => Promise<T>) {
    const result = await runCommand(
      pool,
      { maintenance: true, partition: partitionOf(route), deadline: Date.now() + 10_000 },
      async (tx) => noEffect(await body(tx)),
    );
    return result.value;
  }
  async function read(tx: CommandTransaction, domain: string): Promise<Checkpoint> {
    const result = await tx.query<{ version: string; state: string }>(
      lock.sql,
      nativeQueryValues(lock, { ...key, domain }),
    );
    const row = result.rows[0];
    if (!row) throw new Error('Author erasure checkpoint or restore domain unavailable');
    return { version: BigInt(row.version), cursor: JSON.parse(row.state) as ErasureCursor };
  }
  async function guard(tx: CommandTransaction, domain: string, expected?: Checkpoint) {
    if ((await holdAuthorErasureExecution(tx, workflowId)) !== domain)
      throw new Error('Author erasure restore domain changed');
    const current = await read(tx, domain);
    if (expected && current.version !== expected.version) throw new Error('Author erasure checkpoint advanced');
    return current;
  }
  async function advanceLocked(tx: CommandTransaction, domain: string, expected: Checkpoint, next: ErasureCursor) {
    const result = await tx.query(
      advance.sql,
      nativeQueryValues(advance, {
        route,
        operation_id: operationId,
        domain,
        version: expected.version,
        state: jsonParameter(next),
      }),
    );
    if (result.rowCount !== 1) throw new Error('Author erasure checkpoint changed');
  }
  return {
    async start(cursor: ErasureCursor) {
      return atomic(async (tx) => {
        const domain = await holdAuthorErasureExecution(tx, workflowId);
        await tx.query(begin.sql, nativeQueryValues(begin, { ...key, domain, state: jsonParameter(cursor) }));
        await read(tx, domain);
        return domain;
      });
    },
    bind(domain: string) {
      return {
        load: () => atomic((tx) => guard(tx, domain)),
        guard: (tx: CommandTransaction, expected: Checkpoint) => guard(tx, domain, expected),
        async commitPage(tx: CommandTransaction, expected: Checkpoint, next: ErasureCursor) {
          await guard(tx, domain, expected);
          await advanceLocked(tx, domain, expected, next);
        },
        save: (expected: Checkpoint, next: ErasureCursor) =>
          atomic(async (tx) => {
            await guard(tx, domain, expected);
            await advanceLocked(tx, domain, expected, next);
          }),
        reconcile: (expected: Checkpoint, decide: (tx: CommandTransaction) => Promise<ErasureCursor>) =>
          atomic(async (tx) => {
            const current = await guard(tx, domain);
            // A winning page committed counters, fences and its receipt together.
            if (current.version !== expected.version) return;
            await advanceLocked(tx, domain, expected, await decide(tx));
          }),
      };
    },
  };
}
