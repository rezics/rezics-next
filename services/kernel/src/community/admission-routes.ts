import { t } from 'elysia';
import type { createApp } from '../http/route-metadata.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { IDEMPOTENCY_HEADER } from '../http/request.ts';
import { AuthenticationError, idempotencyKeyOf } from './domain-ports.ts';
import type { communityHttp, CommunityRouteDependencies } from './routes.ts';
import {
  admissionPageSchema,
  admissionReceiptSchema,
  manageAdmissionInput,
  ownAdmissionInput,
  ownAdmissionSchema,
} from './admission-contract.ts';
import { listRealmAdmissions, readOwnRealmAdmission } from './admission-read.ts';
import { manageRealmAdmission, respondRealmAdmission } from './admission.ts';

const params = t.Object({ realmId: t.String() }, { additionalProperties: false });
const queueQuery = t.Object(
  { cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })) },
  { additionalProperties: false },
);

/** Joining is available to eligible prospective members, even when the Realm is private.
 * Only the manager routes can see another person's entry. */
export function admissionRoutes(
  app: ReturnType<typeof createApp>,
  dependencies: CommunityRouteDependencies,
  http: typeof communityHttp,
) {
  const { strict, commandHeaders, writeFailures, readFailures, writeRate, writeSecurity, communityProblem } = http;
  const source = () => ({
    pool: dependencies.pool,
    clock: dependencies.clock,
    access: dependencies.access(),
    tokens: dependencies.tokens,
    workClient: dependencies.workClient,
  });
  return app
    .get(
      '/v1/realms/:realmId/admissions/me',
      {
        params,
        response: { 200: strict(ownAdmissionSchema()), ...readFailures(), 403: problemSchema('forbidden') },
        detail: {
          operationId: 'realm.own_admission',
          summary: 'Check your request, invitation and membership',
          description:
            'Use the receiving account. A live invitation can reveal the name of a hidden Realm to that account only. Check member and settlement separately from the decision.',
          'x-exposure': 'public',
          'x-action': 'realm:join',
          'x-private-response': true,
          'x-resource-types': ['community.realm'],
          security: writeSecurity,
        },
      },
      async ({ params: { realmId }, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        try {
          return await admission.run('normal', job, () =>
            readOwnRealmAdmission(source(), actor, realmId, job.deadline),
          );
        } catch (error) {
          return communityProblem(error);
        }
      },
    )
    .post(
      '/v1/realms/:realmId/admissions/me',
      {
        params,
        headers: commandHeaders(),
        body: strict(ownAdmissionInput),
        response: { 200: strict(admissionReceiptSchema), ...writeFailures() },
        detail: {
          operationId: 'realm.respond_admission',
          summary: 'Apply, withdraw a request or respond to your invitation',
          description:
            'Requests last 30 days. Supply the current entry ID to withdraw, accept or decline. A successful acceptance records your decision. Check your membership before opening private content.',
          'x-exposure': 'public',
          'x-action': 'realm:join',
          'x-private-response': true,
          'x-resource-types': ['community.realm'],
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { realmId }, headers, body, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const idempotencyKey = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        try {
          return await admission.run('normal', job, () =>
            respondRealmAdmission(source(), actor, realmId, body, { idempotencyKey, deadline: job.deadline }),
          );
        } catch (error) {
          return communityProblem(error);
        }
      },
    )
    .get(
      '/v1/realms/:realmId/admissions',
      {
        params,
        query: queueQuery,
        response: {
          200: strict(admissionPageSchema()),
          ...readFailures(),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          403: problemSchema('forbidden'),
          409: problemSchema('stale_cursor'),
        },
        detail: {
          operationId: 'realm.admissions',
          summary: 'Review pending requests and invitations',
          description:
            'Managers with current read access can inspect up to 20 entries per page. Follow next even on a short or empty page. Restart from the first page after an access policy change.',
          'x-exposure': 'public',
          'x-action': 'realm:manage',
          'x-private-response': true,
          'x-resource-types': ['community.realm'],
          security: writeSecurity,
        },
      },
      async ({ params: { realmId }, actor, query, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        try {
          return await admission.run('normal', job, () =>
            listRealmAdmissions(source(), actor, realmId, query.cursor, job.deadline),
          );
        } catch (error) {
          return communityProblem(error);
        }
      },
    )
    .post(
      '/v1/realms/:realmId/admissions',
      {
        params,
        headers: commandHeaders(),
        body: strict(manageAdmissionInput),
        response: { 200: strict(admissionReceiptSchema), ...writeFailures() },
        detail: {
          operationId: 'realm.manage_admission',
          summary: 'Approve or reject a request, issue or revoke an invitation',
          description:
            'Use the exact account and entry ID for decisions. An invitation lasts seven days and requires the recipient to accept it. Approval starts membership processing. A decision receipt does not confirm membership.',
          'x-exposure': 'public',
          'x-action': 'realm:manage',
          'x-private-response': true,
          'x-resource-types': ['community.realm'],
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { realmId }, headers, body, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const idempotencyKey = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        try {
          return await admission.run('normal', job, () =>
            manageRealmAdmission(source(), actor, realmId, body, { idempotencyKey, deadline: job.deadline }),
          );
        } catch (error) {
          return communityProblem(error);
        }
      },
    );
}
