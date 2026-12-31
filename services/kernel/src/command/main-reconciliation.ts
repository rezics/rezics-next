import type { Pool } from 'pg';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import { finishMainStage, preparedTicket } from './main-stage.ts';
import { isMainTicket, type MainAuthority, type MainConnection } from './main-protocol.ts';
import prepared from './main-in-doubt.sql';
import delivery from './main-delivery-read.sql';
import high from './main-delivery-high.sql';
import remove from './main-delivery-delete.sql';
import publish from './main-recovery-publish.sql';
import retire from './main-recovery-retire.sql';

const start = { partition_no: -1, attempt_id: '00000000-0000-0000-0000-000000000000' };

export function hasUnsettledMain(pool: Pool, deadline: number) {
  return withBoundedReadConnection(
    pool,
    deadline,
    async (client) =>
      !!(await prepared.run(client, { after_gid: '', through_gid: '', grace_ms: 0 })) || !!(await high.run(client, {})),
  );
}

/** One forward seek per call, bounded by the high key at the start of the sweep.
 * A broken ticket cannot starve another partition. A continuous new tail cannot
 * postpone a failed ticket indefinitely. True means revisit, never proof of commit. */
export function mainReconciliation(pool: Pool, authority: MainAuthority) {
  let after = '';
  let through = '';
  let delivered = start;
  let end: typeof start | undefined;
  return {
    async settle(deadline: number, isolated = false) {
      const row = await withBoundedReadConnection(pool, deadline, (client) =>
        prepared.run(client, { after_gid: after, through_gid: through, grace_ms: isolated ? 0 : 5000 }),
      );
      if (!row) {
        after = through = '';
        return false;
      }
      if (!row.gid || !row.last) throw new Error('Malformed Main recovery window');
      through ||= row.last;
      after = row.gid;
      if (!row.owned) throw new Error('Main transaction belongs to another database role');
      const ticket = preparedTicket(row.gid);
      // resolve() durably cancels an interrupted first send. A timeout or a
      // missing reply is never interpreted as either outcome here.
      const decision = await authority.resolve(ticket, deadline);
      try {
        await withBoundedCommandConnection(pool, deadline, (client) => finishMainStage(client, ticket, decision));
      } catch (error) {
        // Only a competing COMMIT/ROLLBACK PREPARED may turn the observed
        // GID into a busy or missing one. Defer to the next sweep. The API
        // still needs COMMIT confirmation and only a visible row can ACK.
        const code = (error as { code?: string })?.code;
        if (code !== '42704' && code !== '55000') throw error;
      }
      return true;
    },

    async acknowledge(deadline: number) {
      const row = await withBoundedReadConnection(pool, deadline, async (client) => {
        end ??= (await high.run(client, {})) ?? undefined;
        if (!end) return;
        return delivery.run(client, {
          ...delivered,
          last_partition: end.partition_no,
          last_attempt: end.attempt_id,
        });
      });
      if (!row) {
        delivered = start;
        end = undefined;
        return false;
      }
      delivered = { partition_no: row.partition, attempt_id: row.attemptId };
      if (!isMainTicket(row)) throw new Error('Invalid installed Main decision');
      await authority.delivered(row, deadline);
      // Never retire before the Platform acknowledgement. Repeating either
      // the acknowledgement or its cleanup after a lost response is harmless.
      await withBoundedCommandConnection(pool, deadline, (client) =>
        remove.run(client, {
          partition_no: row.partition,
          attempt_id: row.attemptId,
          binding: row.binding,
          installation: row.installation,
        }),
      );
      return true;
    },
  };
}

/** Only an active worker can advertise new writes. Recovery itself never
 * needs this proof, including after an isolated restore or during a drain. */
export function activeMainRecovery(
  pool: Pool,
  authority: MainConnection & { probe(deadline: number): Promise<string> },
) {
  const worker_run = crypto.randomUUID();
  const recovery = mainReconciliation(pool, authority);
  const last = { settle: -Infinity, acknowledge: -Infinity };
  let lag: { publishedAt: number; oldestPreparedAt: number | null; oldestDeliveryAt: number | null } | undefined;

  function observe(task: keyof typeof last) {
    return async (deadline: number) => {
      try {
        const active = await recovery[task](deadline);
        last[task] = performance.now();
        return active;
      } catch (error) {
        last[task] = -Infinity;
        throw error;
      }
    };
  }

  async function withdraw(deadline: number) {
    lag = undefined;
    await withBoundedCommandConnection(pool, deadline, (client) => retire.run(client, { worker_run }));
  }

  return {
    settle: observe('settle'),
    acknowledge: observe('acknowledge'),
    lag: () => lag ?? {},
    async refresh(deadline: number) {
      // A scheduler timer alone is not evidence. Both independent polls must
      // have completed and this worker must reach the private listener.
      const installation = await authority.probe(deadline);
      if (performance.now() - Math.min(last.settle, last.acknowledge) > 5000) {
        await withdraw(deadline);
        return false;
      }
      const row = await withBoundedCommandConnection(pool, deadline, (client) =>
        publish.run(client, { worker_run, installation, binding: authority.recoveryBinding }),
      );
      if (row?.observed_at == null) throw new Error('Missing Main recovery observation');
      lag = {
        publishedAt: Math.floor(row.observed_at * 1000),
        oldestPreparedAt: row.oldest_prepared == null ? null : Math.floor(row.oldest_prepared * 1000),
        oldestDeliveryAt: row.oldest_delivery == null ? null : Math.floor(row.oldest_delivery * 1000),
      };
      return false;
    },
    withdraw,
  };
}
