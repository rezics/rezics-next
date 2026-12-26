import { requireLiveJob } from '../http/admission.ts';
import type { createApp } from '../http/route-metadata.ts';
import { customMethod } from '../http/custom-method.ts';
import { problemSchema, ProblemError } from '../http/problem.ts';
import { geoBatchBody, geoBatchResponse, geoQueryBody, geoQueryResponse, validateGeoQuery } from './http-schema.ts';
import type { GeoReader } from './reader.ts';

const queryBodyLimit = 256 * 1024;
const batchBodyLimit = 8 * 1024;

function readDetail(operationId: 'geo.query' | 'geo.batch_get', bodyLimit: number) {
  return {
    operationId,
    'x-action': 'geo:read',
    'x-read-only': true,
    'x-exposure': 'gate:geo_read',
    'x-private-response': true,
    'x-body-limit': bodyLimit,
    security: [{ bearerAuth: [] }],
  };
}

function readFailures() {
  return {
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
    413: problemSchema('content_too_large'),
    503: problemSchema(
      'dependency_unavailable',
      'semantic_not_ready',
      'deadline_exceeded',
      'overloaded',
      'partition_unavailable',
    ),
  };
}

export function geoRoutes(app: ReturnType<typeof createApp>, reader?: GeoReader) {
  function readyReader() {
    if (!reader) throw new ProblemError('dependency_unavailable');
    return reader;
  }

  return app
    .post(
      '/v1/geo/query',
      {
        body: geoQueryBody,
        response: {
          200: geoQueryResponse,
          400: problemSchema('invalid_request', 'invalid_cursor'),
          409: problemSchema('stale_cursor'),
          ...readFailures(),
        },
        detail: readDetail('geo.query', queryBodyLimit),
      },
      async ({ actor, body, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        validateGeoQuery(body);
        return admission.run('normal', job, async () => {
          const page = await readyReader().query(actor, body, job.deadline);
          requireLiveJob(job);
          return page;
        });
      },
    )
    .post(
      customMethod('/v1/geo/locations', 'batchGet'),
      {
        body: geoBatchBody,
        response: {
          200: geoBatchResponse,
          400: problemSchema('invalid_request'),
          ...readFailures(),
        },
        detail: readDetail('geo.batch_get', batchBodyLimit),
      },
      async ({ actor, body, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, async () => {
          const page = await readyReader().batchGet(actor, body, job.deadline);
          requireLiveJob(job);
          return page;
        });
      },
    );
}
