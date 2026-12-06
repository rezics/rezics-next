import { enrollResourceRecordSources } from './record-purge-custody.ts';
import type { Pool } from 'pg';
import {
  authoritativeTimeValue,
  currentCommand,
  runCommand,
  type CommandAuthorization,
  type CommandTransaction,
} from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { readPartition } from '../partition/partition.ts';
import { anchorRoute, newId, partitionOf, routeOf } from '../route/route.ts';
import { itemFacts } from './item.ts';
import insertContext from './create-context.sql';
import contextPublicExists from './context-public-exists.sql';
import contextPublicEvidence from './context-public-evidence.sql';
import readContextStatement from './read-context.sql';
import readGlobalContext from './context-read-global.sql';
import readCommunityContext from './context-read-community.sql';
import readContextCreator from './context-read-creator.sql';
import readContextProjectionDefaults from './context-read-projection-defaults.sql';
import { CONTEXT_GLOBAL_ID } from './context-literals.ts';
import type { ResourceEligibility } from '../access/index.ts';
import {
  contextAccess,
  type ContextAccessPort,
  type ContextAccountActor,
  type ContextParentAnchor,
  type ContextQueryClient,
  type ContextResource,
} from './context-access-port.ts';

export const CREATE_CONTEXT = 'context.create';
export { CONTEXT_GLOBAL_ID };

export const globalContextAnchor: ContextParentAnchor = Object.freeze({
  resource: Object.freeze({ route: 0, id: CONTEXT_GLOBAL_ID }),
  async validate(client, time) {
    authoritativeTimeValue(time);
    const found = await readGlobalContext.run(client, { route: 0, context_id: CONTEXT_GLOBAL_ID });
    return found !== null;
  },
});

/** A server-bound editorial Context anchor. The caller chooses a Context id;
 * this binding fixes its route and verifies the community row on the released
 * authorization connection before Access evaluates the grant at command T.
 */
export function editorialContextAnchor(id: string): ContextParentAnchor {
  if (id === CONTEXT_GLOBAL_ID) return globalContextAnchor;
  const route = routeOf(id);
  if (route === null) throw new RangeError('Context anchor id must carry a route');
  return Object.freeze({
    resource: Object.freeze({ route, id }),
    async validate(client, time) {
      authoritativeTimeValue(time);
      const found = await readCommunityContext.run(client, { route, context_id: id });
      if (found === null) throw new ContextNotFoundError();
      return true;
    },
  });
}

export function contextTarget(routeKey: Uint8Array, accountId: string, idempotencyKey: string): ContextResource {
  const route = anchorRoute(routeKey, `${accountId}\n${CREATE_CONTEXT}\n${idempotencyKey}`);
  return { route, id: newId(route) };
}

export class ContextAccessDeniedError extends Error {
  constructor() {
    super('Context creation is not authorized');
    this.name = 'ContextAccessDeniedError';
  }
}

export class ContextNotFoundError extends Error {
  constructor() {
    super('Context does not exist');
    this.name = 'ContextNotFoundError';
  }
}

export type ContextRecord = {
  id: string;
  kind: 'community' | 'global';
  labels: Record<string, string>;
  settings: { id: string; release: string } | null;
  defaults: Record<string, 'inherit' | 'suppress'>;
};

export async function createContext(
  pool: Pool,
  options: {
    actor: ContextAccountActor;
    target: ContextResource;
    idempotencyKey: string;
    digest: Uint8Array;
    input: unknown;
    settings?: ContextRecord['settings'];
    defaults?: ContextRecord['defaults'];
    authorize?: (client: ContextQueryClient, time?: unknown) => Promise<boolean>;
    authorization?: CommandAuthorization;
    deadline?: number;
    clock?: () => Date;
  },
  accessPort?: ContextAccessPort,
) {
  const { route, id } = options.target;
  if (routeOf(id) !== route) throw new RangeError('Context target id must carry its route');
  const settings = options.settings ?? null;
  const defaults = options.defaults ?? {};
  // itemFacts is the shared validator for subject labels, including language and length limits.
  const labels = contextLabels(id, options.input);
  const command = await runCommand(
    pool,
    {
      partition: partitionOf(route),
      ...(options.deadline === undefined ? {} : { deadline: options.deadline }),
      receipt: {
        actorAccountId: options.actor.accountId,
        kind: CREATE_CONTEXT,
        key: options.idempotencyKey,
        digest: options.digest,
      },
      basis: {
        actorAccountId: options.actor.accountId,
        clientId: options.actor.clientId,
        requestedBy: options.actor.requestedBy,
      },
      authorization: options.authorization ?? {
        action: 'context:create',
        resource: options.target,
        denied: () => new ContextAccessDeniedError(),
        async authorize(tx, attempt) {
          if (!options.authorize || !(await options.authorize(tx, attempt.time))) throw new ContextAccessDeniedError();
          return 'execute';
        },
      },
      clock: options.clock,
    },
    async (tx, { transactionId }) => {
      await insertContext.run(tx, {
        route,
        context_id: id,
        labels,
        settings_id: settings?.id ?? null,
        settings_release: settings?.release ?? null,
        defaults,
        transaction_id: transactionId,
      });
      await enrollResourceRecordSources(tx, [{ kind: 'context', contextId: id }], {
        kind: CREATE_CONTEXT,
        birth: true,
      });
      if (options.authorization)
        await (accessPort ?? contextAccess()).initializeResourceGrants(tx, {
          resource: options.target,
          type: 'semantic.context',
          creator: options.actor.accountId,
        });
      return {
        value: { id, kind: 'community' as const, labels, settings, defaults },
        events: [{ type: 'com.rezics.semantic.context.created.v1', data: { id } }],
      };
    },
  );
  return {
    context: command.value,
    component: { partition: command.partition, epoch: command.epoch, position: command.position },
    replayed: command.replayed,
  };
}

type ContextRow = {
  id: string;
  kind: ContextRecord['kind'];
  labels: Record<string, string>;
  settings_id: string | null;
  settings_release: string | null;
  defaults: Record<string, 'inherit' | 'suppress'>;
  recorded_transaction_id: string | null;
};

async function readContextOnClient(
  client: ContextQueryClient,
  route: number,
  id: string,
  authorize: (client: ContextQueryClient) => Promise<boolean>,
  port: ContextAccessPort,
): Promise<{ context: ContextRecord; component: { partition: number; epoch: number; position: bigint } } | null> {
  const partition = await readPartition(client, partitionOf(route));
  if (!partition) return null;
  const row = (await readContextStatement.run(client, { route, context_id: id })) as ContextRow | undefined;
  if (!row || !(await authorize(client))) return null;
  if (row.kind === 'community') {
    const creator = await readContextCreator.run(client, { route, context_id: id });
    if (!creator?.accountId) return null;
    const account = await port.readAccount(client, routeOf(creator.accountId)!, creator.accountId);
    if (!account || account.state !== 'active' || account.fenced) return null;
  }
  return {
    context: {
      id: row.id,
      kind: row.kind,
      labels: row.labels,
      settings: row.settings_id === null ? null : { id: row.settings_id, release: row.settings_release! },
      defaults: row.defaults,
    },
    component: { partition: partition.partitionNo, epoch: partition.epoch, position: partition.position },
  };
}

export async function readContext(
  pool: Pool,
  id: string,
  authorize: (client: ContextQueryClient) => Promise<boolean>,
  accessPort?: ContextAccessPort,
): Promise<{ context: ContextRecord; component: { partition: number; epoch: number; position: bigint } } | null> {
  const route = routeOf(id);
  if (route === null) return null;
  const port = accessPort ?? contextAccess();
  return port.withReadTransaction(pool, (client) => readContextOnClient(client, route, id, authorize, port));
}

/** Creation-snapshotted defaults on the caller's connection, with the ordinary Context availability rules.
 * Authorization and absent-Context policy remain with the caller. Reuse this snapshot across a mutation's views.
 */
export async function readContextDefaults(client: ContextQueryClient, id: string): Promise<ContextRecord['defaults']> {
  return (await readContextDefaultsSnapshot(client, id)) ?? {};
}

/** Capture registered Context defaults at the writer's authoritative attempt time. */
export async function readRelationProjectionDefaults(
  tx: CommandTransaction,
  route: number,
  subject: string,
  slot: string,
): Promise<Map<string, ContextRecord['defaults']>> {
  const at = authoritativeTimeValue(currentCommand(tx).time);
  const defaults = new Map<string, ContextRecord['defaults']>();
  let after = '00000000-0000-0000-0000-000000000000';
  for (;;) {
    const rows = await nativeSourceQuery(
      tx,
      readContextProjectionDefaults,
      { route, subject_id: subject, slot_id: slot, after, at },
      { name: 'semantic_context_projection_defaults_v2' },
    );
    for (const row of rows)
      defaults.set(row.id, routeOf(row.id) !== null ? ((row.defaults as ContextRecord['defaults'] | null) ?? {}) : {});
    if (rows.length < 64) return defaults;
    after = rows.at(-1)!.id;
  }
}

/** Read the Context defaults without collapsing an unavailable Context into an empty policy. */
export async function readContextDefaultsSnapshot(
  client: ContextQueryClient,
  id: string,
): Promise<ContextRecord['defaults'] | null> {
  if (id === CONTEXT_GLOBAL_ID) return {};
  const route = routeOf(id);
  if (route === null) return null;
  return (await readContextOnClient(client, route, id, async () => true, contextAccess()))?.context.defaults ?? null;
}

export async function contextSnapshot(
  pool: Pool,
  id: string,
  accessPort?: ContextAccessPort,
): Promise<ContextRecord | null> {
  return (await readContext(pool, id, async () => true, accessPort))?.context ?? null;
}

export function contextLabels(id: string, input: unknown): Record<string, string> {
  const labels: Record<string, string> = {};
  const labelInput =
    input !== null && typeof input === 'object' && !Array.isArray(input)
      ? { labels: (input as Record<string, unknown>).labels }
      : input;
  for (const fact of itemFacts(id, labelInput)) {
    if (fact.kind === 'label' && fact.language !== null) labels[fact.language] = fact.body as string;
  }
  return labels;
}

export function publicContextEligibility(
  resource: ContextResource,
  accessPort?: ContextAccessPort,
): ResourceEligibility {
  const port = accessPort ?? contextAccess();
  return port.createPublicEligibility({
    resource,
    action: 'context:read',
    async prepare({ pool, resource: identity }) {
      const row = await contextPublicEvidence.run(pool, { route: identity.route, context_id: identity.id });
      return row ?? null;
    },
    async verify({ client, resource: identity }) {
      const row = await contextPublicExists.run(client, { route: identity.route, context_id: identity.id });
      return row !== null;
    },
  }) as ResourceEligibility;
}
