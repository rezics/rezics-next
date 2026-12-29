import type { VideoOperationRequest, VideoOperationResponse } from '@rezics/definitions/video';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { Type as t, type TSchema } from 'typebox';
import { problemSchema } from '../../http/problem-schema.ts';
import { memoizedValue } from '../../memoized.ts';
import { buildDeliverySchemas } from './delivery-schema.ts';
import { buildMediaSchemas } from './media-schema.ts';
import { buildSubmissionSchemas } from './submission-schema.ts';
import { buildTransportSchemas } from './transport-schema.ts';

export function videoSchemas() {
  return memoizedValue(videoSchemas, buildVideoSchemas);
}

function buildVideoSchemas() {
  const media = buildMediaSchemas();
  const { appearances, deliveryRequests, master, playback, resolution, summaries } = buildDeliverySchemas(media);
  const { capabilities, erasure, policy, submission, submissionPage, submissionRequests } =
    buildSubmissionSchemas(media);
  const { transportRequests, transportResponses } = buildTransportSchemas(media);

  const videoRequests = {
    ...submissionRequests,
    ...transportRequests,
    ...deliveryRequests,
  } satisfies Record<keyof VideoOperationRequest, TSchema>;

  const videoResponses = {
    capabilities,
    list: submissionPage,
    read: submission,
    create: submission,
    edit: submission,
    start: submission,
    seal: submission,
    cancel: submission,
    review: submission,
    publish: submission,
    withdraw: submission,
    appeal: submission,
    erase: erasure,
    policy,
    restrict: policy,
    moderate: submission,
    ...transportResponses,
    master,
    preview: playback,
    appearances,
    summaries,
    resolve: resolution,
    begin: playback,
  } satisfies Record<keyof VideoOperationResponse, TSchema>;

  const commandHeaders = t.Object(
    { [IDEMPOTENCY_HEADER]: t.String({ description: 'Quoted structured field string of 1 to 255 characters.' }) },
    { additionalProperties: true },
  );
  return { videoRequests, videoResponses, commandHeaders };
}

export function videoFailures() {
  return memoizedValue(videoFailures, () => {
    const unavailable = [
      'overloaded',
      'dependency_unavailable',
      'deadline_exceeded',
      'partition_unavailable',
      'transaction_retry_exhausted',
    ] as const;
    const read = {
      400: problemSchema('invalid_request', 'invalid_cursor'),
      401: problemSchema('authentication_required', 'invalid_credentials'),
      403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
      404: problemSchema('not_found'),
      409: problemSchema('conflict', 'stale_cursor', 'media_unavailable'),
      413: problemSchema('content_too_large'),
      500: problemSchema('internal_error'),
      503: problemSchema(...unavailable),
    };
    const write = {
      ...read,
      400: problemSchema('invalid_request'),
      409: problemSchema('conflict', 'media_unavailable'),
      410: problemSchema('command_result_erased'),
      412: problemSchema('precondition_failed'),
      422: problemSchema('idempotency_conflict', 'too_many_events'),
      429: problemSchema('rate_limited'),
      503: problemSchema(...unavailable, 'rate_limit_unavailable'),
    };
    return { read, write };
  });
}
