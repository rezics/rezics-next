import { t } from 'elysia';
import type { Pool, PoolClient } from 'pg';
import { readExplicitExposureGrant } from '../access/gates/catalogue.ts';
import { PLATFORM_RESOURCE } from '../access/governance-reach.ts';
import { throwAccessUnavailable } from '../access/unavailable.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import type { Admission, AdmissionYield, JobContext } from '../http/request.ts';
import { AuthenticationError, type AccessCheck, type Actor, type Resource } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import {
  ACHIEVEMENT_PAGE_SIZE,
  ACHIEVEMENT_SOURCES,
  AchievementConflict,
  AchievementNotFound,
  InvalidAchievementActiveWindow,
  MAX_ACHIEVEMENT_REQUIREMENT,
  type AchievementAuthorization,
} from './contract.ts';
import { correctAchievementAward } from './correction.ts';
import {
  compareAchievementDefinitions,
  createAchievementDraft,
  listAchievementDefinitions,
  previewAchievementDefinition,
  publishAchievementDefinition,
  retireAchievementDefinition,
} from './definitions.ts';
import {
  readAchievementNoticeProof,
  readAchievementNotices,
  readAchievementProfile,
  readMemberAchievements,
  setAchievementVisibility,
  type AchievementProfilePublicationReader,
} from './read.ts';

export type AchievementRouteDependencies = {
  pool: Pool;
  node?: string;
  isProfileVisible(client: PoolClient, accountId: string): Promise<boolean>;
  readProfilePublication?: AchievementProfilePublicationReader;
};

type RouteRequest = {
  actor: Actor;
  admission: Admission;
  authorize(resource: Resource, permit?: AdmissionYield): Promise<AccessCheck>;
  job: JobContext;
  set: { headers: Record<string, unknown> };
};
type PointCheck = (check: AchievementAuthorization) => Promise<void>;

type Action = 'account:read' | 'account:update' | 'exposure:manage_read' | 'exposure:open';
function detail(verb: string, action: Action, write = false) {
  const operator = action.startsWith('exposure:');
  return {
    operationId: `achievement.${verb}`,
    'x-action': action,
    'x-exposure': 'gate:achievements',
    'x-private-response': true,
    'x-authority-resource-types': [operator ? 'semantic.context' : 'access.account'],
    ...(operator ? { 'x-authority-resource-id': PLATFORM_RESOURCE.id } : { 'x-account-authority': 'self' }),
    ...(write ? { 'x-body-limit': 4096, 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
    security: [{ bearerAuth: [] }],
  };
}

/** Private trial routes. Holding the trial gate does not authorize platform operations. */
export function achievementRoutes(app: ReturnType<typeof createApp>, deps: AchievementRouteDependencies) {
  const closed = { additionalProperties: false } as const;
  const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', maxLength: 36 });
  const key = t.String({ pattern: '^[a-z][a-z0-9-]{0,47}(?![\\s\\S])' });
  const maximumVersion = 2_147_483_647;
  const version = t.Integer({ minimum: 1, maximum: maximumVersion });
  const queryVersion = t.String({ pattern: '^[1-9][0-9]{0,9}(?![\\s\\S])' });
  const versionKey = { key, version };
  const definitionAfter = t.String({ pattern: '^[a-z][a-z0-9-]{0,47}:[1-9][0-9]{0,9}(?![\\s\\S])' });
  const text = (maxLength: number) => t.String({ minLength: 1, maxLength, pattern: '^[^\\u0000]+$' });
  const title = text(100);
  const description = text(500);
  const count = t.Integer({ minimum: 0, maximum: MAX_ACHIEVEMENT_REQUIREMENT });
  const source = t.Union([t.Literal(ACHIEVEMENT_SOURCES[0]), t.Literal(ACHIEVEMENT_SOURCES[1])]);
  const requirement = t.Object({ source, count, required: count }, closed);
  const requirements = t.Array(requirement, { maxItems: ACHIEVEMENT_SOURCES.length });
  const correctionStatus = t.Union([t.Literal('revoked'), t.Literal('restored')]);
  const timestamp = t.String({ minLength: 1, maxLength: 40 });
  const reason = text(500);
  const display = { key, title, description, earnedAt: timestamp };
  const badge = t.Object(display, closed);
  const proofId = t.String({ pattern: '^[0-9a-f]{64}$', minLength: 64, maxLength: 64 });
  const notice = t.Object({ ...display, id: t.String({ minLength: 1, maxLength: 96 }), version, proofId }, closed);
  const evidence = t.Array(t.Object({ source, reference: id, occurredAt: timestamp }, closed), {
    maxItems: ACHIEVEMENT_SOURCES.length * MAX_ACHIEVEMENT_REQUIREMENT,
  });
  const noticeProof = t.Object({ ...display, version, evidence }, closed);
  const settings = { profile: t.Boolean(), inbox: t.Boolean() };
  const calendarDate = t.String({ minLength: 10, maxLength: 10, pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' });
  const activeWindow = t.Optional(t.Object({ startsOn: calendarDate, endsOn: calendarDate }, closed));
  const definition = {
    ...versionKey,
    title,
    description,
    hidden: t.Boolean(),
    profileEligible: t.Boolean(),
    inboxEligible: t.Boolean(),
    approvedPosts: count,
    adoptedCorrections: count,
    activeWindow,
  };
  const definitionRow = t.Object(
    {
      ...definition,
      state: t.Union([t.Literal('draft'), t.Literal('published'), t.Literal('retired')]),
    },
    closed,
  );
  const memberRow = t.Object(
    {
      ...versionKey,
      title,
      description,
      hidden: t.Boolean(),
      activeWindow,
      requirements,
      canShowProfile: t.Boolean(),
      canShowInbox: t.Boolean(),
      ...settings,
      state: t.Union([t.Literal('in-progress'), t.Literal('earned'), t.Literal('revoked')]),
      earnedAt: t.Optional(timestamp),
      evidence: t.Optional(evidence),
      corrections: t.Optional(
        t.Array(t.Object({ status: correctionStatus, reason, occurredAt: timestamp }, closed), {
          maxItems: ACHIEVEMENT_PAGE_SIZE,
        }),
      ),
    },
    closed,
  );
  const applied = t.Object({ ok: t.Literal(true) }, closed);
  const failures = {
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('account_suspended', 'forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
    413: problemSchema('content_too_large'),
    503: problemSchema('deadline_exceeded', 'dependency_unavailable', 'overloaded', 'partition_unavailable'),
  };

  async function run<T>(
    ctx: RouteRequest,
    resource: 'self' | 'platform',
    work: (accountId: string, authorize: AchievementAuthorization, check: PointCheck) => Promise<T>,
  ): Promise<T> {
    ctx.set.headers['cache-control'] = 'private, no-store';
    const { actor, admission, job } = ctx;
    if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
    const route = routeOf(actor.accountId);
    if (route === null) throw new ProblemError('forbidden');
    try {
      return await admission.run('normal', job, async (permit) => {
        const allowed = await ctx.authorize(
          resource === 'platform' ? PLATFORM_RESOURCE : { route, id: actor.accountId },
          permit,
        );
        const authorize: AchievementAuthorization = async (client) => {
          if (!(await allowed(client))) throw new ProblemError('forbidden');
          if (!(await readExplicitExposureGrant(client, 'achievements', actor.accountId)))
            throw new ProblemError('platform_closed');
        };
        const check: PointCheck = (verify) => withBoundedReadConnection(deps.pool, job.deadline, verify);
        await check(authorize);
        return work(actor.accountId, authorize, check);
      });
    } catch (error) {
      if (error instanceof InvalidAchievementActiveWindow) throw new ProblemError('invalid_request');
      if (error instanceof AchievementNotFound) throw new ProblemError('not_found');
      if (error instanceof AchievementConflict) throw new ProblemError('conflict');
      throwAccessUnavailable(error, job.deadline);
      throw error;
    }
  }

  function read<T>(ctx: RouteRequest, resource: 'self' | 'platform', work: (accountId: string) => Promise<T>) {
    return run(ctx, resource, async (accountId, authorize, check) => {
      const result = await work(accountId);
      await check(authorize);
      return result;
    });
  }

  function write(
    ctx: RouteRequest,
    resource: 'self' | 'platform',
    work: (accountId: string, authorize: AchievementAuthorization) => Promise<unknown>,
  ) {
    return run(ctx, resource, async (accountId, authorize) => {
      await work(accountId, authorize);
      return { ok: true as const };
    });
  }

  return app
    .get(
      '/v1/achievements',
      {
        query: t.Object({ after: t.Optional(key) }, closed),
        response: {
          200: t.Object(
            { rows: t.Array(memberRow, { maxItems: ACHIEVEMENT_PAGE_SIZE }), next: t.Union([key, t.Null()]) },
            closed,
          ),
          ...failures,
        },
        detail: detail('read_member', 'account:read'),
      },
      (ctx) =>
        read(ctx, 'self', (accountId) =>
          readMemberAchievements(deps.pool, accountId, ctx.query.after, ctx.job.deadline),
        ),
    )
    .get(
      '/v1/achievements/profile/:accountId',
      {
        params: t.Object({ accountId: id }, closed),
        response: { 200: t.Array(badge, { maxItems: ACHIEVEMENT_PAGE_SIZE }), ...failures },
        detail: detail('read_profile', 'account:read'),
      },
      (ctx) =>
        run(ctx, 'self', async (_viewer, authorize, check) => {
          const { accountId } = ctx.params;
          const requireProfile: AchievementAuthorization = async (client) => {
            if (!(await deps.isProfileVisible(client, accountId))) throw new ProblemError('not_found');
          };
          await check(requireProfile);
          const badges = await readAchievementProfile(deps.pool, accountId, {
            deadline: ctx.job.deadline,
            readProfilePublication: deps.readProfilePublication,
          });
          await check(async (client) => {
            await authorize(client);
            await requireProfile(client);
          });
          return badges.map(({ key, title, description, earnedAt }) => ({ key, title, description, earnedAt }));
        }),
    )
    .get(
      '/v1/achievements/notices',
      {
        response: { 200: t.Array(notice, { maxItems: ACHIEVEMENT_PAGE_SIZE }), ...failures },
        detail: detail('read_notices', 'account:read'),
      },
      (ctx) => read(ctx, 'self', (accountId) => readAchievementNotices(deps.pool, accountId)),
    )
    .get(
      '/v1/achievements/notices/:key/proof',
      {
        params: t.Object({ key }, closed),
        query: t.Object({ version: queryVersion, proofId }, closed),
        response: { 200: noticeProof, ...failures },
        detail: detail('read_notice_proof', 'account:read'),
      },
      async (ctx) => {
        const result = await read(ctx, 'self', (accountId) => {
          const version = Number(ctx.query.version);
          if (version > maximumVersion) throw new ProblemError('invalid_request');
          return readAchievementNoticeProof(
            deps.pool,
            accountId,
            { key: ctx.params.key, version, proofId: ctx.query.proofId },
            ctx.job.deadline,
          );
        });
        if (!result) throw new ProblemError('not_found');
        return result;
      },
    )
    .post(
      '/v1/achievements/visibility',
      {
        body: t.Object({ key, ...settings }, closed),
        response: { 200: applied, ...failures },
        detail: detail('set_visibility', 'account:update', true),
      },
      (ctx) =>
        write(ctx, 'self', (accountId, authorize) =>
          setAchievementVisibility(deps.pool, accountId, ctx.body, authorize, ctx.job.deadline, deps.node),
        ),
    )
    .get(
      '/v1/platform/achievements',
      {
        query: t.Object({ after: t.Optional(definitionAfter) }, closed),
        response: {
          200: t.Object(
            {
              rows: t.Array(definitionRow, { maxItems: ACHIEVEMENT_PAGE_SIZE }),
              next: t.Union([definitionAfter, t.Null()]),
            },
            closed,
          ),
          ...failures,
        },
        detail: detail('list_definitions', 'exposure:manage_read'),
      },
      (ctx) =>
        read(ctx, 'platform', () => {
          const { after } = ctx.query;
          if (after && Number(after.split(':')[1]) > maximumVersion) throw new ProblemError('invalid_cursor');
          return listAchievementDefinitions(deps.pool, after);
        }),
    )
    .get(
      '/v1/platform/achievements/compare',
      {
        query: t.Object({ key, fromVersion: queryVersion, toVersion: queryVersion }, closed),
        response: { 200: t.Object({ from: definitionRow, to: definitionRow }, closed), ...failures },
        detail: detail('compare_definitions', 'exposure:manage_read'),
      },
      async (ctx) => {
        const result = await read(ctx, 'platform', () => {
          const { key } = ctx.query;
          const fromVersion = Number(ctx.query.fromVersion);
          const toVersion = Number(ctx.query.toVersion);
          if (fromVersion === toVersion || fromVersion > maximumVersion || toVersion > maximumVersion)
            throw new ProblemError('invalid_request');
          return compareAchievementDefinitions(deps.pool, { key, fromVersion, toVersion }, ctx.job.deadline);
        });
        if (!result) throw new ProblemError('not_found');
        return result;
      },
    )
    .post(
      '/v1/platform/achievements/draft',
      {
        body: t.Object(definition, closed),
        response: { 200: applied, ...failures },
        detail: detail('create_draft', 'exposure:open', true),
      },
      (ctx) =>
        write(ctx, 'platform', (_operator, authorize) => {
          const definition = ctx.body;
          if (
            !definition.title.trim() ||
            !definition.description.trim() ||
            definition.approvedPosts + definition.adoptedCorrections === 0 ||
            (definition.hidden && (definition.profileEligible || definition.inboxEligible))
          )
            throw new ProblemError('invalid_request');
          return createAchievementDraft(deps.pool, definition, authorize, ctx.job.deadline);
        }),
    )
    .post(
      '/v1/platform/achievements/preview',
      {
        body: t.Object({ ...versionKey, accountId: id }, closed),
        response: { 200: requirements, ...failures },
        detail: detail('preview', 'exposure:open', true),
      },
      (ctx) => read(ctx, 'platform', () => previewAchievementDefinition(deps.pool, ctx.body, ctx.job.deadline)),
    )
    .post(
      '/v1/platform/achievements/publish',
      {
        body: t.Object(versionKey, closed),
        response: { 200: applied, ...failures },
        detail: detail('publish', 'exposure:open', true),
      },
      (ctx) =>
        write(ctx, 'platform', (_operator, authorize) =>
          publishAchievementDefinition(deps.pool, ctx.body, authorize, ctx.job.deadline),
        ),
    )
    .post(
      '/v1/platform/achievements/retire',
      {
        body: t.Object(versionKey, closed),
        response: { 200: applied, ...failures },
        detail: detail('retire', 'exposure:open', true),
      },
      (ctx) =>
        write(ctx, 'platform', (_operator, authorize) =>
          retireAchievementDefinition(deps.pool, ctx.body, authorize, ctx.job.deadline),
        ),
    )
    .post(
      '/v1/platform/achievements/correct',
      {
        body: t.Object({ key, accountId: id, status: correctionStatus, reason, idempotencyKey: id }, closed),
        response: { 200: applied, ...failures },
        detail: detail('correct', 'exposure:open', true),
      },
      (ctx) =>
        write(ctx, 'platform', (operator, authorize) => {
          if (!ctx.body.reason.trim()) throw new ProblemError('invalid_request');
          return correctAchievementAward(deps.pool, operator, ctx.body, authorize, ctx.job.deadline, deps.node);
        }),
    );
}
