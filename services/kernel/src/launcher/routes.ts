import { maxGameSubmissionBytes } from '@rezics/launcher-contract';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { PLATFORM_RESOURCE } from '../access/bootstrap-governance.ts';
import { LAUNCHER_RELEASE_HANDOFF_GATE } from '../access/gates/catalogue.ts';
import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf } from '../http/request.ts';
import { problemSchema, ProblemError } from '../http/problem.ts';
import { routeOf } from '../route/route.ts';
import { AuthenticationError } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import {
  getGameInsights,
  getGameChannel,
  listGameReviews,
  getExtensionStatus,
  listExtensionHistory,
  listExtensionReports,
  getLauncherPackage,
  getLauncherRelease,
  listLauncherPackages,
  listLauncherReleases,
} from './catalogue.ts';
import {
  recordObservation,
  changeGameChannel,
  bindStudioGame,
  submitGame,
  updateStudioMember,
  revokeExtension,
  reportExtension,
  resolveExtensionReport,
  submitExtension,
  publishLauncherRelease,
  withdrawLauncherRelease,
} from './commands.ts';
import {
  gameObservation,
  observationReceipt,
  insightsQuery,
  gameInsights,
  gameChannel,
  channelReference,
  channelChange,
  studioMember,
  studioBinding,
  reviewRecord,
  subjectId,
  cataloguePackage,
  extensionSubmission,
  extensionStatus,
  extensionHistoryEntry,
  reportReference,
  reportRecord,
  reportResolution,
  reasonInput,
  cataloguePage,
  launcherRouteSchemas,
  handoffCreateInput,
  handoffSelection,
  packageId,
  packageQuery,
  releaseQuery,
  releaseReference,
} from './contract.ts';
import { createLauncherHandoff, resolveLauncherHandoff } from './handoff.ts';

const packages = '/v1/launcher/packages';
const packagePath = `${packages}/:packageId`;
const releases = `${packagePath}/releases`;
const release = `${releases}/:releaseId`;

function readDetail(
  verb:
    | 'read_game_channel'
    | 'list_packages'
    | 'read_package'
    | 'list_releases'
    | 'read_release'
    | 'extension_status'
    | 'extension_history',
) {
  return { operationId: `launcher.${verb}`, 'x-action': 'launcher:read', 'x-exposure': 'public', security: [{}] };
}

function ownerDetail(verb: 'submit' | 'report' | 'observe') {
  return {
    operationId: `launcher.${verb}`,
    'x-action': `launcher:${verb}`,
    'x-exposure': 'gate:launcher_distribution',
    'x-authority-anchor': 'own-account',
    // Only an opted-in client with an observed build can initiate a diagnostic.
    'x-authority-resource-types': verb === 'observe' ? [] : ['access.account'],
    'x-private-response': true,
    'x-rate-limit': defineRateLimit({ family: verb === 'submit' ? 'write' : 'report', units: 1 }),
    security: [{ bearerAuth: [] }],
  };
}

function accountResource(id: string) {
  const route = routeOf(id);
  if (route === null) throw new ProblemError('forbidden');
  return { id, route };
}

function writeDetail(verb: 'publish' | 'withdraw' | 'revoke' | 'moderate') {
  return {
    operationId: `launcher.${verb}`,
    'x-action': `launcher:${verb}`,
    'x-exposure': 'gate:launcher_distribution',
    'x-authority-resource-types': ['semantic.context'],
    'x-authority-resource-id': PLATFORM_RESOURCE.id,
    'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
    security: [{ bearerAuth: [] }],
  };
}

export function launcherDistributionRoutes(
  app: ReturnType<typeof createApp>,
  config: { pool: Pool; clock: () => Date; tokens: KeyRing; routeKey: Uint8Array },
) {
  const decision = t.Object({ decisionId: subjectId }, { additionalProperties: false });
  const { gameSubmission, catalogueRelease, publishedRelease, handoffTicket, handoffResolveInput } =
    launcherRouteSchemas();
  const packageParams = t.Object({ packageId }, { additionalProperties: false });
  const failedRead = {
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('invalid_credentials'),
    404: problemSchema('not_found'),
    503: problemSchema('overloaded', 'deadline_exceeded', 'partition_unavailable', 'transaction_retry_exhausted'),
  };
  const failedHandoff = {
    ...failedRead,
    400: problemSchema('invalid_request'),
    413: problemSchema('content_too_large'),
  };
  const handoffDetail = {
    'x-read-only': true,
    'x-action': 'launcher:read',
    'x-private-response': true,
  };
  const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String() });
  const failedWrite = {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
    413: problemSchema('content_too_large'),
    422: problemSchema('idempotency_conflict'),
    503: problemSchema('overloaded', 'deadline_exceeded', 'partition_unavailable', 'transaction_retry_exhausted'),
  };
  const reports = '/v1/launcher/reports';
  return app
    .post(
      '/v1/launcher/studio/observations',
      {
        headers,
        body: gameObservation,
        response: { 200: observationReceipt, ...failedWrite },
        detail: {
          ...ownerDetail('observe'),
          operationId: 'launcher.record_game_observation',
          'x-body-limit': 2048,
        },
      },
      async ({ actor, headers, body, job, session, set, admission, authorizeCommand }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const authorization = await authorizeCommand(
          accountResource(actor.accountId),
          () => new ProblemError('forbidden'),
        );
        const outcome = await admission.run('normal', job, () =>
          recordObservation(config, { actor, deadline: job.deadline, key, authorization }, body),
        );
        session.record(outcome);
        set.status = 200;
        return outcome.value;
      },
    )
    .get(
      '/v1/launcher/studio/insights',
      {
        query: insightsQuery,
        response: {
          200: gameInsights,
          ...failedRead,
          401: problemSchema('authentication_required', 'invalid_credentials'),
          403: problemSchema('forbidden', 'platform_closed'),
        },
        detail: {
          operationId: 'launcher.game_insights',
          'x-action': 'launcher:submit',
          'x-private-response': true,
          'x-authority-anchor': 'own-account',
          'x-authority-resource-types': ['access.account'],
          'x-exposure': 'gate:launcher_distribution',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ actor, query, job, admission, set, authorize }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const check = await authorize(accountResource(actor.accountId));
        return admission.run('normal', job, () => getGameInsights(config, check, actor.accountId, query, job.deadline));
      },
    )
    .post(
      '/v1/launcher/studio/channels',
      {
        headers,
        body: channelChange,
        response: { 200: gameChannel, ...failedWrite },
        detail: {
          ...writeDetail('publish'),
          operationId: 'launcher.change_game_channel',
          'x-private-response': true,
          'x-body-limit': 8192,
        },
      },
      async ({ actor, headers, body, job, session, set, admission, authorizeCommand }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const authorization = await authorizeCommand(PLATFORM_RESOURCE, () => new ProblemError('forbidden'));
        const outcome = await admission.run('normal', job, () =>
          changeGameChannel(config, { actor, deadline: job.deadline, key, authorization }, body),
        );
        session.record(outcome);
        set.status = 200;
        return outcome.value;
      },
    )
    .get(
      `${packagePath}/channels/:channel`,
      {
        params: channelReference,
        response: { 200: gameChannel, ...failedRead },
        detail: readDetail('read_game_channel'),
      },
      async ({ params, job, admission, set }) => {
        set.headers['cache-control'] = 'no-store';
        return admission.run('normal', job, () =>
          getGameChannel(config, params.packageId, params.channel, job.deadline),
        );
      },
    )
    .post(
      '/v1/launcher/studio/members',
      {
        headers,
        body: studioMember,
        response: { 200: decision, ...failedWrite },
        detail: {
          ...writeDetail('publish'),
          operationId: 'launcher.set_studio_member',
          'x-private-response': true,
          'x-body-limit': 4096,
        },
      },
      async ({ actor, headers, body, job, session, set, admission, authorizeCommand }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const authorization = await authorizeCommand(PLATFORM_RESOURCE, () => new ProblemError('forbidden'));
        const outcome = await admission.run('normal', job, () =>
          updateStudioMember(config, { actor, deadline: job.deadline, key, authorization }, body),
        );
        session.record(outcome);
        set.status = 200;
        return outcome.value;
      },
    )
    .post(
      '/v1/launcher/studio/bindings',
      {
        headers,
        body: studioBinding,
        response: { 200: decision, ...failedWrite },
        detail: {
          ...writeDetail('publish'),
          operationId: 'launcher.bind_game',
          'x-private-response': true,
          'x-body-limit': 4096,
        },
      },
      async ({ actor, headers, body, job, session, set, admission, authorizeCommand }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const authorization = await authorizeCommand(PLATFORM_RESOURCE, () => new ProblemError('forbidden'));
        const outcome = await admission.run('normal', job, () =>
          bindStudioGame(config, { actor, deadline: job.deadline, key, authorization }, body),
        );
        session.record(outcome);
        set.status = 200;
        return outcome.value;
      },
    )
    .post(
      '/v1/launcher/studio/submissions',
      {
        headers,
        body: gameSubmission,
        response: { 201: releaseReference, ...failedWrite },
        detail: {
          ...ownerDetail('submit'),
          operationId: 'launcher.submit_game',
          'x-private-response': true,
          'x-body-limit': maxGameSubmissionBytes,
        },
      },
      async ({ actor, headers, body, job, session, set, admission, authorizeCommand }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const authorization = await authorizeCommand(
          accountResource(actor.accountId),
          () => new ProblemError('forbidden'),
        );
        const outcome = await admission.run('normal', job, () =>
          submitGame(config, { actor, deadline: job.deadline, key, authorization }, body),
        );
        session.record(outcome);
        set.status = 201;
        return outcome.value;
      },
    )
    .get(
      `${release}/reviews`,
      {
        params: releaseReference,
        query: releaseQuery,
        response: {
          200: cataloguePage(reviewRecord),
          ...failedRead,
          401: problemSchema('authentication_required', 'invalid_credentials'),
          403: problemSchema('forbidden', 'platform_closed'),
        },
        detail: {
          operationId: 'launcher.list_game_reviews',
          'x-action': 'launcher:publish',
          'x-private-response': true,
          'x-authority-resource-types': ['semantic.context'],
          'x-authority-resource-id': PLATFORM_RESOURCE.id,
          'x-exposure': 'gate:launcher_distribution',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ actor, params, query, job, admission, set, authorize }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const check = await authorize(PLATFORM_RESOURCE);
        return admission.run('normal', job, () =>
          listGameReviews(config, check, params.packageId, params.releaseId, query.cursor, job.deadline),
        );
      },
    )
    .get(
      `${release}/status`,
      {
        params: releaseReference,
        response: { 200: extensionStatus, ...failedRead },
        detail: readDetail('extension_status'),
      },
      async ({ params, job, admission, set }) => {
        set.headers['cache-control'] = 'no-store';
        return admission.run('normal', job, () =>
          getExtensionStatus(config, params.packageId, params.releaseId, job.deadline),
        );
      },
    )
    .get(
      `${packagePath}/history`,
      {
        params: packageParams,
        query: releaseQuery,
        response: { 200: cataloguePage(extensionHistoryEntry), ...failedRead },
        detail: readDetail('extension_history'),
      },
      async ({ params, query, job, admission, set }) => {
        set.headers['cache-control'] = 'no-store';
        return admission.run('normal', job, () =>
          listExtensionHistory(config, params.packageId, query.cursor, job.deadline),
        );
      },
    )
    .post(
      '/v1/launcher/submissions',
      {
        headers,
        body: extensionSubmission,
        response: { 201: releaseReference, ...failedWrite },
        detail: { ...ownerDetail('submit'), 'x-body-limit': 368640 },
      },
      async ({ actor, headers, body, job, session, set, admission, authorizeCommand }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const authorization = await authorizeCommand(
          accountResource(actor.accountId),
          () => new ProblemError('forbidden'),
        );
        const outcome = await admission.run('normal', job, () =>
          submitExtension(config, { actor, deadline: job.deadline, key, authorization }, body),
        );
        session.record(outcome);
        set.status = 201;
        return outcome.value;
      },
    )
    .post(
      customMethod(releases, 'publishExtension'),
      {
        headers,
        params: packageParams,
        body: extensionSubmission,
        response: { 201: catalogueRelease, ...failedWrite },
        detail: { ...writeDetail('publish'), operationId: 'launcher.publish_extension', 'x-body-limit': 368640 },
      },
      async ({ actor, headers, body, params, job, session, set, admission, authorizeCommand }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const authorization = await authorizeCommand(PLATFORM_RESOURCE, () => new ProblemError('forbidden'));
        const outcome = await admission.run('normal', job, () =>
          publishLauncherRelease(config, { actor, deadline: job.deadline, key, authorization }, params.packageId, body),
        );
        session.record(outcome);
        set.status = 201;
        return outcome.value;
      },
    )
    .post(
      customMethod(release, 'revoke'),
      {
        headers,
        params: releaseReference,
        body: reasonInput,
        response: { 200: t.Object({ revoked: t.Literal(true) }, { additionalProperties: false }), ...failedWrite },
        detail: { ...writeDetail('revoke'), 'x-body-limit': 8192 },
      },
      async ({ actor, headers, params, body, job, session, admission, authorizeCommand }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const authorization = await authorizeCommand(PLATFORM_RESOURCE, () => new ProblemError('forbidden'));
        const outcome = await admission.run('normal', job, () =>
          revokeExtension(config, { actor, deadline: job.deadline, key, authorization }, params, body.reason),
        );
        session.record(outcome);
        return outcome.value;
      },
    )
    .post(
      `${release}/reports`,
      {
        headers,
        params: releaseReference,
        body: reasonInput,
        response: { 201: reportReference, ...failedWrite },
        detail: { ...ownerDetail('report'), 'x-body-limit': 8192 },
      },
      async ({ actor, headers, params, body, job, session, set, admission, authorizeCommand }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const authorization = await authorizeCommand(
          accountResource(actor.accountId),
          () => new ProblemError('forbidden'),
        );
        const outcome = await admission.run('normal', job, () =>
          reportExtension(config, { actor, deadline: job.deadline, key, authorization }, params, body.reason),
        );
        session.record(outcome);
        set.status = 201;
        return outcome.value;
      },
    )
    .get(
      reports,
      {
        query: releaseQuery,
        response: {
          200: cataloguePage(reportRecord),
          ...failedRead,
          401: problemSchema('authentication_required', 'invalid_credentials'),
          403: problemSchema('forbidden', 'platform_closed'),
        },
        detail: {
          operationId: 'launcher.list_reports',
          'x-action': 'launcher:moderate',
          'x-private-response': true,
          'x-authority-resource-types': ['semantic.context'],
          'x-authority-resource-id': PLATFORM_RESOURCE.id,
          'x-exposure': 'gate:launcher_distribution',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ actor, query, job, admission, set, authorize }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const check = await authorize(PLATFORM_RESOURCE);
        return admission.run('normal', job, () => listExtensionReports(config, check, query.cursor, job.deadline));
      },
    )
    .post(
      customMethod(`${reports}/:reportId`, 'resolve'),
      {
        headers,
        params: reportReference,
        body: reportResolution,
        response: { 200: reportReference, ...failedWrite },
        detail: { ...writeDetail('moderate'), 'x-private-response': true, 'x-body-limit': 1024 },
      },
      async ({ actor, headers, params, body, job, session, set, admission, authorizeCommand }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const authorization = await authorizeCommand(PLATFORM_RESOURCE, () => new ProblemError('forbidden'));
        const outcome = await admission.run('normal', job, () =>
          resolveExtensionReport(
            config,
            { actor, deadline: job.deadline, key, authorization },
            params.reportId,
            body.decision,
          ),
        );
        session.record(outcome);
        return outcome.value;
      },
    )
    .get(
      packages,
      {
        query: packageQuery,
        response: { 200: cataloguePage(cataloguePackage), ...failedRead },
        detail: readDetail('list_packages'),
      },
      async ({ query, job, admission, set }) => {
        set.headers['cache-control'] = 'no-store';
        return admission.run('normal', job, () => listLauncherPackages(config, query, job.deadline));
      },
    )
    .get(
      packagePath,
      { params: packageParams, response: { 200: cataloguePackage, ...failedRead }, detail: readDetail('read_package') },
      async ({ params, job, admission, set }) => {
        set.headers['cache-control'] = 'no-store';
        return admission.run('normal', job, () => getLauncherPackage(config, params.packageId, job.deadline));
      },
    )
    .get(
      releases,
      {
        params: packageParams,
        query: releaseQuery,
        response: { 200: cataloguePage(catalogueRelease), ...failedRead },
        detail: readDetail('list_releases'),
      },
      async ({ params, query, job, admission, set }) => {
        set.headers['cache-control'] = 'no-store';
        return admission.run('normal', job, () =>
          listLauncherReleases(config, params.packageId, query.cursor, job.deadline),
        );
      },
    )
    .get(
      release,
      {
        params: releaseReference,
        response: { 200: catalogueRelease, ...failedRead },
        detail: readDetail('read_release'),
      },
      async ({ params, job, admission, set }) => {
        set.headers['cache-control'] = 'no-store';
        return admission.run('normal', job, () =>
          getLauncherRelease(config, params.packageId, params.releaseId, job.deadline),
        );
      },
    )
    .post(
      `${release}/handoff`,
      {
        params: releaseReference,
        body: handoffCreateInput,
        response: {
          200: handoffTicket,
          ...failedHandoff,
          401: problemSchema('authentication_required', 'invalid_credentials'),
          403: problemSchema('platform_closed'),
        },
        detail: {
          ...handoffDetail,
          operationId: 'launcher.create_handoff',
          'x-exposure': `gate:${LAUNCHER_RELEASE_HANDOFF_GATE}`,
          'x-body-limit': 1024,
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ actor, params, body, job, admission, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => createLauncherHandoff(config, { ...params, ...body }, job.deadline));
      },
    )
    .post(
      '/v1/launcher/handoff/resolve',
      {
        body: handoffResolveInput,
        response: { 200: handoffSelection, ...failedHandoff },
        detail: {
          ...handoffDetail,
          operationId: 'launcher.resolve_handoff',
          'x-exposure': 'public',
          'x-body-limit': 8192,
          security: [{}],
        },
      },
      ({ body, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return resolveLauncherHandoff(config, body);
      },
    )
    .post(
      releases,
      {
        headers,
        params: packageParams,
        body: publishedRelease,
        response: { 201: catalogueRelease, ...failedWrite },
        // An approved submission adds the reviewed member's submittedBy field.
        detail: { ...writeDetail('publish'), 'x-body-limit': maxGameSubmissionBytes + 1024 },
      },
      async ({ actor, headers, params, body, job, session, set, admission, authorizeCommand }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const authorization = await authorizeCommand(PLATFORM_RESOURCE, () => new ProblemError('forbidden'));
        const context = { actor, deadline: job.deadline, key, authorization };
        const outcome = await admission.run('normal', job, () =>
          publishLauncherRelease(config, context, params.packageId, body),
        );
        session.record(outcome);
        set.status = 201;
        return outcome.value;
      },
    )
    .post(
      customMethod(release, 'withdraw'),
      {
        headers,
        params: releaseReference,
        response: { 200: t.Object({ withdrawn: t.Literal(true) }, { additionalProperties: false }), ...failedWrite },
        detail: writeDetail('withdraw'),
      },
      async ({ actor, headers, params, job, session, admission, authorizeCommand }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const authorization = await authorizeCommand(PLATFORM_RESOURCE, () => new ProblemError('forbidden'));
        const context = { actor, deadline: job.deadline, key, authorization };
        const outcome = await admission.run('normal', job, () => withdrawLauncherRelease(config, context, params));
        session.record(outcome);
        return outcome.value;
      },
    );
}
