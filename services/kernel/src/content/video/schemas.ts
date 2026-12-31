import type { VideoOperationRequest, VideoOperationResponse } from '@rezics/definitions/video';
import { Type as t, type TSchema } from 'typebox';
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
  const { capabilities, trashed, retired, eligibility, policy, submission, submissionPage, submissionRequests } =
    buildSubmissionSchemas(media);
  const { transportRequests, transportResponses } = buildTransportSchemas(media);

  const videoRequests = {
    ...submissionRequests,
    ...transportRequests,
    ...deliveryRequests,
  } satisfies Record<keyof VideoOperationRequest, TSchema>;

  const videoResponses = {
    capabilities,
    eligibility,
    list: submissionPage,
    read: submission,
    create: submission,
    edit: submission,
    start: submission,
    seal: submission,
    cancel: trashed,
    review: submission,
    publish: submission,
    withdraw: submission,
    appeal: submission,
    trash: trashed,
    retire: retired,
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

  return { videoRequests, videoResponses };
}
