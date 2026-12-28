import { GrantDeniedError } from '../access/contract/index.ts';
import {
  authoritativeTimeValue,
  currentCommand,
  type AuthoritativeTime,
  type CommandAttempt,
  type CommandAuthorization,
  type CommandTransaction,
} from '../command/command.ts';
import type { AccessCheck, AccessClient, AccountActor, Actor, Resource } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  accessCheck,
  commandAccessContext,
  createResourceCreationManifest,
  createResourcePublicEligibility,
  initializeResourceGrants,
  parentCreationAuthorization,
  readAccountCommandState,
  resourceAuthorization,
  shareAdmittedAccount,
} from './access-port.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { lockErasureFence } from './erasure-fence.ts';
import type { HostedCommandContext, HostedDependencies } from './hosted-chapters-model.ts';
import birth from './manuscript-authority-birth.sql';
import opening from './manuscript-authority-opening.sql';
import type { ReadContext } from './model.ts';
import { ContentNotFoundError } from './read-errors.ts';

type Dependencies = Pick<HostedDependencies, 'pool' | 'access'>;
type Opening = Awaited<ReturnType<typeof opening.run>>[number];
const type = 'content.manuscript';

function catalogue(id: string): Resource {
  const route = routeOf(id);
  if (route === null) throw new ContentNotFoundError();
  return { route, id };
}

function author(actor: Actor, resource: Resource): AccountActor {
  if (actor.kind !== 'account' || routeOf(actor.accountId) !== resource.route) throw new ContentNotFoundError();
  return actor;
}

async function active(client: AccessClient, route: number, accountId: string, actor?: AccountActor) {
  if (routeOf(accountId) !== route) return false;
  const account = await readAccountCommandState(client, route, accountId);
  return (
    account?.kind === 'actor' &&
    account.state === 'active' &&
    !account.fenced &&
    (!actor || (actor.accountId === accountId && account.minimumAuthnEpoch <= BigInt(actor.authnEpoch)))
  );
}

async function readOpening(client: AccessClient, resource: Resource, publicRead = false) {
  const [row] = await opening.run(client, {
    route: resource.route,
    catalogue_ids: [resource.id],
    public_read: publicRead,
  });
  return row ?? null;
}

function owned(row: Opening | null, actor: AccountActor) {
  return (
    row?.live === true &&
    (row.restriction === null || row.restriction === 'public') &&
    row.author_account_id === actor.accountId
  );
}

/** Viewer advice can inspect only the author's own catalogue IDs, even for a
 * published opening. The caller must still evaluate both owner actions. */
export async function manuscriptActionCandidates(client: AccessClient, actor: Actor, ids: readonly string[]) {
  if (ids.length > 100) throw new RangeError('Too many manuscript references');
  if (actor.kind !== 'account') return [];
  const route = routeOf(actor.accountId);
  if (route === null) return [];
  const catalogue_ids = ids.filter((id) => routeOf(id) === route);
  if (!catalogue_ids.length || !(await active(client, route, actor.accountId, actor))) return [];
  const rows = await opening.run(client, { route, catalogue_ids, public_read: false });
  return rows.filter((row) => owned(row, actor)).map((row) => row.catalogue_id);
}

/** Prepare on the released pool. No public floor is supplied for either private check. */
async function ownerGrants(
  deps: Dependencies,
  actor: AccountActor,
  resource: Resource,
  deadline: number,
  attempt?: CommandAttempt,
): Promise<AccessCheck> {
  const context = { pool: deps.pool, deadline };
  const preparation = attempt ? commandAccessContext(context, attempt) : context;
  const read = await accessCheck(deps.access, actor, 'manuscript:read', resource, preparation);
  const revise = await accessCheck(deps.access, actor, 'manuscript:revise', resource, preparation);
  return async (client) => (await read(client, attempt?.time)) && revise(client, attempt?.time);
}

export async function prepareManuscriptOwner(
  deps: Dependencies,
  catalogueId: string,
  context: ReadContext,
  attempt?: CommandAttempt,
): Promise<AccessCheck> {
  const resource = catalogue(catalogueId);
  if (context.actor.kind !== 'account' || routeOf(context.actor.accountId) !== resource.route) return async () => false;
  const actor = context.actor;
  const check = await ownerGrants(deps, actor, resource, context.deadline, attempt);
  return async (client) =>
    owned(await readOpening(client, resource), actor) &&
    (await active(client, resource.route, actor.accountId, actor)) &&
    check(client);
}

/** The reader must additionally prove exact release membership before disclosing a chapter.
 * Publication loss denies this entire path even when the viewer also has an owner grant. */
export async function prepareManuscriptPublic(
  deps: Dependencies,
  catalogueId: string,
  context: ReadContext,
  attempt?: CommandAttempt,
): Promise<AccessCheck> {
  const resource = catalogue(catalogueId);
  const action = 'manuscript:read';
  const eligibility = createResourcePublicEligibility({
    resource,
    action,
    async prepare() {
      return resource;
    },
    async verify({ client }) {
      const row = await readOpening(client, resource, true);
      if (
        !row?.live ||
        row.visibility !== 'published' ||
        row.restriction !== null ||
        !(await active(client, resource.route, row.author_account_id))
      )
        throw new ContentNotFoundError();
      return true;
    },
  });
  const access = { pool: deps.pool, deadline: context.deadline };
  const check = await accessCheck(
    deps.access,
    context.actor,
    action,
    { ...resource, eligibility },
    attempt ? commandAccessContext(access, attempt) : access,
  );
  return (client) => check(client, attempt?.time);
}

/** Native command proofs bind the principal and admission to each attempt. Repeat the
 * current local grant checks on the writer before the executor can return a receipt. */
function guardCommand(
  deps: Dependencies,
  actor: AccountActor,
  resource: Resource,
  deadline: number,
  base: CommandAuthorization,
): CommandAuthorization {
  const creating = base.action === 'manuscript:create';
  const checks = new WeakMap<CommandAttempt, { create?: AccessCheck; owner: AccessCheck }>();
  return {
    ...base,
    async prepare(attempt) {
      const proof = await base.prepare!(attempt);
      const owner = await ownerGrants(deps, actor, resource, deadline, attempt);
      if (creating) {
        const create = await accessCheck(
          deps.access,
          actor,
          base.action,
          base.resource,
          commandAccessContext({ pool: deps.pool, deadline }, attempt),
        );
        checks.set(attempt, { create, owner });
      } else checks.set(attempt, { owner });
      return proof;
    },
    async authorize(tx, attempt, proof) {
      const current = checks.get(attempt);
      checks.delete(attempt);
      if (!current || (await base.authorize(tx, attempt, proof)) !== 'execute') throw base.denied();
      const context = commandAccessContext({ pool: deps.pool, deadline }, attempt);
      if (!(await shareAdmittedAccount(tx, actor, context)) || (await lockErasureFence(tx, actor.accountId)) !== null)
        throw new ContentNotFoundError();
      if (current.create && !(await current.create(tx, attempt.time))) throw base.denied();
      const row = await readOpening(tx, resource);
      if (creating && row === null) return 'execute';
      if (!owned(row, actor)) throw new ContentNotFoundError();
      if (!(await current.owner(tx))) throw base.denied();
      // The stable, server-derived creation ID can already exist only on retry.
      return creating ? 'receipt-only' : 'execute';
    },
  };
}

export function manuscriptAuthorization(
  deps: ContentCommandDependencies,
  actor: Actor,
  catalogueId: string,
  context: HostedCommandContext,
): CommandAuthorization {
  const resource = catalogue(catalogueId);
  const owner = author(actor, resource);
  const base = resourceAuthorization({
    access: deps.access,
    actor,
    action: 'manuscript:revise',
    anchor: {
      resource,
      async validate(client) {
        if (!owned(await readOpening(client, resource), owner)) throw new ContentNotFoundError();
        return true;
      },
    },
    context: { pool: deps.pool, deadline: context.deadline, partition: partitionOf(resource.route) },
  });
  return guardCommand(deps, owner, resource, context.deadline, base);
}

export function manuscriptCreateAuthorization(
  deps: ContentCommandDependencies,
  actor: Actor,
  catalogueId: string,
  context: HostedCommandContext,
): CommandAuthorization {
  const resource = catalogue(catalogueId);
  const owner = author(actor, resource);
  const creator = owner.accountId;
  const creation = {
    async validate(tx: CommandTransaction, target: Resource, time: AuthoritativeTime) {
      const row = await birth.run(tx, {
        route: target.route,
        catalogue_id: target.id,
        author_id: creator,
        transaction_id: currentCommand(tx).transactionId,
        at: authoritativeTimeValue(time),
      });
      return row?.document_id === target.id;
    },
  };
  const base = parentCreationAuthorization({
    access: deps.access,
    actor,
    action: 'manuscript:create',
    parent: {
      resource: { route: resource.route, id: creator },
      validate: (client) => active(client, resource.route, creator, owner),
    },
    context: {
      pool: deps.pool,
      deadline: context.deadline,
      resource,
      creation,
      manifest: createResourceCreationManifest([{ resource, type, creator, creation }]),
    },
  });
  return guardCommand(deps, owner, resource, context.deadline, base);
}

export async function initializeManuscriptAuthority(
  tx: CommandTransaction,
  actor: Actor,
  catalogueId: string,
  transactionId: string,
  time: AuthoritativeTime,
): Promise<void> {
  const resource = catalogue(catalogueId);
  const creator = author(actor, resource).accountId;
  const command = currentCommand(tx);
  if (
    command.time !== time ||
    command.transactionId !== transactionId ||
    command.authorization?.action !== 'manuscript:create'
  )
    throw new GrantDeniedError();
  await initializeResourceGrants(tx, { resource, creator, type });
}
