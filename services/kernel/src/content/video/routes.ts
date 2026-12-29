import { withHeaders } from '@elysia/openapi';
import {
  VIDEO_TERRITORY_HINT,
  type VideoOperationRequest,
  type VideoOperationResponse,
} from '@rezics/definitions/video';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { Type as t, type TSchema } from 'typebox';
import { AuthenticationError, GrantDeniedError, type AccessActor } from '../../access/contract/index.ts';
import { AppliedCommandResponseError } from '../../command/command.ts';
import { idempotencyKeyOf } from '../../http/idempotency-key.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { requiresNativeAdmission, type Admission, type JobContext } from '../../http/request.ts';
import { defineRateLimit, type createApp } from '../../http/route-metadata.ts';
import { memoizedValue } from '../../memoized.ts';
import { GLOBAL_CONTEXT } from '../../semantic/contract/global-context.ts';
import { strictContentSchema } from '../schema-validation.ts';
import type { VideoAuthorityAction } from './authority.ts';
import { runVideoOperation, type VideoDependencies } from './operations.ts';
import { videoFailures, videoSchemas } from './schemas.ts';
import { VideoObjectConflict, VideoStorageError } from './storage/index.ts';

type Verb = keyof VideoOperationRequest;
type Read =
  | 'capabilities'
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

const cacheControl = 'private, no-store';
function authority(action: Action) {
  if (action === 'subject:read')
    return {
      'x-exposure': 'public',
      'x-resource-types': ['semantic.subject'],
      security: [{ bearerAuth: [] }, {}],
    };
  const security = [{ bearerAuth: [] }];
  // These reads span several roles. Only the selected record, queue or verified
  // handle tells the native operation which independent grants to check.
  if (action === 'account:read')
    return {
      'x-exposure': 'public',
      'x-account-authority': 'self',
      'x-authority-resource-types': ['access.account'],
      security,
    };
  return {
    'x-exposure': 'gate:' + action.replace(':', '_'),
    'x-authority-resource-types': ['semantic.context'],
    'x-authority-resource-id': GLOBAL_CONTEXT,
    security,
  };
}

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

// A bad private readback is a server failure. In particular, a successful
// command must not turn into a 400 suggesting the caller can issue a new key.
function success<S extends TSchema>(schema: S, write: boolean) {
  const standard = memoizedValue(schema, () => strictContentSchema(schema)['~standard']);
  const reply = {
    '~standard': {
      ...standard,
      validate(value: unknown) {
        const result = standard.validate(value);
        if (!result.issues) return result;
        const failure = new ProblemError('internal_error');
        throw write ? new AppliedCommandResponseError(failure) : failure;
      },
    },
  };
  return withHeaders(reply, { 'cache-control': t.Literal(cacheControl) });
}

function failure(error: unknown): never {
  if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
  if (error instanceof VideoObjectConflict) throw new ProblemError('conflict');
  if (error instanceof VideoStorageError)
    throw new ProblemError('dependency_unavailable', { headers: { 'retry-after': '1' } });
  throw error;
}

export function videoRoutes(app: ReturnType<typeof createApp>, deps: VideoDependencies) {
  const { videoRequests, videoResponses, commandHeaders } = videoSchemas();
  const failures = videoFailures();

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
    const family = verb === 'start' ? 'upload' : verb === 'reserve' || verb === 'confirm' ? 'video_part' : 'write';
    const options = {
      headers: commandHeaders,
      body: strictContentSchema(videoRequests[verb]),
      response: { 200: success(videoResponses[verb], true), ...failures.write },
      detail: { ...detail(verb, action, summary), 'x-rate-limit': defineRateLimit({ family, units: 1 }) },
    };
    return [`/v1/videos/${verb}`, options, handle(verb, action, true)] as const;
  }

  return app
    .post(...read('capabilities', 'account:read', 'Discover available video actions and queues for this account'))
    .post(...read('list', 'account:read', 'Page through an authorized submission queue, optionally by Subject'))
    .post(...read('read', 'account:read', 'Read one submission, its current revisions, progress and permitted actions'))
    .post(...write('create', 'video:upload', 'Open a private video submission with rights evidence'))
    .post(...write('edit', 'video:upload', 'Revise a draft, its Subject, timeline and rights'))
    .post(...write('start', 'video:upload', 'Start a bounded transfer for this revision and track plan'))
    .post(...write('reserve', 'video:upload', 'Reserve immutable parts or reconcile their current confirmations'))
    .post(...read('inventory', 'video:upload', 'Page through reserved parts and confirmation status'))
    .post(...write('seal', 'video:upload', 'Freeze track counts for asynchronous package verification'))
    .post(...write('cancel', 'video:upload', 'Cancel the selected submission revision'))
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
    .post(...write('erase', 'video:upload', 'Request erasure of the selected submission revision'))
    .post(...read('appearances', 'subject:read', 'Find current visible citations of this work in published Posts'))
    .post(...read('summaries', 'video:view', 'Get up to eight authorized video durations and protected posters'))
    .post(...read('resolve', 'subject:read', 'Check this target and page through eligible hosted sources'))
    .post(...read('begin', 'video:view', 'Start playback of an exact publication revision for this target'))
    .post(...read('upload-admission', 'video:upload', 'Media transport only. Authorize one reserved object'))
    .post(...write('confirm', 'video:upload', 'Media transport only. Confirm an immutable object against storage'))
    .post(...read('playback-admission', 'account:read', 'Media transport only. Recheck a handle and one resource'));
}
