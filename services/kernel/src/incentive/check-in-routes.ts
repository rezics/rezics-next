import { t } from 'elysia';
import type { Pool, PoolClient } from 'pg';
import type { Static } from 'typebox';
import {
  CHECKIN_GLOBAL_XP_GATE,
  CHECKIN_REALM_XP_GATE,
  lockNativeCheckInAccount,
  lockNativeCheckInAdmission,
  readNativeCheckInAdmission,
  type CheckInXpScope,
} from '../access/gates/contribution-admission.ts';
import { readNativeAccountStates } from '../access/account-authority.ts';
import { accessCheck } from '../access/check.ts';
import { throwAccessUnavailable } from '../access/unavailable.ts';
import { realmReadEligibility } from '../community/access-capabilities.ts';
import { readCheckInPublicationTime, readCheckInRealm } from '../community/check-in-publication.ts';
import { allowRealmRead } from '../community/realm-read.ts';
import {
  withBoundedCommandConnection,
  withBoundedReadConnection,
  withBoundedReadOnlyTransaction,
} from '../database/pool.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import { requiresNativeAdmission, type Admission, type AdmissionYield, type JobContext } from '../http/request.ts';
import { CHECK_IN_XP_HISTORY_LIMIT, readCheckInXpHistory } from '../progression/check-in-history.ts';
import { awardCheckInXp, readAwardedCheckInCandidates, readCheckInXp } from '../progression/check-in-xp.ts';
import type { Access, AccessCheck, Actor, Resource } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { routeOf } from '../route/route.ts';
import { GLOBAL_SUBJECT_CONTEXT } from '../semantic/contract/subject-values.ts';
import { checkInScopeId, currentCheckInKey, readCheckIn, recordCheckIn } from './check-in-attendance.ts';
import { readCheckInSubjectEvidence } from './check-in-evidence.ts';

const globalScope = { kind: 'global' } as const;
const realmScope = (realmId: string) => ({ kind: 'realm', realmId }) as const;
const closed = { additionalProperties: false } as const;
const security = [{ bearerAuth: [] }];
const attendance = t.Object({ day: t.String({ format: 'date' }), checkedIn: t.Boolean() }, closed);
const attendanceBody = t.Object({ kind: t.Literal('check-in') }, closed);
const positive = t.Integer({ minimum: 1 });
const xpState = t.Object(
  {
    progress: t.Object(
      {
        version: t.Literal(1),
        totalXp: t.Integer({ minimum: 0 }),
        level: positive,
        nextLevelXp: t.Union([positive, t.Null()]),
      },
      closed,
    ),
    task: t.Object(
      { id: t.Union([t.Literal('catalogue_adoption'), t.Literal('realm_publication')]), completed: t.Boolean() },
      closed,
    ),
  },
  closed,
);
const claimBody = t.Object({ subjectId: t.String({ format: 'uuid' }) }, closed);
const realmParams = t.Object({ realmId: t.String({ format: 'uuid' }) }, closed);
function detail(operationId: string, kind: CheckInXpScope['kind'], xp = false, write = false) {
  return {
    operationId,
    'x-exposure': xp ? `gate:${kind === 'global' ? CHECKIN_GLOBAL_XP_GATE : CHECKIN_REALM_XP_GATE}` : 'public',
    'x-action': 'account:read',
    'x-authority-resource-types': ['access.account'],
    'x-account-authority': 'self',
    [requiresNativeAdmission]: true,
    ...(write ? { 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
    'x-private-response': true,
    security,
  };
}

type Request = {
  actor: Actor;
  admission: Admission;
  authorize(resource: Resource, permit?: AdmissionYield): Promise<AccessCheck>;
  job: JobContext;
};
type Action =
  | { kind: 'read-attendance' }
  | { kind: 'attend' }
  | { kind: 'read-xp' }
  | { kind: 'read-xp-history' }
  | { kind: 'claim'; subjectId: string };

function representedXp(scope: CheckInXpScope, value: Awaited<ReturnType<typeof readCheckInXp>>) {
  return {
    progress: value.progress,
    task: {
      id: scope.kind === 'global' ? ('catalogue_adoption' as const) : ('realm_publication' as const),
      completed: value.completedSubjectId !== null,
    },
  };
}

function routedResource(id: string): Resource {
  const route = routeOf(id);
  if (route === null) throw new ProblemError('forbidden');
  return { id, route };
}

/** The Global and Realm routes have independent native exposure declarations. */
export function checkInRoutes(app: CheckInApp, { pool, access }: { pool: Pool; access(): Access }): CheckInRoutes {
  async function perform(scope: CheckInXpScope, request: Request, action: Action, permit: AdmissionYield) {
    const { actor, job, authorize } = request;
    if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
    if (actor.requestedBy !== null) throw new ProblemError('forbidden');
    const accountId = actor.accountId;
    const account = routedResource(accountId);
    const realm = scope.kind === 'realm' ? routedResource(scope.realmId) : null;
    const xp = action.kind === 'read-xp' || action.kind === 'read-xp-history' || action.kind === 'claim';
    const write = action.kind === 'attend' || action.kind === 'claim';
    try {
      const accountCheck = await authorize(account, permit);
      const realmCheck = realm
        ? await accessCheck(
            access(),
            actor,
            'realm:read',
            { ...realm, eligibility: realmReadEligibility(realm) },
            { pool, deadline: job.deadline },
          )
        : null;
      // Capture the qualifying Context before taking the write locks.
      const boundRealm =
        realm && realmCheck && action.kind === 'claim'
          ? await withBoundedReadConnection(pool, job.deadline, async (client) => {
              if (!(await accountCheck(client)) || !(await allowRealmRead(realmCheck, client)))
                throw new ProblemError('forbidden');
              return readCheckInRealm(client, realm);
            })
          : null;

      const claimContext = realm ? boundRealm?.contextId : GLOBAL_SUBJECT_CONTEXT;

      async function run(client: PoolClient) {
        const admission = { accountId, scope };
        if (action.kind === 'claim' && routeOf(action.subjectId) === null)
          throw new ProblemError('check_in_ineligible');
        const allowed =
          action.kind === 'claim'
            ? await lockNativeCheckInAdmission(client, {
                ...admission,
                sourceIds: claimContext ? [action.subjectId, claimContext] : [],
              })
            : !write || (await lockNativeCheckInAccount(client, admission));
        if (!allowed) throw new ProblemError('forbidden');
        if (!write && xp && !(await readNativeCheckInAdmission(client, admission))) throw new ProblemError('forbidden');
        if (write && realm && !(await readCheckInRealm(client, realm, true))) throw new ProblemError('forbidden');
        if (!(await accountCheck(client)) || (realmCheck && !(await allowRealmRead(realmCheck, client))))
          throw new ProblemError('forbidden');
        if (!write && !xp) {
          const [current] = await readNativeAccountStates(client, [accountId]);
          if (current?.state !== 'active' || current.kind !== 'actor' || current.fenced)
            throw new ProblemError('forbidden');
        }
        if (action.kind === 'read-xp-history') {
          return readCheckInXpHistory(client, { accountId, scopeId: checkInScopeId(scope) });
        }
        const key = await currentCheckInKey(client, accountId, scope);
        if (action.kind === 'attend') return recordCheckIn(client, key);
        if (action.kind === 'read-attendance') return readCheckIn(client, key);

        const existing = await readCheckInXp(client, key);
        if (action.kind === 'read-xp') return representedXp(scope, existing);
        if (existing.completedSubjectId !== null) {
          if (existing.completedSubjectId === action.subjectId) return representedXp(scope, existing);
          throw new ProblemError('check_in_ineligible');
        }
        if (!claimContext || !(await readCheckIn(client, key)).checkedIn) throw new ProblemError('check_in_ineligible');
        let publishedAt: string | null = null;
        if (realm) {
          const current = await readCheckInRealm(client, realm, true);
          if (!current || !boundRealm || current.realmId !== boundRealm.realmId || current.contextId !== claimContext)
            throw new ProblemError('check_in_ineligible');
          publishedAt = await readCheckInPublicationTime(client, {
            route: realm.route,
            realmId: current.realmId,
            subjectId: action.subjectId,
            accountId,
          });
          if (publishedAt === null) throw new ProblemError('check_in_ineligible');
        }
        const observed = await readCheckInSubjectEvidence(client, {
          accountId,
          contextId: claimContext,
          subjectId: action.subjectId,
        });
        // Both source owners return precise UTC timestamps in the same sortable format.
        const qualifying = observed.filter(({ adoptedAt }) => publishedAt === null || adoptedAt <= publishedAt);
        if (qualifying.length === 0) throw new ProblemError('check_in_ineligible');
        const awarded = await readAwardedCheckInCandidates(
          client,
          key,
          action.subjectId,
          qualifying.map(({ candidateId }) => candidateId),
        );
        const evidence = qualifying.find(({ candidateId }) => !awarded.has(candidateId));
        if (evidence) await awardCheckInXp(client, key, evidence, existing.progress.version);
        const result = await readCheckInXp(client, key);
        if (result.completedSubjectId !== action.subjectId) throw new ProblemError('check_in_ineligible');
        return representedXp(scope, result);
      }

      if (!write) return await withBoundedReadOnlyTransaction(pool, job.deadline, run);
      return await withBoundedCommandConnection(pool, job.deadline, async (client) => {
        await client.query('BEGIN');
        try {
          const result = await run(client);
          await client.query('COMMIT');
          return result;
        } catch (error) {
          await client.query('ROLLBACK').catch(() => {});
          throw error;
        }
      });
    } catch (error) {
      throwAccessUnavailable(error, job.deadline);
      throw error;
    }
  }

  function handler<T extends Action>(scope: CheckInXpScope, request: Request, action: T) {
    // perform returns the representation selected by the closed action kind.
    return request.admission.run('normal', request.job, (permit) => perform(scope, request, action, permit)) as Promise<
      CheckInRepresentation<T>
    >;
  }
  const responses = checkInResponses();
  mountGlobalCheckIn(app, handler, responses);
  mountRealmCheckIn(app, handler, responses);
  mountCheckInXpHistory(app, handler, responses);
  return app as unknown as CheckInRoutes;
}

type CheckInApp = ReturnType<typeof createApp>;
type CheckInRoutes = ReturnType<typeof mountGlobalCheckIn> &
  ReturnType<typeof mountRealmCheckIn> &
  ReturnType<typeof mountCheckInXpHistory>;
type CheckInRepresentation<T extends Action> = T['kind'] extends 'read-xp-history'
  ? Static<CheckInResponses['historyResponse'][200]>
  : T['kind'] extends 'read-xp' | 'claim'
    ? Static<typeof xpState>
    : Static<typeof attendance>;
type CheckInHandler = <T extends Action>(
  scope: CheckInXpScope,
  request: Request,
  action: T,
) => Promise<CheckInRepresentation<T>>;

function checkInResponses() {
  const xpHistory = t.Object(
    {
      rows: t.Array(
        t.Union([
          t.Object({ day: t.String({ format: 'date' }), kind: t.Literal('award'), xpDelta: positive }, closed),
          t.Object(
            {
              day: t.String({ format: 'date' }),
              kind: t.Literal('correction'),
              xpDelta: t.Integer({ maximum: -1 }),
              reason: t.Union([t.Literal('source_withdrawn'), t.Literal('eligibility_corrected')]),
            },
            closed,
          ),
        ]),
        { maxItems: CHECK_IN_XP_HISTORY_LIMIT },
      ),
    },
    closed,
  );
  const failure = {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
    404: problemSchema('not_found'),
    503: problemSchema('dependency_unavailable', 'deadline_exceeded', 'overloaded', 'partition_unavailable'),
  };

  const attendanceResponse = { 200: attendance, ...failure };
  const xpResponse = { 200: xpState, ...failure };
  const historyResponse = { 200: xpHistory, ...failure };
  const claimResponse = { ...xpResponse, 422: problemSchema('check_in_ineligible') };
  return { attendanceResponse, xpResponse, historyResponse, claimResponse };
}

type CheckInResponses = ReturnType<typeof checkInResponses>;

function mountGlobalCheckIn(
  app: CheckInApp,
  handler: CheckInHandler,
  { attendanceResponse, xpResponse, claimResponse }: CheckInResponses,
) {
  return app
    .get(
      '/v1/checkIn/global',
      { response: attendanceResponse, detail: detail('check_in.global_read', 'global') },
      (request) => {
        request.set.headers['cache-control'] = 'private, no-store';
        return handler(globalScope, request, { kind: 'read-attendance' });
      },
    )
    .post(
      '/v1/checkIn/global',
      {
        body: attendanceBody,
        response: attendanceResponse,
        detail: detail('check_in.global_attend', 'global', false, true),
      },
      (request) => {
        request.set.headers['cache-control'] = 'private, no-store';
        return handler(globalScope, request, { kind: 'attend' });
      },
    )
    .get(
      '/v1/checkIn/global/xp',
      { response: xpResponse, detail: detail('check_in.global_xp_read', 'global', true) },
      (request) => {
        request.set.headers['cache-control'] = 'private, no-store';
        return handler(globalScope, request, { kind: 'read-xp' });
      },
    )
    .post(
      '/v1/checkIn/global/xp',
      { body: claimBody, response: claimResponse, detail: detail('check_in.global_xp_claim', 'global', true, true) },
      (request) => {
        request.set.headers['cache-control'] = 'private, no-store';
        return handler(globalScope, request, { kind: 'claim', subjectId: request.body.subjectId });
      },
    );
}

function mountRealmCheckIn(
  app: CheckInApp,
  handler: CheckInHandler,
  { attendanceResponse, xpResponse, claimResponse }: CheckInResponses,
) {
  return app
    .get(
      '/v1/checkIn/realms/:realmId',
      { params: realmParams, response: attendanceResponse, detail: detail('check_in.realm_read', 'realm') },
      (request) => {
        request.set.headers['cache-control'] = 'private, no-store';
        return handler(realmScope(request.params.realmId), request, { kind: 'read-attendance' });
      },
    )
    .post(
      '/v1/checkIn/realms/:realmId',
      {
        params: realmParams,
        body: attendanceBody,
        response: attendanceResponse,
        detail: detail('check_in.realm_attend', 'realm', false, true),
      },
      (request) => {
        request.set.headers['cache-control'] = 'private, no-store';
        return handler(realmScope(request.params.realmId), request, { kind: 'attend' });
      },
    )
    .get(
      '/v1/checkIn/realms/:realmId/xp',
      { params: realmParams, response: xpResponse, detail: detail('check_in.realm_xp_read', 'realm', true) },
      (request) => {
        request.set.headers['cache-control'] = 'private, no-store';
        return handler(realmScope(request.params.realmId), request, { kind: 'read-xp' });
      },
    )
    .post(
      '/v1/checkIn/realms/:realmId/xp',
      {
        params: realmParams,
        body: claimBody,
        response: claimResponse,
        detail: detail('check_in.realm_xp_claim', 'realm', true, true),
      },
      (request) => {
        request.set.headers['cache-control'] = 'private, no-store';
        return handler(realmScope(request.params.realmId), request, {
          kind: 'claim',
          subjectId: request.body.subjectId,
        });
      },
    );
}

function mountCheckInXpHistory(app: CheckInApp, handler: CheckInHandler, { historyResponse }: CheckInResponses) {
  return app
    .get(
      '/v1/checkIn/global/xp/history',
      { response: historyResponse, detail: detail('check_in.global_xp_history', 'global', true) },
      (request) => {
        request.set.headers['cache-control'] = 'private, no-store';
        return handler(globalScope, request, { kind: 'read-xp-history' });
      },
    )
    .get(
      '/v1/checkIn/realms/:realmId/xp/history',
      {
        params: realmParams,
        response: historyResponse,
        detail: detail('check_in.realm_xp_history', 'realm', true),
      },
      (request) => {
        request.set.headers['cache-control'] = 'private, no-store';
        return handler(realmScope(request.params.realmId), request, { kind: 'read-xp-history' });
      },
    );
}
