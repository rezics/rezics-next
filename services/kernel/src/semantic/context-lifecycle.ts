import { registerTrash, consumeTrash } from '../command/trash.ts';
import { enrollResourceRecordSources } from './record-purge-custody.ts';
import type { Pool } from 'pg';
import {
  type CommandTransaction,
  principalCommandIdentity,
  authoritativeTimeValue,
  noEffect,
  runCommand,
} from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { ContextNotFoundError } from './context.ts';
import {
  CONTEXT_GLOBAL_ID,
  contextAccess,
  type ContextAccessPort,
  type ContextAccessHandle,
  type ContextAccountActor,
} from './context-access-port.ts';
import { RECORD_DELETED, RECORD_RESTORED } from './events.ts';
import { readSemanticLifecycle } from './lifecycle-state.ts';
import readContext from './lifecycle-read-context.sql';
import writeContext from './context-lifecycle-write.sql';
import readTrashLabel from './trash-context-label.sql';

export function readDeletedContextLabel(tx: CommandTransaction, route: number, id: string, deletionId: string) {
  return readTrashLabel.run(tx, { route, id, episode: deletionId });
}

export class ContextLifecycleConflictError extends Error {
  constructor() {
    super('Context restoration window has ended');
    this.name = 'ContextLifecycleConflictError';
  }
}

/** Lifecycle commands authorize the stable identity, including its tombstone. Normal readers use active anchors. */
export async function changeContextLifecycle(
  pool: Pool,
  options: {
    context: string;
    state: 'active' | 'deleted';
    actor: ContextAccountActor;
    access: ContextAccessHandle;
    idempotencyKey: string;
    digest: Uint8Array;
    deletionId?: string;
    deadline: number;
    clock: () => Date;
  },
  accessPort?: ContextAccessPort,
) {
  const { context, actor, state } = options;
  const route = routeOf(context);
  if (route === null) throw new ContextNotFoundError();
  const port = accessPort ?? contextAccess();
  const resource = { route, id: context };
  const action = state === 'deleted' ? 'context:delete' : 'context:restore';
  const authorization = port.resourceAuthorization({
    access: options.access,
    actor,
    action,
    anchor: {
      resource,
      async validate(client, time) {
        const evidence = await readSemanticLifecycle(client, {
          target: { kind: 'context', context },
          accountId: actor.accountId,
          nativeT: time,
        });
        if (!evidence) throw port.notFound();
        // Direct current owner evidence is an additional prerequisite, never an Access allow decision.
        return context !== CONTEXT_GLOBAL_ID && evidence.owner?.kind === 'owner_grant';
      },
    },
    context: { pool, deadline: options.deadline, partition: partitionOf(route) },
  });
  const command = await runCommand(
    pool,
    {
      partition: partitionOf(route),
      deadline: options.deadline,
      clock: options.clock,
      receipt: { kind: action, key: options.idempotencyKey, digest: options.digest },
      ...principalCommandIdentity(actor),
      authorization,
    },
    async (tx, { time, transactionId }) => {
      const row = await readContext.run(tx, { route, context_id: context });
      if (!row) throw new ContextNotFoundError();
      if (row.kind !== 'community') throw port.lifecycleDenied();
      const value = { id: context, state };
      await enrollResourceRecordSources(tx, [{ kind: 'context', contextId: context }], {
        kind: action,
        events: row.state === state ? 0 : 1,
      });
      if (row.state === state) return noEffect(value);
      const changed = await writeContext.run(tx, {
        route,
        context_id: context,
        state,
        transaction_id: transactionId,
        at: authoritativeTimeValue(time),
      });
      if (!changed) throw new ContextLifecycleConflictError();
      const source = { route, ownerId: actor.accountId, kind: 'context', id: context };
      if (state === 'deleted') await registerTrash(tx, { ...source, deletionId: changed.generation });
      else if (!(await consumeTrash(tx, { ...source, deletionId: options.deletionId ?? changed.generation })))
        throw new ContextLifecycleConflictError();
      return {
        value,
        events: [
          {
            type: state === 'deleted' ? RECORD_DELETED : RECORD_RESTORED,
            subject: context,
            data: { kind: 'context', id: context, version: changed.version },
          },
        ],
      };
    },
  );
  return {
    context: command.value,
    component: { partition: command.partition, epoch: command.epoch, position: command.position },
    replayed: command.replayed,
  };
}
