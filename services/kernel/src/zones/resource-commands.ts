import { registerTrash, consumeTrash } from '../command/trash.ts';
import { enrollResourceRecordSources } from '../semantic/record-purge-custody.ts';
import { documentFilterValidator, planReads, platformRegistry, validateZoneConfiguration } from '@rezics/composition';
import { eventCriteriaFor, readGameGenreFilter } from '@rezics/filter';
import { parseEventRequest } from '../search/index.ts';
import { admitsGameScopes, gameScopeKind } from './game-scope.ts';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
  type CommandAttempt,
  type CommandOutcome,
  type AuthoritativeTime,
  type CommandTransaction,
  currentCommand,
} from '../command/command.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import { bindCommandHistoryEvidence } from '../history/command-evidence.ts';
import { ProblemError } from '../http/problem-error.ts';
import { requestDigest } from '../http/request.ts';
import type { Access } from '../request/access.ts';
import { zoneCollectionReads } from './collection-port.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { globalContextAnchor } from '../semantic/context.ts';
import { activeRelease, GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import type {
  ZoneConfigureInput,
  ZoneCreateInput,
  ZoneDuplicateInput,
  ZoneHoldInput,
  ZonePublishInput,
  ZonePurgeInput,
  ZoneTakedownInput,
} from './contract.ts';
import { duplicateLayout } from './duplicate-layout.ts';
import { zoneReadable } from './resource-projection.ts';
import { requireZoneAccount, zoneIdentity, zoneOwned } from './resource-reads.ts';
import { zoneImages, type ZonePresentationMediaPort } from './adapters/presentation-media.ts';
import {
  compareAndSetZone,
  hasZoneOwnerRole,
  insertZone,
  lockZoneHead,
  readZoneHead,
  zoneOwnerIsActive,
  type ZoneHead,
} from './resource-store.ts';
import { liveCoverage, withPurgeIntent } from './cleanup-intent.ts';
import { changeTakedown, rebindWithholding, withholdingJson } from './takedown.ts';
import {
  zoneResourceAccess,
  type ZoneAccessHandle,
  type ZoneAccountActor,
  type ZoneActor,
  type ZoneResourceAccessPort,
  type ZoneResourceRuntimeDependencies,
} from './resource-access-port.ts';

export type ZoneMutation = 'configure' | 'publish' | 'delete' | 'restore' | 'takedown' | 'release_takedown';
export type ZonePlatformMutation = 'hold' | 'release_hold' | 'purge';
type ZoneBirthRequest =
  | { kind: 'create'; input: ZoneCreateInput }
  | { kind: 'duplicate'; id: string; expected: string; input: ZoneDuplicateInput };

/** Platform hold/purge enter Access, then bind the operator so History enrollment has evidence. */
function bindZonePlatformHistory(tx: CommandTransaction, actor: ZoneAccountActor): void {
  bindCommandHistoryEvidence(tx, [
    {
      accountRoute: routeOf(actor.accountId)!,
      accountId: actor.accountId,
      roles: ACCOUNT_ROLE_BITS.principal | ACCOUNT_ROLE_BITS.subject,
    },
  ]);
}

export function zoneIfMatch(value: string | undefined): string {
  if (
    !value ||
    !/^"[1-9][0-9]*"$/.test(value) ||
    value.length > 21 ||
    BigInt(value.slice(1, -1)) > 9223372036854775807n
  )
    throw new ProblemError('invalid_request', { errors: [{ pointer: '/headers/if-match', code: 'invalid_format' }] });
  return value.slice(1, -1);
}

type PreparedConfiguration = { releaseDigest: string };
type Prepared = {
  configuration: PreparedConfiguration | undefined;
  failure?: unknown;
  permission?: unknown;
  proof: unknown;
};

export type ZoneCommandDependencies = ZoneResourceRuntimeDependencies & {
  ports?: ZoneResourceAccessPort;
};

function denied(ports: ZoneResourceAccessPort, error: unknown): never {
  if (ports.isGrantDenied(error)) throw new ProblemError('forbidden');
  throw error;
}

function validateConfiguration(
  configuration: ZoneConfigureInput['configuration'],
  release: NonNullable<Awaited<ReturnType<typeof activeRelease>>>,
  options: { duplicate?: boolean; mountCount?: number } = {},
) {
  const violations = validateZoneConfiguration(platformRegistry, configuration, {
    filters: new Set(Object.keys(release.release.filters ?? {})),
    mountCount: options.mountCount ?? 0,
  });
  const validateFilters = documentFilterValidator(platformRegistry, release.release);
  const scoped = violations.length
    ? []
    : configuration.pages.flatMap(({ document }, index) => {
        const pointer = `/pages/${index}/document`;
        const filters = validateFilters(document);
        if (filters.length) return filters.map((error) => ({ ...error, pointer: pointer + error.pointer }));
        const plan = planReads(platformRegistry, document, { subject: null });
        for (const read of Object.values(plan.reads)) {
          if (read.kind !== 'eventTimeline') continue;
          try {
            parseEventRequest(
              { representation: 'events-v1', events: eventCriteriaFor(read.scope, {}) },
              release.release,
            );
          } catch (error) {
            if (
              error instanceof ProblemError &&
              (error.code === 'invalid_request' || error.code === 'unsupported_query')
            )
              return [{ pointer, code: 'invalid' as const }];
            throw error;
          }
        }
        const lists = Object.values(plan.reads).filter((read) => read.kind === 'search' || read.kind === 'members');
        const hasGeo = lists.some((read) => read.kind === 'search' && read.body.geo !== undefined);
        return hasGeo &&
          (lists.length !== 1 ||
            !configuration.scope.length ||
            options.mountCount ||
            configuration.scope.some(gameScopeKind) ||
            lists.some((read) => read.kind === 'search' && readGameGenreFilter(read.body.filter)))
          ? [{ pointer, code: 'invalid' as const }]
          : [];
      });
  const errors = [...violations, ...scoped];
  if (!errors.length && !admitsGameScopes(release.release, configuration.scope))
    errors.push({ pointer: '/scope', code: 'invalid' });
  if (!errors.length) return;
  if (
    options.duplicate &&
    errors.some(({ pointer }) => pointer !== '/primaryLanguage' && !pointer.startsWith('/labels/'))
  )
    throw new ProblemError('conflict');
  throw new ProblemError('invalid_request', {
    errors: errors.map(({ pointer, code }) => ({
      pointer: options.duplicate ? pointer : `/configuration${pointer}`,
      code: code === 'limit' ? 'out_of_range' : 'invalid_format',
    })),
  });
}

/** Native create, configure, publish, delete, restore, takedown and platform lifecycle. Access is the bound port. */
export function createZoneCommands(dependencies: ZoneCommandDependencies, media: ZonePresentationMediaPort) {
  const { pool, access, tokens, clock } = dependencies;
  const ports = dependencies.ports ?? zoneResourceAccess();
  const collections = zoneCollectionReads({ pool, access: access as Access, tokens });

  async function validate(
    actor: ZoneAccountActor,
    body: ZoneConfigureInput,
    deadline: number,
  ): Promise<PreparedConfiguration> {
    const release = await activeRelease(pool);
    if (!release) throw new ProblemError('semantic_not_ready');
    validateConfiguration(body.configuration, release, { mountCount: body.mounts.length });
    // Existing owning read API supplies current Collection state and native Access, with the caller's actor.
    // Each source checkout is released before the Zone command partition is entered. No source facts are cached.
    const sources = [];
    for (const id of body.mounts) sources.push(await collections.readCollection(actor, id, deadline));
    // Re-enter the owning read at the end of admission, after releasing its earlier checkout. A source
    // changed during preparation must be retried rather than admitting a stale reference witness.
    for (const source of sources) {
      const current = await collections.readCollection(actor, source.id, deadline);
      if (current.revision !== source.revision) throw new ProblemError('conflict');
    }
    return { releaseDigest: release.digest };
  }

  /** Fresh source/config admission belongs to the attempt. Defer validation failure until after authorized
   * receipt lookup so exact replay retains its original result across later release/source changes. */
  function prepareConfiguration(
    base: CommandAuthorization,
    actor: ZoneAccountActor,
    body: ZoneConfigureInput | null,
    deadline: number,
    resource: { route: number; id: string },
    action: string,
    fresh: boolean,
  ) {
    const attempts = new WeakMap<AuthoritativeTime, Prepared>();
    const authorization: CommandAuthorization = {
      ...base,
      async prepare(attempt) {
        let configuration: PreparedConfiguration | undefined;
        let failure: unknown;
        if (body) {
          try {
            configuration = await validate(actor, body, deadline);
          } catch (error) {
            failure = error;
          }
        }
        // Composition/source admission can be expensive on a cold process. Mint the native short-lived
        // action proofs last, after every unrelated source checkout has been released.
        const proof = await base.prepare!(attempt);
        const value: Prepared = { proof, configuration, failure };
        if (fresh)
          value.permission = await ports.prepareAction(
            access,
            actor,
            action,
            resource,
            ports.commandAccessContext({ pool, deadline }, attempt),
          );
        attempts.set(attempt.time, value);
        return value;
      },
      async authorize(tx, attempt, evidence) {
        const value = attempts.get(attempt.time);
        if (!value || evidence !== value) throw ports.grantDenied();
        const mode = await base.authorize(tx, attempt, value.proof);
        if (
          fresh &&
          !(await ports.authorizeAction(tx, access, actor, action, resource, value.permission, attempt.time))
        )
          throw ports.grantDenied();
        return mode;
      },
      ...(base.finalize
        ? { finalize: (tx, attempt) => base.finalize!(tx, attempt, attempts.get(attempt.time)?.proof) }
        : {}),
    };
    return {
      authorization,
      prepared(attempt: CommandAttempt) {
        const value = attempts.get(attempt.time);
        if (!value) throw new Error('Missing Zone command attempt');
        if (value.failure) throw value.failure;
        return value.configuration;
      },
    };
  }

  async function create(actor: ZoneActor, input: ZoneCreateInput, key: string, deadline: number) {
    requireZoneAccount(actor);
    if (input.configuration.avatarMediaId || input.configuration.headerArtworkMediaId)
      throw new ProblemError('invalid_request');
    return await birth(actor, { kind: 'create', input }, key, deadline);
  }

  async function duplicate(
    actor: ZoneActor,
    id: string,
    input: ZoneDuplicateInput,
    expected: string,
    key: string,
    deadline: number,
  ) {
    requireZoneAccount(actor);
    return await birth(actor, { kind: 'duplicate', id, expected, input }, key, deadline);
  }

  async function birth(actor: ZoneAccountActor, request: ZoneBirthRequest, key: string, deadline: number) {
    const route = routeOf(actor.accountId)!;
    const partition = partitionOf(route);
    const resource = { route, id: newId(route) };
    const source = request.kind === 'duplicate' ? zoneIdentity(request.id) : null;
    if (source && partitionOf(source.route) !== partition) throw new ProblemError('forbidden');
    let provenance: { transactionId: string; at: string } | null = null;
    const base = ports.parentCreationAuthorization({
      access,
      actor,
      action: 'zone:create',
      parent: globalContextAnchor,
      context: {
        pool,
        deadline,
        resource,
        creation: {
          async validate(tx, target, time) {
            const row = await readZoneHead(tx, target.route, target.id);
            return (
              provenance !== null &&
              row !== null &&
              row.creationTransactionId === provenance.transactionId &&
              new Date(row.createdAt).getTime() === Date.parse(authoritativeTimeValue(time))
            );
          },
        },
      },
    });
    const prepared = prepareConfiguration(
      base,
      actor,
      request.kind === 'create' ? request.input : null,
      deadline,
      source ?? resource,
      source ? 'zone:read' : 'zone:create',
      source !== null,
    );
    const heads = new WeakMap<AuthoritativeTime, ZoneHead>();
    const authorization: CommandAuthorization = source
      ? {
          ...prepared.authorization,
          async authorize(tx, attempt, evidence) {
            const mode = await prepared.authorization.authorize(tx, attempt, evidence);
            const at = authoritativeTimeValue(attempt.time);
            if (!(await hasZoneOwnerRole(tx, source.route, source.id, actor.accountId, at))) throw ports.grantDenied();
            const row = await lockZoneHead(tx, source.route, source.id);
            if (!row || !zoneReadable(row) || !row.mounts || !(await zoneOwnerIsActive(tx, row)))
              throw new ProblemError('not_found');
            heads.set(attempt.time, row);
            return mode;
          },
        }
      : prepared.authorization;
    const digest =
      request.kind === 'create'
        ? requestDigest('zone.create', actor, request.input)
        : requestDigest('zone.duplicate', actor, { id: request.id, expected: request.expected, input: request.input });
    const identity = principalCommandIdentity(actor);
    try {
      return await runCommand(
        pool,
        {
          ...identity,
          partition,
          deadline,
          clock,
          receipt: { kind: 'zone.create', key, digest },
          authorization,
        },
        async (tx, command) => {
          const attempt = currentCommand(tx);
          let input: ZoneCreateInput;
          let releaseDigest: string;
          if (request.kind === 'duplicate') {
            const row = heads.get(attempt.time);
            if (!row) throw new Error('Missing authorized Zone source');
            if (row.revision !== request.expected) throw new ProblemError('precondition_failed');
            const configuration = duplicateLayout(row, request.input);
            const release = await activeRelease(tx);
            if (!release) throw new ProblemError('semantic_not_ready');
            validateConfiguration(configuration, release, { duplicate: true });
            input = { configuration, visibility: 'private', mounts: [] };
            releaseDigest = release.digest;
          } else {
            input = request.input;
            releaseDigest = prepared.prepared(attempt)!.releaseDigest;
          }
          const at = authoritativeTimeValue(command.time);
          provenance = { transactionId: command.transactionId, at };
          const row = await insertZone(tx, {
            ...resource,
            ownerId: actor.accountId,
            visibility: input.visibility,
            configuration: input.configuration,
            mounts: input.mounts,
            releaseDigest,
            at,
            transactionId: command.transactionId,
          });
          await enrollResourceRecordSources(tx, [{ kind: 'zone', zoneId: row.id }], {
            kind: 'zone.create',
            birth: true,
          });
          await ports.initializeResourceGrants(tx, { resource, type: 'semantic.zone', creator: actor.accountId });
          return {
            value: { zone: zoneOwned(row) },
            events: [
              { type: 'com.rezics.zone.created.v1', subject: row.id, data: { id: row.id, revision: row.revision } },
            ],
          };
        },
      );
    } catch (error) {
      denied(ports, error);
    }
  }

  async function mutate(
    actor: ZoneActor,
    id: string,
    operation: ZoneMutation,
    input: ZoneConfigureInput | ZonePublishInput | ZoneTakedownInput | null,
    expected: string,
    key: string,
    deadline: number,
    episode?: string,
  ) {
    requireZoneAccount(actor);
    const resource = zoneIdentity(id);
    // Point Resources omit their type. moderation:takedown is also a Realm action, so unique inference
    // would evaluate Global Context as community.realm and deny a current Context grant. Name the type.
    const platform = operation === 'takedown' || operation === 'release_takedown';
    const action = platform ? 'moderation:takedown' : `zone:${operation}`;
    const context = { pool, deadline, partition: partitionOf(resource.route) };
    const base = platform
      ? ports.resourceAuthorizationPage({
          access,
          actor,
          action,
          anchor: {
            route: 0,
            resourceType: 'semantic.context',
            ids: Object.freeze([GLOBAL_CONTEXT]),
            validate: (client, time) => globalContextAnchor.validate(client, time),
          },
          context,
        })
      : ports.resourceAuthorizationPage({
          access,
          actor,
          action,
          anchor: {
            route: resource.route,
            resourceType: 'semantic.zone',
            ids: Object.freeze([id]),
            async validate(client) {
              const row = await readZoneHead(client, resource.route, id);
              if (!row || row.state === 'purged') throw new ProblemError('not_found');
              return true;
            },
          },
          context,
        });
    const prepared = prepareConfiguration(
      base,
      actor,
      operation === 'configure' ? (input as ZoneConfigureInput) : null,
      deadline,
      platform ? globalContextAnchor.resource : resource,
      action,
      false,
    );
    // Ownership restrictions apply BEFORE receipt lookup, including restore replays.
    const authorization: CommandAuthorization = {
      ...prepared.authorization,
      async authorize(tx, attempt, evidence) {
        const mode = await prepared.authorization.authorize(tx, attempt, evidence);
        if (
          operation === 'restore' &&
          !(await hasZoneOwnerRole(tx, resource.route, id, actor.accountId, authoritativeTimeValue(attempt.time)))
        )
          throw ports.grantDenied();
        return mode;
      },
    };
    try {
      return await runCommand(
        pool,
        {
          ...principalCommandIdentity(actor),
          partition: partitionOf(resource.route),
          deadline,
          clock,
          authorization,
          receipt: {
            kind: `zone.${operation}`,
            key,
            digest: requestDigest(`zone.${operation}`, actor, { id, expected, input }),
          },
        },
        async (tx, command) => {
          const row = await lockZoneHead(tx, resource.route, id);
          if (!row || row.state === 'purged') throw new ProblemError('not_found');
          if (!(await zoneOwnerIsActive(tx, row))) throw new ProblemError('not_found');
          if (row.revision !== expected) throw new ProblemError('precondition_failed');
          if (row.writeFenced || !row.configuration || !row.mounts) throw new ProblemError('conflict');
          const configuration = prepared.prepared(currentCommand(tx));
          const at = authoritativeTimeValue(command.time);
          const next: ZoneHead = { ...row };
          // Every compare-and-set advances the revision by one; withholding decisions record the revision they bind at.
          const nextVersion = String(BigInt(row.revision) + 1n);
          if (operation === 'restore') {
            if (row.state !== 'deleted' || !row.restoreUntil) throw new ProblemError('conflict');
            if (
              !row.ownerId ||
              !(await consumeTrash(tx, {
                route: resource.route,
                ownerId: row.ownerId,
                kind: 'zone',
                id,
                deletionId: episode ?? row.deletionGeneration,
              }))
            )
              throw new ProblemError('conflict');
            next.state = 'active';
            next.deletedAt = null;
            next.restoreUntil = null;
            next.withholding = withPurgeIntent(row, null);
          } else if (platform) {
            // Takedown keeps state, visibility, configuration and the deletion clock; only decisions change.
            next.withholding = withholdingJson(
              changeTakedown(row, (input as ZoneTakedownInput).pointers, operation === 'takedown', nextVersion),
            );
          } else {
            if (row.state !== 'active') throw new ProblemError('not_found');
            if (operation === 'delete') {
              next.state = 'deleted';
              next.deletedAt = at;
              const deadline = await tx.query<{ purge_after: string }>(
                "SELECT ($1::timestamptz + interval '720 hours')::text AS purge_after",
                [at],
              );
              next.restoreUntil = deadline.rows[0]!.purge_after;
            } else if (operation === 'publish') next.visibility = (input as ZonePublishInput).visibility;
            else {
              const { configuration: configured, mounts } = input as ZoneConfigureInput;
              next.configuration = configured;
              next.mounts = mounts;
              next.releaseDigest = configuration!.releaseDigest;
              // Decisions follow their elements; superseded or removed originals stay in restricted custody.
              next.withholding = withholdingJson(rebindWithholding(row, configured, mounts, nextVersion));
            }
          }
          await enrollResourceRecordSources(tx, [{ kind: 'zone', zoneId: id }], { kind: `zone.${operation}` });
          const updated = await compareAndSetZone(tx, row, next, { at, transactionId: command.transactionId });
          if (!updated) throw new ProblemError('precondition_failed');
          if (operation === 'delete') {
            if (!updated.ownerId || !updated.deletionGeneration) throw new ProblemError('conflict');
            await registerTrash(tx, {
              route: resource.route,
              ownerId: updated.ownerId,
              kind: 'zone',
              id,
              deletionId: updated.deletionGeneration,
            });
          }
          if (operation === 'configure') {
            await media.claimZonePresentationMedia(tx, resource, row.configuration, updated.configuration!);
          }
          const event = {
            configure: 'configured',
            publish: 'published',
            delete: 'deleted',
            restore: 'restored',
            takedown: 'taken_down',
            release_takedown: 'takedown_released',
          }[operation];
          return {
            value: { zone: { ...zoneOwned(updated), ...(await zoneImages(media, tx, updated)) } },
            events: [{ type: `com.rezics.zone.${event}.v1`, subject: id, data: { id, revision: updated.revision } }],
          };
        },
      );
    } catch (error) {
      denied(ports, error);
    }
  }

  async function platform(
    actor: ZoneActor,
    id: string,
    operation: 'hold' | 'release_hold',
    input: ZoneHoldInput | Record<string, never>,
    key: string,
    deadline: number,
  ): Promise<CommandOutcome<{ id: string; held: boolean }>>;
  async function platform(
    actor: ZoneActor,
    id: string,
    operation: 'purge',
    input: ZonePurgeInput,
    key: string,
    deadline: number,
  ): Promise<CommandOutcome<{ id: string; state: 'purge_pending' }>>;
  async function platform(
    actor: ZoneActor,
    id: string,
    operation: ZonePlatformMutation,
    input: ZoneHoldInput | ZonePurgeInput | Record<string, never>,
    key: string,
    deadline: number,
    episode?: string,
  ) {
    requireZoneAccount(actor);
    const resource = zoneIdentity(id);
    const authorization = ports.resourceAuthorizationPage({
      access,
      actor,
      action: 'zone:purge',
      anchor: {
        route: 0,
        resourceType: 'semantic.context',
        ids: Object.freeze([GLOBAL_CONTEXT]),
        validate: (client, time) => globalContextAnchor.validate(client, time),
      },
      context: { pool, deadline, partition: partitionOf(resource.route) },
    });
    const kind = operation === 'hold' ? 'zone.hold' : operation === 'release_hold' ? 'zone.release_hold' : 'zone.purge';
    try {
      return await runCommand(
        pool,
        {
          ...principalCommandIdentity(actor),
          partition: partitionOf(resource.route),
          deadline,
          clock,
          authorization,
          receipt: {
            kind,
            key,
            digest: requestDigest(kind, actor, { id, input }),
          },
        },
        async (tx, command) => {
          const row = await lockZoneHead(tx, resource.route, id);
          if (!row || row.state === 'purged') throw new ProblemError('not_found');
          if (!(await zoneOwnerIsActive(tx, row))) throw new ProblemError('not_found');
          bindZonePlatformHistory(tx, actor);
          const at = authoritativeTimeValue(command.time);
          const next: ZoneHead = { ...row };
          if (operation === 'hold') {
            if (row.held) throw new ProblemError('conflict');
            next.held = true;
          } else if (operation === 'release_hold') {
            if (!row.held) throw new ProblemError('conflict');
            next.held = false;
          } else {
            if (row.held) throw new ProblemError('conflict');
            const order = 'order' in input && typeof input.order === 'string' ? input.order : undefined;
            if (row.state === 'active' && !order) throw new ProblemError('invalid_request');
            if (liveCoverage(row).length > 0 && !order) throw new ProblemError('conflict');
            next.withholding = withPurgeIntent(row, {
              branch: order ? 'legal_order' : 'early_privacy',
              ...(order ? { order } : {}),
            });
          }
          await enrollResourceRecordSources(tx, [{ kind: 'zone', zoneId: id }], { kind, events: 1 });
          const updated = await compareAndSetZone(tx, row, next, { at, transactionId: command.transactionId });
          if (!updated) throw new ProblemError('precondition_failed');
          const event =
            operation === 'hold' ? 'held' : operation === 'release_hold' ? 'hold_released' : 'purge_pending';
          return {
            value: operation === 'purge' ? { id, state: 'purge_pending' as const } : { id, held: operation === 'hold' },
            events: [{ type: `com.rezics.zone.${event}.v1`, subject: id, data: { id, revision: updated.revision } }],
          };
        },
      );
    } catch (error) {
      denied(ports, error);
    }
  }
  return { create, duplicate, mutate, platform };
}

export type { ZoneAccessHandle, ZoneAccountActor, ZoneActor };
