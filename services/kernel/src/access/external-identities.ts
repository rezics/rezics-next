import { declareCommandHistory } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import type { Pool } from 'pg';
import { authoritativeTimeValue, principalCommandIdentity, runCommand } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import type { Access, AccessClient, Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { accessCheck } from './check.ts';
import { beginTelegramLink, telegramProvider, telegramSource, verifyTelegramLink } from './external-provider.ts';
import { permissionReadClient } from './permission-read-connection.ts';
import { publishingRecipients } from './publishing-read.ts';
import { GrantDeniedError } from './resource-access-errors.ts';
import { resourceAuthorization } from './resource-authorization.ts';
import read from './external-identity-read.sql';
import link from './external-identity-link.sql';
import unlink from './external-identity-unlink.sql';

type Config = { pool: Pool; access(): Access; clock(): Date };
type Context = { actor: Actor; accountId: string; deadline: number };
const directory = { route: 0, provider: 'telegram' };

async function human(client: AccessClient, actor: Actor, accountId: string) {
  if (actor.kind !== 'account' || actor.requestedBy !== null || actor.accountId !== accountId)
    throw new GrantDeniedError();
  await partitionReadClient(client, partitionOf(routeOf(accountId)!));
  const [account] = await publishingRecipients(client, [accountId]);
  if (!account || account.kind !== 'actor' || account.operatorId !== null) throw new GrantDeniedError();
  return actor;
}

function identity(client: AccessClient, accountId: string) {
  return partitionReadClient(client, directory.route).then((home) =>
    nativeSourceQuery(home, read, { ...directory, account_id: accountId }),
  );
}

/** A submission is accepted only at creation by the configured automated actor and operator. */
export async function resolveExternalContributionSource(
  client: AccessClient,
  actor: Actor,
  source: { provider: 'telegram'; userId: string },
) {
  const provider = telegramProvider();
  if (
    !provider ||
    source.provider !== directory.provider ||
    actor.kind !== 'account' ||
    actor.requestedBy !== null ||
    actor.accountId !== provider.actorId
  )
    throw new GrantDeniedError();
  await partitionReadClient(client, partitionOf(routeOf(actor.accountId)!));
  const [publisher] = await publishingRecipients(client, [actor.accountId]);
  if (publisher?.kind !== 'actor' || publisher.operatorId !== provider.operatorId) throw new GrantDeniedError();
  return telegramSource(provider, source.userId);
}

/** Only an active personal claimant can resolve the private key, never an assigned client principal. */
export async function requireLinkedContributionSource(
  client: AccessClient,
  actor: Actor,
  accountId: string,
  linkId: string,
) {
  await human(client, actor, accountId);
  const current = await identity(client, accountId);
  if (!current?.source_id || current.version !== linkId) throw new GrantDeniedError();
  return current.source_id;
}

async function checked(config: Config, ctx: Context, action: 'account:read' | 'account:update') {
  const { actor, accountId, deadline } = ctx;
  const client = permissionReadClient(config.pool, deadline);
  const owner = await human(client, actor, accountId);
  const resource = { id: accountId, route: routeOf(accountId)! };
  const check = await accessCheck(config.access(), actor, action, resource, { pool: config.pool, deadline });
  if (!(await check(client))) throw new GrantDeniedError();
  return { owner, resource, current: await identity(client, accountId) };
}

export async function listExternalIdentities(config: Config, ctx: Context) {
  const { owner, current } = await checked(config, ctx, 'account:read');
  const provider = telegramProvider();
  return {
    telegram:
      current?.source_id && current.linked_at
        ? { linkId: current.version, linkedAt: new Date(current.linked_at).toISOString() }
        : null,
    authorizeUrl:
      provider && !current?.source_id
        ? beginTelegramLink(provider, owner, current?.version ?? null, config.clock())
        : null,
  };
}

export async function changeExternalIdentity(
  config: Config,
  ctx: Context,
  input: { state: string; code: string } | { linkId: string },
  key: string,
) {
  const { accountId, deadline } = ctx;
  const { owner, resource, current } = await checked(config, ctx, 'account:update');
  const previous = current?.version ?? null;
  const provider = telegramProvider();
  let sourceId: string | null = null;
  // Verify outside every transaction. A fresh authorization code is needed after any interrupted exchange.
  if ('code' in input) {
    if (!provider || current?.source_id) throw new GrantDeniedError();
    sourceId = await verifyTelegramLink(provider, owner, previous, input.state, input.code, config.clock(), deadline);
  } else if (input.linkId !== previous || !current?.source_id) throw new GrantDeniedError();
  const kind = sourceId ? 'access.external-identity.link' : 'access.external-identity.unlink';
  const authorization = resourceAuthorization({
    access: config.access(),
    actor: owner,
    action: 'account:update',
    context: { pool: config.pool, deadline, partition: 0 },
    anchor: {
      resource,
      async validate(client) {
        await human(client, owner, accountId);
        return true;
      },
    },
  });
  return runCommand(
    config.pool,
    {
      ...principalCommandIdentity(owner),
      partition: 0,
      deadline,
      clock: config.clock,
      authorization,
      receipt: { kind, key, digest: requestDigest(kind, owner, { accountId, previous, sourceId }) },
    },
    async (tx, command) => {
      await human(tx, owner, accountId);
      const fields = { ...directory, account_id: accountId, version: newId(0) };
      const changed = sourceId
        ? await link.run(tx, { ...fields, previous, source_id: sourceId, at: authoritativeTimeValue(command.time) })
        : await unlink.run(tx, { ...fields, previous: previous! });
      if (!changed || (Array.isArray(changed) && changed.length !== 1)) throw new GrantDeniedError();
      const accounts = [{ accountRoute: resource.route, accountId, roles: ACCOUNT_ROLE_BITS.subject }];
      await declareCommandHistory(tx, kind, {
        response: { artifactType: 'command-receipt/v1', accounts },
        events: [{ artifactType: 'outbox-event/v1', accounts }],
      });
      return {
        value: { linked: !!sourceId },
        events: [{ type: 'com.rezics.access.external-identity.changed.v1', subject: accountId, data: { accountId } }],
      };
    },
  );
}
