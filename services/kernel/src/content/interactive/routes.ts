import {
  InteractiveCoverRequestSchema,
  InteractiveCoverSchema,
  type InteractiveCoverRequest,
  type InteractiveCover,
  interactiveSchemas,
  InteractiveAdmissionSchema,
  InteractiveLaunchSchema,
  interactiveBodyLimit,
  type InteractiveAdmission,
  type InteractiveLaunch,
  type InteractiveRequest,
  type InteractiveResponse,
} from '@rezics/operations/interactive-post';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import {
  AuthenticationError,
  INTERACTIVE_POST_SCOPES,
  PlatformClosedError,
  type AccessActor,
  type InteractivePostGate,
} from '../../access/contract/index.ts';
import { idempotencyKeyOf } from '../../http/idempotency-key.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { requiresNativeAdmission, type Admission, type JobContext } from '../../http/request.ts';
import { defineRateLimit, type createApp } from '../../http/route-metadata.ts';
import { ContentForbiddenError, ContentNotFoundError, RevisionPreconditionError } from '../command-errors.ts';
import { ContentNotFoundError as MissingPost } from '../read-errors.ts';
import { DocumentTooLargeError, InvalidDocumentError } from '../document.ts';
import { driveFailure } from '../files/failure.ts';
import { cacheControl, commandHeaders, hostedMediaFailures, success } from '../hosted-media-http.ts';
import { strictContentSchema } from '../schema-validation.ts';
import type { VideoDependencies } from '../video/model.ts';
import { changeInteractive, type Command, type Write } from './commands.ts';
import { readInteractive, type Read, type Selection } from './reads.ts';
import type { Dependencies } from './authority.ts';
import type { InteractiveStore } from './objects.ts';

type Requests = InteractiveRequest & { admission: InteractiveLaunch; cover: InteractiveCoverRequest };
type Responses = InteractiveResponse & { admission: InteractiveAdmission; cover: InteractiveCover };
type Context<K extends keyof Requests> = {
  actor: AccessActor;
  admission: Admission;
  body: Requests[K];
  job: JobContext;
  request: Request;
  set: { headers: Record<string, unknown> };
};
function failure(error: unknown): never {
  if (error instanceof ContentNotFoundError || error instanceof MissingPost) throw new ProblemError('not_found');
  if (error instanceof ContentForbiddenError) throw new ProblemError('forbidden');
  if (error instanceof PlatformClosedError) throw new ProblemError('platform_closed');
  if (error instanceof InvalidDocumentError) throw new ProblemError('invalid_request');
  if (error instanceof DocumentTooLargeError) throw new ProblemError('content_too_large');
  if (error instanceof RevisionPreconditionError) throw new ProblemError('precondition_failed');
  driveFailure(error);
}
function detail(op: keyof Requests, gate: InteractivePostGate, summary: string) {
  const action = INTERACTIVE_POST_SCOPES[gate];
  const exposure = 'gate:' + gate;
  const reader = action === 'post:read';
  const self = op === 'cancel' || op === 'withdraw';
  return {
    operationId: 'interactive_post.' + op,
    summary,
    'x-action': action,
    'x-exposure': exposure,
    ...(!reader ? { 'x-required-actions': [action, 'post:read', ...(self ? ['account:read'] : [])] } : {}),
    ...(gate !== 'interactive_post_read' ? { 'x-required-exposures': [exposure, 'gate:interactive_post_read'] } : {}),
    'x-authority-resource-types':
      action === 'moderation:takedown' ? ['semantic.context', 'community.realm'] : ['content.post'],
    'x-body-limit': interactiveBodyLimit(op),
    'x-private-response': true,
    [requiresNativeAdmission]: true,
    security: reader ? [{ bearerAuth: [] }, {}] : [{ bearerAuth: [] }],
  };
}

/** The native role and destination decide what a gated operation can return.
 * Discovery of a route never grants the current caller a particular artifact. */
export function interactiveRoutes(
  app: ReturnType<typeof createApp>,
  video: VideoDependencies,
  interactiveStore: InteractiveStore | undefined,
  realmParticipation: Dependencies['realmParticipation'],
) {
  const deps: Dependencies = {
    pool: video.pool,
    clock: video.clock,
    tokens: video.tokens,
    routeKey: video.routeKey,
    get access() {
      return video.access;
    },
    storage: video.storage,
    interactiveStore,
    ...(realmParticipation ? { realmParticipation } : {}),
  };
  const schemas = interactiveSchemas();
  const requests = { ...schemas.requests, admission: InteractiveLaunchSchema, cover: InteractiveCoverRequestSchema };
  const responses = { ...schemas.responses, admission: InteractiveAdmissionSchema, cover: InteractiveCoverSchema };
  const failures = hostedMediaFailures();
  function read<K extends Read>(op: K, gate: InteractivePostGate, summary: string) {
    const options = {
      body: strictContentSchema(requests[op]),
      response: { 200: success(responses[op], false), ...failures.read },
      detail: { ...detail(op, gate, summary), 'x-read-only': true },
    };
    const handle = async ({ actor, admission, body, job, set }: Context<K>): Promise<Responses[K]> => {
      set.headers['cache-control'] = cacheControl;
      if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
      try {
        return (await admission.run('normal', job, () =>
          readInteractive(deps, actor, { op, input: body } as Selection, job.deadline),
        )) as Responses[K];
      } catch (error) {
        failure(error);
      }
    };
    return [`/v1/interactive-posts/${op}`, options, handle] as const;
  }
  function write<K extends Write>(op: K, summary: string) {
    const family = op === 'append' ? 'drive_part' : op === 'begin' || op === 'seal' ? 'drive_upload' : 'write';
    const options = {
      headers: commandHeaders(),
      body: strictContentSchema(requests[op]),
      response: { 200: success(responses[op], true), ...failures.write },
      detail: {
        ...detail(op, op === 'decide' ? 'interactive_post_review' : 'interactive_post_author', summary),
        'x-rate-limit': defineRateLimit({ family, units: 1 }),
      },
    };
    const handle = async ({ actor, admission, body, job, request, set }: Context<K>): Promise<Responses[K]> => {
      set.headers['cache-control'] = cacheControl;
      if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
      const key = idempotencyKeyOf(request.headers.get(IDEMPOTENCY_HEADER));
      try {
        return (await admission.run('normal', job, () =>
          changeInteractive(deps, actor, { op, input: body } as Command, job.deadline, key),
        )) as Responses[K];
      } catch (error) {
        failure(error);
      }
    };
    return [`/v1/interactive-posts/${op}`, options, handle] as const;
  }
  return app
    .post(...write('begin', 'Reserve a private interactive package for a discussion, reply or edit'))
    .post(...write('append', 'Upload the next verified part of the editable archive'))
    .post(...write('seal', 'Rebuild and seal an immutable version of the runnable document'))
    .post(...write('cancel', 'Retire an unclaimed upload and release its reserved bytes'))
    .post(...read('status', 'interactive_post_author', 'Read the current upload position of an owned package'))
    .post(...read('uploads', 'interactive_post_author', 'Resume a private upload or unclaimed candidate'))
    .post(...write('submit', 'Submit a text version and sealed package for independent review'))
    .post(...read('list', 'interactive_post_read', 'Page through submissions as author or reviewer'))
    .post(...read('inspect', 'interactive_post_read', 'Inspect an exact submitted pair without running code'))
    .post(
      ...read(
        'source',
        'interactive_post_read',
        'Read one private archive part as the author or an independent reviewer',
      ),
    )
    .post(...write('decide', 'Approve, reject, suspend or restore an exact reviewed pair'))
    .post(...write('withdraw', 'Withdraw an unpublished review and release a staged package'))
    .post(...read('cover', 'interactive_post_review', 'Read the exact private cover derivative for independent review'))
    .post(
      ...read(
        'admission',
        'interactive_post_run',
        'Authorize delivery of an exact current presentation or private preview',
      ),
    );
}
