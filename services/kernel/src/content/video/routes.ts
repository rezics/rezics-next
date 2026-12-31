import {
  VIDEO_TERRITORY_HINT,
  type VideoOperationRequest,
  type VideoOperationResponse,
} from '@rezics/definitions/video';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { AuthenticationError, GrantDeniedError, type AccessActor } from '../../access/contract/index.ts';
import { idempotencyKeyOf } from '../../http/idempotency-key.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { requiresNativeAdmission, type Admission, type JobContext } from '../../http/request.ts';
import { defineRateLimit, type createApp } from '../../http/route-metadata.ts';
import { strictContentSchema } from '../schema-validation.ts';
import type { VideoAuthorityAction } from './authority.ts';
import { runVideoOperation, type VideoDependencies } from './operations.ts';
import { authority, cacheControl, commandHeaders, hostedMediaFailures, success } from '../hosted-media-http.ts';
import { videoSchemas } from './schemas.ts';
import { quotaError } from '../files/objects.ts';
import { VideoObjectConflict, VideoStorageError } from './storage/index.ts';

type Verb = keyof VideoOperationRequest;
type Read =
  | 'capabilities'
  | 'eligibility'
  | 'list'
  | 'read'
  | 'inventory'
  | 'preview'
  | 'master'
  | 'policy'
  | 'appearances'
  | 'summaries'
  | 'resolve'
  | 'begin'
  | 'upload-admission'
  | 'playback-admission';
type Action = VideoAuthorityAction | 'account:read' | 'subject:read';
type RequestContext<K extends Verb> = {
  actor: AccessActor;
  admission: Admission;
  body: VideoOperationRequest[K];
  job: JobContext;
  request: Request;
  set: { headers: Record<string, unknown> };
};

function detail(verb: Verb, action: Action, summary: string) {
  return {
    operationId: 'video.' + verb.replace('-', '_'),
    summary,
    'x-action': action,
    ...authority(action),
    'x-private-response': true,
    'x-body-limit': 128 * 1024,
    [requiresNativeAdmission]: true,
  };
}

function failure(error: unknown): never {
  if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
  if (error instanceof VideoObjectConflict) throw new ProblemError('conflict');
  if (error instanceof VideoStorageError)
    throw new ProblemError('dependency_unavailable', { headers: { 'retry-after': '1' } });
  quotaError(error);
}

export function videoRoutes(app: ReturnType<typeof createApp>, deps: VideoDependencies) {
  const { videoRequests, videoResponses } = videoSchemas();
  const failures = hostedMediaFailures();

  function handle<K extends Verb>(verb: K, action: Action, write: boolean) {
    return async ({
      actor,
      admission,
      body,
      job,
      request,
      set,
    }: RequestContext<K>): Promise<VideoOperationResponse[K]> => {
      set.headers['cache-control'] = cacheControl;
      if (actor.kind !== 'account' && verb !== 'resolve' && verb !== 'appearances')
        throw new AuthenticationError(401, 'Bearer');
      if (action === 'account:read' && (actor.kind !== 'account' || !actor.scopes.includes(action)))
        throw new ProblemError('forbidden');
      const options = {
        deadline: job.deadline,
        ...(write ? { idempotencyKey: idempotencyKeyOf(request.headers.get(IDEMPOTENCY_HEADER)) } : {}),
      };
      try {
        const country = request.headers.get(VIDEO_TERRITORY_HINT);
        const scoped = { ...deps, territoryHint: country && /^[A-Z]{2}$/.test(country) ? country : null };
        return await admission.run('normal', job, () => runVideoOperation(scoped, actor, verb, body, options));
      } catch (error) {
        return failure(error);
      }
    };
  }

  // Keep the literal path and both native schema types together in the generated client.
  function read<K extends Read>(verb: K, action: Action, summary: string) {
    const options = {
      body: strictContentSchema(videoRequests[verb]),
      response: { 200: success(videoResponses[verb], false), ...failures.read },
      detail: { ...detail(verb, action, summary), 'x-read-only': true },
    };
    return [`/v1/videos/${verb}`, options, handle(verb, action, false)] as const;
  }

  function write<K extends Exclude<Verb, Read>>(verb: K, action: VideoAuthorityAction, summary: string) {
    const family =
      verb === 'start' ? 'video_upload' : verb === 'reserve' || verb === 'confirm' ? 'video_part' : 'write';
    const options = {
      headers: commandHeaders(),
      body: strictContentSchema(videoRequests[verb]),
      response: { 200: success(videoResponses[verb], true), ...failures.write },
      detail: { ...detail(verb, action, summary), 'x-rate-limit': defineRateLimit({ family, units: 1 }) },
    };
    return [`/v1/videos/${verb}`, options, handle(verb, action, true)] as const;
  }

  return app
    .post(...read('capabilities', 'account:read', 'Discover available video actions and queues for this account'))
    .post(...read('eligibility', 'video:upload', 'Check display storage for an exact Global Gallery placement'))
    .post(...read('list', 'account:read', 'Page through an authorized submission queue, optionally by Subject'))
    .post(...read('read', 'account:read', 'Read one submission, its current revisions, progress and permitted actions'))
    .post(...write('create', 'video:upload', 'Open a private video submission with rights evidence'))
    .post(...write('edit', 'video:upload', 'Revise a draft, its Subject, timeline and rights'))
    .post(...write('start', 'video:upload', 'Start a bounded transfer for this revision and track plan'))
    .post(...write('reserve', 'video:upload', 'Reserve immutable parts or reconcile their current confirmations'))
    .post(...read('inventory', 'video:upload', 'Page through reserved parts and confirmation status'))
    .post(...write('seal', 'video:upload', 'Freeze track counts for asynchronous package verification'))
    .post(...write('cancel', 'video:upload', 'Cancel the submission and move it to Trash'))
    .post(...read('preview', 'video:review', 'Preview the exact candidate digest under reviewer authority'))
    .post(...write('review', 'video:review', 'Approve or reject a verified digest at the current revision'))
    .post(...write('appeal', 'video:upload', 'Request reconsideration of a review decision'))
    .post(...write('publish', 'video:publish', 'Release a reviewed digest or replace an exact publication revision'))
    .post(...write('withdraw', 'video:publish', 'Withdraw one publication while preserving other releases'))
    .post(
      ...read(
        'policy',
        'video:moderate',
        'Inspect the delivery restriction on this work with or without hosted releases',
      ),
    )
    .post(
      ...write('restrict', 'video:moderate', 'Suspend or restore delivery across all sources of this work by revision'),
    )
    .post(...write('moderate', 'video:moderate', 'Suspend or restore this hosted package'))
    .post(...read('master', 'video:master', 'Recover a retained master as its authorized owner by digest'))
    .post(...write('trash', 'video:upload', 'Move the selected submission revision to Trash'))
    .post(...write('retire', 'video:moderate', 'Retire an approved Gallery package after its last release closes'))
    .post(...read('appearances', 'subject:read', 'Find current visible citations of this work in published Posts'))
    .post(...read('summaries', 'video:view', 'Get up to eight authorized video durations and protected posters'))
    .post(...read('resolve', 'subject:read', 'Check this target and page through eligible hosted sources'))
    .post(...read('begin', 'video:view', 'Start playback of an exact publication revision for this target'))
    .post(...read('upload-admission', 'video:upload', 'Media transport only. Authorize one reserved object'))
    .post(...write('confirm', 'video:upload', 'Media transport only. Confirm an immutable object against storage'))
    .post(...read('playback-admission', 'account:read', 'Media transport only. Recheck a handle and one resource'));
}
