import { REALM_CATEGORY_KEYS } from './realm-categories.ts';
import { categoryId } from './realm-category-derivation.ts';
import { realmRecord, voteMap } from './realm-record.ts';
import { RealmInputError, type RealmContinuity } from './contract/index.ts';
export { RealmInputError } from './contract/index.ts';
export {
  readRealm,
  readRealmIdentity,
  readRealmIdentityAt,
  prepareRealmHeadRead,
  readRealmSettingsHead,
  realmReadEligibility,
  allowRealmRead,
  realmViewerActionResource,
} from './realm-read.ts';
import { bindRealmDiscoveryCommand } from './discovery-source.ts';
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import canonicalize from 'canonicalize';
import {
  createResourceCreationManifest,
  initializeResourceGrants,
  createRealmPublicationPolicies,
  parentCreationAuthorization,
  resourceAuthorization,
  accessCommandAttempt,
  permissionEvidenceDeadline,
  platformRootAnchor,
  claimRealmPresentationMedia,
  prepareRealmRulesSelection,
} from './domain-ports.ts';
import { deriveAccess } from '../access/derived-access.ts';
import { GrantDeniedError } from '../access/resource-access-errors.ts';
import { installResourceRoleCatalogue, resourceRoleCatalogue } from '../access/resource-roles.ts';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type AuthoritativeTime,
  type CommandAttempt,
  type CommandAuthorization,
  type CommandTransaction,
} from '../command/command.ts';
import type { Access, AccessContext, Actor, Resource } from '../request/access.ts';
import { anchorRoute, newId, partitionOf, routeOf } from '../route/route.ts';
import { readableRealmContext } from './container-lifecycle.ts';
import { ensureRealmMemberGrant } from './realm-member-grant.ts';
import { realmGovernanceAuthorization } from './realm-governance.ts';
import type { RealmVotes } from './realm-votes.ts';
import { type CommunityAmbient } from './ambient.ts';
import { emptyRealmPresentation, realmPresentation, type RealmPresentation } from './presentation.ts';
import { nextRealmPolicy, type RealmPolicy } from './realm-policy.ts';
import { realmAppIds } from './realm-apps.ts';
import {
  realmReadingSchedule,
  requireReadingScheduleEditions,
  type RealmReadingScheduleEntry,
} from './reading-schedule.ts';
import { readActiveRealmHead } from './active-realm-head.ts';
import insert from './realm-insert.sql';
import append from './realm-revision.sql';
import moveHead from './realm-head.sql';

export type RealmDependencies = Readonly<{ pool: Pool; access: Access; routeKey: Uint8Array; clock: () => Date }>;
export type RealmContext = Readonly<{ idempotencyKey: string; deadline: number }>;
export type RealmInput = Readonly<
  Partial<RealmPolicy> & {
    title: string;
    summary?: string;
    visibility: 'public' | 'protected';
    contextId?: string;
    votes?: RealmVotes;
  }
>;
export type RealmUpdate = Readonly<
  Partial<RealmPolicy> & {
    realmId: string;
    expectedHead: string;
    title?: string;
    summary?: string;
    contextId?: string;
    votes?: RealmVotes;
    presentation?: RealmPresentation;
    readingSchedule?: readonly RealmReadingScheduleEntry[];
    appIds?: readonly string[];
  }
>;
export type Realm = Readonly<
  RealmPolicy & {
    realmId: string;
    address: string | null;
    state: string;
    contextId: string | null;
    headRevisionId: string;
    createdAt: string;
    creator: string | null;
    predecessor: string | null;
    title: string;
    summary: string;
    presentation: RealmPresentation;
    appIds?: readonly string[];
    revisionCreatedAt: string;
    author: string | null;
  }
>;
/** Head read used by HTTP. The scheme and vote weights travel on the same row. */
export type RealmView = Realm &
  RealmContinuity &
  Readonly<{
    votes: RealmVotes;
  }>;
/** Omitted revision votes use this column default, which the inherit trigger copies from the predecessor. */
const inheritedVotes: RealmVotes = Object.freeze({ upvote: 1, downvote: -1 });
export class RealmConflictError extends Error {
  constructor() {
    super('Realm head has changed');
    this.name = 'RealmConflictError';
  }
}
function account(actor: Actor) {
  if (actor.kind !== 'account') throw new GrantDeniedError();
  return actor;
}
function metadata(title: unknown, summary: unknown) {
  if (
    typeof title !== 'string' ||
    [...title].length < 1 ||
    [...title].length > 1024 ||
    typeof summary !== 'string' ||
    [...summary].length > 4096 ||
    title.includes('\0') ||
    summary.includes('\0')
  )
    throw new RealmInputError();
}
function options(
  deps: RealmDependencies,
  actor: Actor,
  route: number,
  kind: string,
  input: unknown,
  context: RealmContext,
) {
  const identity = principalCommandIdentity(account(actor));
  return {
    ...identity,
    partition: partitionOf(route),
    deadline: context.deadline,
    clock: deps.clock,
    receipt: {
      kind,
      key: context.idempotencyKey,
      digest: createHash('sha256')
        .update(canonicalize([identity, kind, input])!)
        .digest(),
    },
  };
}
/** A selection shares the parent or management command's exact attempt and
 * admission evidence. The typed platform parent prepares through preparePage.
 * An omitted selection uses the original authorization without another checkout.
 */
function withContextChoice(deps: RealmDependencies & CommunityAmbient, contextId: string | undefined) {
  const { access, deadlineNow } = deps;
  if (contextId === undefined) return { access, bound: (authorization: CommandAuthorization) => authorization };
  if (routeOf(contextId) === null) throw new RealmInputError();
  const deadlines = new WeakMap<CommandAttempt, number>();
  const prepareAnchors = async (
    actor: Actor,
    context: AccessContext,
    primaryPrepare: () => Promise<unknown> | undefined,
  ) => {
    const attempt = accessCommandAttempt(context);
    if (!attempt) throw new GrantDeniedError();
    const primary = await primaryPrepare();
    const deadline = Math.min(context.deadline, permissionEvidenceDeadline(primary) ?? -Infinity);
    if (!(deadlineNow() < deadline)) throw new GrantDeniedError();
    const choice = await readableRealmContext(deps, actor, contextId, attempt.time, context, deadline);
    if (!choice.allowed) throw new GrantDeniedError();
    deadlines.set(attempt, choice.deadline);
    return primary;
  };
  function requireCurrentChoice(attempt: CommandAttempt) {
    const deadline = deadlines.get(attempt);
    if (deadline === undefined || !(deadlineNow() < deadline)) throw new GrantDeniedError();
  }
  const combined = deriveAccess(access, {
    async prepare(actor, action, resource, context) {
      return prepareAnchors(actor, context, () => access.prepare?.(actor, action, resource, context));
    },
    ...(access.preparePage
      ? {
          async preparePage(actor, action, page, context) {
            return prepareAnchors(actor, context, () => access.preparePage?.(actor, action, page, context));
          },
        }
      : {}),
  });
  const roles = resourceRoleCatalogue(access);
  if (roles) installResourceRoleCatalogue(combined, roles);
  return {
    access: combined,
    bound(authorization: CommandAuthorization): CommandAuthorization {
      return {
        ...authorization,
        async prepare(attempt) {
          const proof = await authorization.prepare!(attempt);
          requireCurrentChoice(attempt);
          return proof;
        },
        async authorize(tx, attempt, proof) {
          requireCurrentChoice(attempt);
          return authorization.authorize(tx, attempt, proof);
        },
      };
    },
  };
}

/** Seed the three identities only on first Context selection, in the Realm command. */
async function createRealmCategories(tx: CommandTransaction, realm: Readonly<{ route: number; id: string }>) {
  const ids = REALM_CATEGORY_KEYS.map((key) => categoryId(realm.id, key, realm.route));
  await tx.query(
    `INSERT INTO community.realm_category (route, category_id, realm_id, category_key)
     SELECT $1, category_id, $2, category_key
     FROM unnest($3::uuid[], $4::text[]) AS categories(category_id, category_key)`,
    [realm.route, realm.id, ids, REALM_CATEGORY_KEYS],
  );
}

export async function createRealm(
  deps: RealmDependencies & CommunityAmbient,
  actor: Actor,
  input: RealmInput,
  context: RealmContext,
) {
  const creator = account(actor).accountId;
  const votes = input.votes === undefined ? undefined : voteMap(input.votes, RealmInputError);
  const body = {
    title: input.title,
    summary: input.summary === undefined ? '' : input.summary,
    ...nextRealmPolicy(input),
    contextId: input.contextId,
    ...(votes === undefined ? {} : { votes }),
  };
  const kind = 'community.realm.create';
  const route = anchorRoute(deps.routeKey, `${creator}\n${kind}\n${context.idempotencyKey}`);
  const resource = { route, id: newId(route) },
    revision = newId(route);
  const inserted = new WeakSet<CommandTransaction>();
  const combined = withContextChoice(deps, body.contextId);
  const contextId = body.contextId === undefined ? null : body.contextId;
  const creation = {
    async validate(tx: CommandTransaction, target: Readonly<Resource>, time: AuthoritativeTime) {
      if (!inserted.has(tx)) return false;
      const row = await readActiveRealmHead(tx, {
        route: target.route,
        id: target.id,
        at: authoritativeTimeValue(time),
      });
      return row?.inserted_here === true && row.creator === creator && row.head_revision_id === revision;
    },
  };
  const authorization = parentCreationAuthorization({
    access: combined.access,
    actor,
    action: 'realm:create',
    parent: platformRootAnchor,
    context: {
      pool: deps.pool,
      deadline: context.deadline,
      resource,
      creation,
      manifest: createResourceCreationManifest([{ resource, type: 'community.realm', creator, creation }]),
    },
  });
  return runCommand(
    deps.pool,
    {
      ...options(deps, actor, route, kind, body, context),
      authorization: combined.bound(authorization),
    },
    async (tx, command) => {
      bindRealmDiscoveryCommand(tx);
      metadata(body.title, body.summary);
      const at = authoritativeTimeValue(command.time);
      const storedVotes = votes ?? inheritedVotes;
      await insert.run(tx, {
        route,
        id: resource.id,
        revision,
        at,
        creator,
        visibility: body.visibility,
        discoverability: body.discoverability,
        join_policy: body.joinPolicy,
        context: contextId,
        votes: storedVotes,
      });
      await append.run(tx, {
        route,
        id: resource.id,
        revision,
        predecessor: null,
        address: null,
        title: body.title,
        summary: body.summary,
        public_description: body.publicDescription,
        visibility: body.visibility,
        discoverability: body.discoverability,
        join_policy: body.joinPolicy,
        context: contextId,
        at,
        author: creator,
        votes: storedVotes,
        presentation: emptyRealmPresentation,
        reading_schedule: null,
        app_ids: [],
      });
      inserted.add(tx);
      await initializeResourceGrants(tx, { resource, type: 'community.realm', creator });
      await createRealmPublicationPolicies(tx, resource, body.title);
      if (contextId !== null) await createRealmCategories(tx, resource);
      return {
        value: { realmId: resource.id, revisionId: revision },
        events: [
          {
            type: 'com.rezics.community.realm.created.v1',
            subject: resource.id,
            data: { realmId: resource.id, revisionId: revision },
          },
        ],
      };
    },
  );
}

export async function updateRealm(
  deps: RealmDependencies & CommunityAmbient,
  actor: Actor,
  input: RealmUpdate,
  context: RealmContext,
) {
  const author = account(actor).accountId;
  let presentation: RealmPresentation | undefined;
  try {
    presentation = input.presentation === undefined ? undefined : realmPresentation(input.presentation);
  } catch {
    throw new RealmInputError();
  }
  const votes = input.votes === undefined ? undefined : voteMap(input.votes, RealmInputError);
  const readingSchedule = input.readingSchedule === undefined ? undefined : realmReadingSchedule(input.readingSchedule);
  const appIds = input.appIds === undefined ? undefined : realmAppIds(input.appIds);
  const body = {
    realmId: input.realmId,
    expectedHead: input.expectedHead,
    title: input.title,
    summary: input.summary,
    visibility: input.visibility,
    discoverability: input.discoverability,
    joinPolicy: input.joinPolicy,
    publicDescription: input.publicDescription,
    contextId: input.contextId,
    ...(votes === undefined ? {} : { votes }),
    ...(presentation === undefined ? {} : { presentation }),
    ...(readingSchedule === undefined ? {} : { readingSchedule }),
    ...(appIds === undefined ? {} : { appIds }),
  };
  const route = routeOf(body.realmId);
  if (route === null) throw new RealmInputError();
  const current = new WeakMap<AuthoritativeTime, RealmView>();
  const combined = withContextChoice(deps, body.contextId);
  const authorization = resourceAuthorization({
    access: combined.access,
    actor,
    action: 'realm:manage',
    anchor: {
      resource: { route, id: body.realmId },
      async validate(client, time) {
        const row = await readActiveRealmHead(client, { route, id: body.realmId, at: authoritativeTimeValue(time) });
        if (!row) return false;
        current.set(time, realmRecord(row));
        return true;
      },
    },
    context: { pool: deps.pool, deadline: context.deadline, partition: partitionOf(route) },
  });
  return runCommand(
    deps.pool,
    {
      ...options(deps, actor, route, 'community.realm.update', body, context),
      authorization: (() => {
        const base = realmGovernanceAuthorization(combined.bound(authorization), { route, id: body.realmId });
        return {
          ...base,
          async prepare(attempt: Parameters<NonNullable<typeof base.prepare>>[0]) {
            const proof = await base.prepare!(attempt);
            if (readingSchedule) await requireReadingScheduleEditions(deps, readingSchedule, context.deadline);
            if (presentation?.rules) {
              try {
                await prepareRealmRulesSelection(deps, actor, body.realmId, presentation.rules, context);
              } catch (error) {
                if (error instanceof TypeError) throw new RealmInputError();
                throw error;
              }
            }
            return proof;
          },
        };
      })(),
    },
    async (tx, command) => {
      bindRealmDiscoveryCommand(tx);
      const previous = current.get(command.time)!;
      if (routeOf(body.expectedHead) !== route) throw new RealmInputError();
      if (previous.headRevisionId !== body.expectedHead) throw new RealmConflictError();
      const title = body.title === undefined ? previous.title : body.title,
        summary = body.summary === undefined ? previous.summary : body.summary;
      const { visibility, discoverability, joinPolicy, publicDescription } = nextRealmPolicy(body, previous);
      const contextId = body.contextId === undefined ? previous.contextId : body.contextId;
      metadata(title, summary);
      const selected = presentation ?? previous.presentation;
      const revision = newId(route);
      // No votes means the column default. The revision trigger then copies the predecessor.
      await append.run(tx, {
        route,
        id: body.realmId,
        revision,
        predecessor: body.expectedHead,
        address: previous.address,
        title,
        summary,
        visibility,
        discoverability,
        join_policy: joinPolicy,
        public_description: publicDescription,
        context: contextId,
        at: authoritativeTimeValue(command.time),
        author,
        votes: votes ?? inheritedVotes,
        presentation: selected,
        reading_schedule: readingSchedule === undefined ? null : JSON.stringify(readingSchedule),
        app_ids: appIds ?? [...(previous.appIds ?? [])],
      });
      if (
        !(await moveHead.run(tx, {
          route,
          id: body.realmId,
          revision,
          expected: body.expectedHead,
          visibility,
          discoverability,
          join_policy: joinPolicy,
          context: contextId,
        }))
      )
        throw new RealmConflictError();
      if (previous.contextId === null && contextId !== null)
        await createRealmCategories(tx, { route, id: body.realmId });
      if (presentation && (presentation.avatarMediaId !== null || presentation.bannerMediaId !== null))
        await claimRealmPresentationMedia(tx, {
          realmId: body.realmId,
          author: actor,
          avatarMediaId: presentation.avatarMediaId,
          bannerMediaId: presentation.bannerMediaId,
        });
      if (visibility === 'protected') await ensureRealmMemberGrant(tx, { realmId: body.realmId });
      return {
        value: { realmId: body.realmId, revisionId: revision },
        events: [
          {
            type: 'com.rezics.community.realm.updated.v1',
            subject: body.realmId,
            data: { realmId: body.realmId, revisionId: revision },
          },
        ],
      };
    },
  );
}

/** The read route's exact identity/head eligibility, batched by supplied full keys. */
