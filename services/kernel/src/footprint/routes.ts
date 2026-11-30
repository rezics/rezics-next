import { t } from 'elysia';
import type { Pool } from 'pg';
import { authoritativeTimeValue, noEffect, runCommand, type CommandAuthorization } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { withBoundedReadOnlyTransaction, partitionReadClient } from '../database/pool.ts';
import type { createApp } from '../http/app.ts';
import { customMethod } from '../http/custom-method.ts';
import { idempotencyKeyOf, IDEMPOTENCY_HEADER } from '../http/request.ts';
import { problemSchema, ProblemError } from '../http/problem.ts';
import { defineRateLimit } from '../http/rate-limit.ts';
import { AuthenticationError, type AccessCheck, type AccountActor, type Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { seal, unseal, type KeyRing } from '../tokens/seal.ts';
import type { SteamPlaytimeLookup } from './steam.ts';
import {
  acknowledgement,
  changeEntry,
  closed,
  entry,
  listQuery,
  newEntry,
  providerInput,
  providerPage,
  revision,
  subjectId,
  timeline,
  totals,
  totalsQuery,
} from './contract.ts';
import {
  deleteEntry,
  deleteProvider,
  existingOrigin,
  idsOf,
  insertEntry,
  iso,
  lockOwner,
  normalizeEntry,
  normalizeProvider,
  presentEntry,
  readEntry,
  readProviders,
  readTimeline,
  readTotals,
  replaceEntry,
  requireId,
  roleIds,
  scopeKey,
  upsertProvider,
  type Db,
  type Owner,
} from './store.ts';

type Config = {
  pool: Pool;
  clock: () => Date;
  tokens: KeyRing;
  steamPlaytime?: SteamPlaytimeLookup;
  subjectSummaries(
    actor: Actor,
    deadline: number,
    ids: string[],
  ): Promise<{
    summaries: ReadonlyMap<string, { label: { value: string } | null } | null>;
    verify(): Promise<void>;
  }>;
  canLinkProgress(db: Db, input: Owner & { sessionId: string; targetId: string }): Promise<boolean>;
};
const path = '/v1/footprints';
const detailPath = `${path}/:id`;
const providersPath = '/v1/footprintProviderTotals';
const pageSize = 20;
const nilId = '00000000-0000-0000-0000-000000000000';
const params = t.Object({ id: subjectId }, closed);
const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) });
const idResponse = t.Object({ id: subjectId }, closed);
const readFailures = {
  400: problemSchema('invalid_request', 'invalid_cursor'),
  401: problemSchema('authentication_required', 'invalid_credentials'),
  403: problemSchema('forbidden'),
  404: problemSchema('not_found'),
  503: problemSchema(
    'dependency_unavailable',
    'semantic_not_ready',
    'overloaded',
    'deadline_exceeded',
    'partition_unavailable',
  ),
};
const writeFailures = {
  ...readFailures,
  409: problemSchema('conflict'),
  410: problemSchema('command_result_erased'),
  413: problemSchema('content_too_large'),
  422: problemSchema('idempotency_conflict'),
  429: problemSchema('rate_limited'),
};

function metadata(verb: string, write = false) {
  return {
    operationId: `footprint.${verb}`,
    'x-action': write ? 'footprint:write' : 'footprint:read',
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    'x-exposure': 'public',
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
    ...(write ? { 'x-body-limit': 4096, 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
  };
}

function ownerOf(actor: Actor): Owner & AccountActor {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(actor.accountId);
  if (route === null) throw new ProblemError('forbidden');
  return { ...actor, route };
}

function checkOwner(check: AccessCheck, db: Db) {
  return check(db).then((allowed) => {
    if (!allowed) throw new ProblemError('forbidden');
  });
}

function checkedRead<T>(
  config: Config,
  owner: Owner,
  check: AccessCheck,
  deadline: number,
  action: (db: Db) => Promise<T>,
) {
  return withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
    const client = await partitionReadClient(db, partitionOf(owner.route));
    await checkOwner(check, client);
    return action(client);
  });
}

async function subjects(config: Config, actor: Actor, deadline: number, ids: string[]) {
  const distinct = [...new Set(ids)];
  if (distinct.length === 0) return { visible: new Set<string>(), titles: {}, verify: async () => {} };
  for (const id of distinct) requireId(id);
  const read = await config.subjectSummaries(actor, deadline, distinct);
  const available = [...read.summaries].filter(([, value]) => value !== null);
  return {
    visible: new Set(available.map(([id]) => id)),
    titles: Object.fromEntries(
      available.map(([id, value]) => [id, [...(value?.label?.value ?? '')].slice(0, 240).join('')]),
    ),
    verify: read.verify,
  };
}

function needSubjects(ids: string[], visible: ReadonlySet<string>) {
  if (ids.some((id) => !visible.has(id))) throw new ProblemError('not_found');
}

function cursorOf(config: Config, scope: string, value: string | undefined, fallback: string[]) {
  if (value === undefined) return fallback;
  const decoded = unseal(config.tokens, scope, value);
  if (!Array.isArray(decoded) || decoded.length !== fallback.length || decoded.some((part) => typeof part !== 'string'))
    throw new ProblemError('invalid_cursor');
  return decoded as string[];
}

function command<T>(
  config: Config,
  actor: ReturnType<typeof ownerOf>,
  authorization: CommandAuthorization,
  deadline: number,
  rawKey: string,
  kind: string,
  input: unknown,
  change: (db: Db, now: string) => Promise<{ value: T; id?: string }>,
) {
  const operation = `footprint.${kind}`;
  return runCommand<T>(
    config.pool,
    {
      partition: partitionOf(actor.route),
      clock: config.clock,
      deadline,
      authorization,
      basis: { actorAccountId: actor.accountId, clientId: actor.clientId, requestedBy: actor.requestedBy },
      receipt: {
        actorAccountId: actor.accountId,
        kind: operation,
        key: idempotencyKeyOf(rawKey),
        digest: requestDigest(operation, actor, input),
      },
    },
    async (db, { time }) => {
      await lockOwner(db, actor);
      const result = await change(db, authoritativeTimeValue(time));
      if (!result.id) return noEffect(result.value);
      return {
        value: result.value,
        events: [{ type: 'com.rezics.footprint.changed.v1', subject: actor.accountId, data: { id: result.id } }],
      };
    },
  );
}

async function commandSubjects(config: Config, actor: Actor, deadline: number, ids: string[]) {
  const related = await subjects(config, actor, deadline, ids);
  needSubjects(ids, related.visible);
  await related.verify();
}

function changed<T extends { id: string }>(value: T | undefined) {
  if (!value) throw new ProblemError('conflict');
  return { value, id: value.id };
}

const denied = () => new ProblemError('forbidden');

async function validateProgressLink(
  config: Config,
  db: Db,
  owner: ReturnType<typeof ownerOf>,
  input: { progressSessionId?: string; targetId: string },
) {
  if (!input.progressSessionId) return;
  if (!owner.scopes.includes('progress_session:read')) throw denied();
  if (!(await config.canLinkProgress(db, { ...owner, sessionId: input.progressSessionId, targetId: input.targetId })))
    throw new ProblemError('not_found');
}

export function footprintRoutes(app: ReturnType<typeof createApp>, config: Config) {
  return app
    .get(
      path,
      {
        query: listQuery,
        response: { 200: timeline, ...readFailures },
        detail: metadata('list'),
      },
      async ({ actor, query, set, admission, job, authorize }) => {
        set.headers['cache-control'] = 'private, no-store';
        const owner = ownerOf(actor);
        const check = await authorize({ route: owner.route, id: owner.accountId });
        const from = query.from && iso(query.from);
        const before = query.before && iso(query.before);
        if (from && before && from >= before) throw new ProblemError('invalid_request');
        if (query.progressSessionId && !owner.scopes.includes('progress_session:read')) throw denied();
        const key = scopeKey(query);
        const filterIds = roleIds(query);
        for (const id of filterIds) requireId(id);
        const cursorScope = JSON.stringify(['footprint.list', owner.accountId, key, from, before]);
        const frontier = cursorOf(config, cursorScope, query.cursor, ['infinity', nilId]);
        return admission.run('normal', job, async () => {
          const rows = await checkedRead(config, owner, check, job.deadline, (db) =>
            readTimeline(db, owner, key, from, before, frontier, pageSize + 1),
          );
          const page = rows.slice(0, pageSize);
          const related = await subjects(config, actor, job.deadline, [...filterIds, ...page.flatMap(idsOf)]);
          needSubjects(filterIds, related.visible);
          await related.verify();
          await checkedRead(config, owner, check, job.deadline, async () => {});
          const last = page.at(-1);
          return {
            entries: page.map((row) =>
              presentEntry(row, related.visible, owner.scopes.includes('progress_session:read')),
            ),
            titles: related.titles,
            next: last && rows.length > pageSize ? seal(config.tokens, cursorScope, [last.sort_at, last.id]) : null,
          };
        });
      },
    )
    .get(
      '/v1/footprintTotals',
      {
        query: totalsQuery,
        response: { 200: totals, ...readFailures },
        detail: metadata('totals'),
      },
      async ({ actor, query, set, admission, job, authorize }) => {
        set.headers['cache-control'] = 'private, no-store';
        const owner = ownerOf(actor);
        const check = await authorize({ route: owner.route, id: owner.accountId });
        if (query.progressSessionId && !owner.scopes.includes('progress_session:read')) throw denied();
        return admission.run('normal', job, async () => {
          if (Boolean(query.fromDay) !== Boolean(query.beforeDay)) throw new ProblemError('invalid_request');
          if (query.fromDay && query.beforeDay) {
            const from = iso(`${query.fromDay}T00:00:00Z`);
            const before = iso(`${query.beforeDay}T00:00:00Z`);
            const length = Date.parse(before) - Date.parse(from);
            if (length <= 0 || length > 366 * 86_400_000) throw new ProblemError('invalid_request');
          }
          const summary = await checkedRead(config, owner, check, job.deadline, (db) =>
            readTotals(db, owner, scopeKey(query), query.fromDay, query.beforeDay),
          );
          await commandSubjects(config, actor, job.deadline, roleIds(query));
          await checkedRead(config, owner, check, job.deadline, async () => {});
          return summary;
        });
      },
    )
    .get(
      detailPath,
      {
        params,
        response: {
          200: t.Object({ record: entry, titles: t.Record(subjectId, t.String({ maxLength: 240 })) }, closed),
          ...readFailures,
        },
        detail: metadata('read'),
      },
      async ({ actor, params: { id }, set, admission, job, authorize }) => {
        set.headers['cache-control'] = 'private, no-store';
        const owner = ownerOf(actor);
        const check = await authorize({ route: owner.route, id: owner.accountId });
        return admission.run('normal', job, async () => {
          const [row] = await checkedRead(config, owner, check, job.deadline, (db) => readEntry(db, owner, id));
          if (!row) throw new ProblemError('not_found');
          const related = await subjects(config, actor, job.deadline, idsOf(row));
          await related.verify();
          await checkedRead(config, owner, check, job.deadline, async () => {});
          return {
            record: presentEntry(row, related.visible, owner.scopes.includes('progress_session:read')),
            titles: related.titles,
          };
        });
      },
    )
    .post(
      path,
      {
        headers,
        body: newEntry,
        response: { 201: acknowledgement, ...writeFailures },
        detail: metadata('create', true),
      },
      async ({ actor, body, headers, set, admission, job, authorizeCommand, session }) => {
        set.headers['cache-control'] = 'private, no-store';
        const owner = ownerOf(actor);
        const authorization = await authorizeCommand({ route: owner.route, id: owner.accountId }, denied);
        const input = normalizeEntry(body);
        const outcome = await admission.run('normal', job, async () => {
          await commandSubjects(config, actor, job.deadline, roleIds(input));
          return command(
            config,
            owner,
            authorization,
            job.deadline,
            headers[IDEMPOTENCY_HEADER],
            'create',
            input,
            async (db, now) => {
              if (input.originId) {
                const previous = await existingOrigin(db, owner, input.originId);
                if (previous) return { value: previous };
              }
              await validateProgressLink(config, db, owner, input);
              return changed(await insertEntry(db, owner, newId(owner.route), input, now));
            },
          );
        });
        session.record(outcome);
        set.status = 201;
        return outcome.value;
      },
    )
    .put(
      detailPath,
      {
        headers,
        params,
        body: changeEntry,
        response: { 200: acknowledgement, ...writeFailures },
        detail: metadata('replace', true),
      },
      async ({ actor, body, params: { id }, headers, set, admission, job, authorizeCommand, session }) => {
        set.headers['cache-control'] = 'private, no-store';
        const owner = ownerOf(actor);
        const authorization = await authorizeCommand({ route: owner.route, id: owner.accountId }, denied);
        const { revision, ...values } = body;
        const input = normalizeEntry(values);
        const outcome = await admission.run('normal', job, async () => {
          await commandSubjects(config, actor, job.deadline, roleIds(input));
          return command(
            config,
            owner,
            authorization,
            job.deadline,
            headers[IDEMPOTENCY_HEADER],
            'replace',
            { id, revision, input },
            async (db) => {
              const [stored] = await readEntry(db, owner, id);
              if (!stored) throw new ProblemError('not_found');
              if (stored.measurement === 'process_elapsed' && !input.startedAt)
                throw new ProblemError('invalid_request');
              await validateProgressLink(config, db, owner, input);
              return changed(await replaceEntry(db, owner, id, input, revision));
            },
          );
        });
        session.record(outcome);
        return outcome.value;
      },
    )
    .post(
      customMethod(detailPath, 'retire'),
      {
        headers,
        params,
        body: t.Object({ revision }, closed),
        response: { 200: acknowledgement, ...writeFailures },
        detail: metadata('retire', true),
      },
      async ({ actor, params: { id }, body, headers, set, admission, job, authorizeCommand, session }) => {
        set.headers['cache-control'] = 'private, no-store';
        const owner = ownerOf(actor);
        const authorization = await authorizeCommand({ route: owner.route, id: owner.accountId }, denied);
        const outcome = await admission.run('normal', job, () =>
          command(
            config,
            owner,
            authorization,
            job.deadline,
            headers[IDEMPOTENCY_HEADER],
            'retire',
            { id, ...body },
            async (db) => {
              if (!(await readEntry(db, owner, id)).length) throw new ProblemError('not_found');
              return changed(await deleteEntry(db, owner, id, body.revision));
            },
          ),
        );
        session.record(outcome);
        return outcome.value;
      },
    )
    .get(
      providersPath,
      {
        query: t.Object({ targetId: subjectId, cursor: listQuery.properties.cursor }, closed),
        response: { 200: providerPage, ...readFailures },
        detail: metadata('list_provider_totals'),
      },
      async ({ actor, query, set, admission, job, authorize }) => {
        set.headers['cache-control'] = 'private, no-store';
        const owner = ownerOf(actor);
        const check = await authorize({ route: owner.route, id: owner.accountId });
        requireId(query.targetId);
        const cursorScope = JSON.stringify(['footprint.providers', owner.accountId, query.targetId]);
        const [frontier] = cursorOf(config, cursorScope, query.cursor, [nilId]);
        return admission.run('normal', job, async () => {
          const rows = await checkedRead(config, owner, check, job.deadline, (db) =>
            readProviders(db, owner, query.targetId, frontier!, pageSize + 1),
          );
          await commandSubjects(config, actor, job.deadline, [query.targetId]);
          await checkedRead(config, owner, check, job.deadline, async () => {});
          const observations = rows.slice(0, pageSize);
          const last = observations.at(-1);
          return {
            steamLookup: Boolean(config.steamPlaytime),
            observations,
            next: last && rows.length > pageSize ? seal(config.tokens, cursorScope, [last.id]) : null,
          };
        });
      },
    )
    .post(
      '/v1/footprintSteamPreview',
      {
        body: t.Object(
          {
            targetId: subjectId,
            steamId: t.String({ pattern: '^[1-9][0-9]{16,19}$' }),
            appId: t.String({ pattern: '^[1-9][0-9]{0,9}$' }),
          },
          closed,
        ),
        response: { 200: providerInput, ...writeFailures },
        detail: metadata('preview_steam_total', true),
      },
      async ({ actor, body, set, request, admission, job, authorize }) => {
        set.headers['cache-control'] = 'private, no-store';
        const owner = ownerOf(actor);
        const check = await authorize({ route: owner.route, id: owner.accountId });
        const lookup = config.steamPlaytime;
        if (!lookup) throw new ProblemError('dependency_unavailable');
        return admission.run('normal', job, async () => {
          await checkedRead(config, owner, check, job.deadline, async () => {});
          const target = await subjects(config, actor, job.deadline, [body.targetId]);
          needSubjects([body.targetId], target.visible);
          const durationSeconds = await lookup(body, job.deadline, request.signal);
          await target.verify();
          await checkedRead(config, owner, check, job.deadline, async () => {});
          return {
            targetId: body.targetId,
            provider: 'steam' as const,
            window: 'lifetime' as const,
            sourceAccount: body.steamId,
            externalTitle: body.appId,
            durationSeconds,
            observedAt: config.clock().toISOString(),
          };
        });
      },
    )
    .put(
      providersPath,
      {
        headers,
        body: providerInput,
        response: { 200: idResponse, ...writeFailures },
        detail: metadata('record_provider_total', true),
      },
      async ({ actor, body, headers, set, admission, job, authorizeCommand, session }) => {
        set.headers['cache-control'] = 'private, no-store';
        const owner = ownerOf(actor);
        const authorization = await authorizeCommand({ route: owner.route, id: owner.accountId }, denied);
        const input = normalizeProvider(body);
        const outcome = await admission.run('normal', job, async () => {
          await commandSubjects(config, actor, job.deadline, [input.targetId]);
          return command(
            config,
            owner,
            authorization,
            job.deadline,
            headers[IDEMPOTENCY_HEADER],
            'record_provider_total',
            input,
            async (db) => changed(await upsertProvider(db, owner, newId(owner.route), input)),
          );
        });
        session.record(outcome);
        return outcome.value;
      },
    )
    .delete(
      `${providersPath}/:id`,
      {
        headers,
        params,
        response: { 200: idResponse, ...writeFailures },
        detail: metadata('remove_provider_total', true),
      },
      async ({ actor, params: { id }, headers, set, admission, job, authorizeCommand, session }) => {
        set.headers['cache-control'] = 'private, no-store';
        const owner = ownerOf(actor);
        const authorization = await authorizeCommand({ route: owner.route, id: owner.accountId }, denied);
        const outcome = await admission.run('normal', job, () =>
          command(
            config,
            owner,
            authorization,
            job.deadline,
            headers[IDEMPOTENCY_HEADER],
            'remove_provider_total',
            { id },
            async (db) => {
              const row = await deleteProvider(db, owner, id);
              if (!row) throw new ProblemError('not_found');
              return changed(row);
            },
          ),
        );
        session.record(outcome);
        return outcome.value;
      },
    );
}
