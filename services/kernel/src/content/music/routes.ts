import type { MusicRequest, MusicResponse } from '@rezics/operations/music';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import {
  AuthenticationError,
  GrantDeniedError,
  type AccessActor,
  type MusicAuthorityAction,
} from '../../access/contract/index.ts';
import { idempotencyKeyOf } from '../../http/idempotency-key.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { requiresNativeAdmission, type Admission, type JobContext } from '../../http/request.ts';
import { defineRateLimit, type createApp } from '../../http/route-metadata.ts';
import { authority, cacheControl, commandHeaders, hostedMediaFailures, success } from '../hosted-media-http.ts';
import { strictContentSchema } from '../schema-validation.ts';
import type { VideoDependencies } from '../video/model.ts';
import { runMusicOperation } from './operations.ts';
import { quotaError } from '../files/objects.ts';
import { musicSchemas } from './schemas.ts';

type Verb = keyof MusicRequest;
type Read = 'list' | 'resolve' | 'read';
type Action = MusicAuthorityAction | 'account:read';
type RequestContext<K extends Verb> = {
  actor: AccessActor;
  admission: Admission;
  body: MusicRequest[K];
  job: JobContext;
  request: Request;
  set: { headers: Record<string, unknown> };
};

function detail(verb: Verb, action: Action, summary: string) {
  return {
    operationId: 'music.' + verb,
    summary,
    'x-action': action,
    ...authority(action),
    'x-private-response': true,
    'x-body-limit': verb === 'upload' ? 540_000 : 16_384,
    [requiresNativeAdmission]: true,
  };
}

export function musicRoutes(app: ReturnType<typeof createApp>, deps: VideoDependencies) {
  const { requests, responses } = musicSchemas();
  const failures = hostedMediaFailures();
  function handle<K extends Verb>(verb: K, action: Action, write: boolean) {
    return async ({ actor, admission, body, job, request, set }: RequestContext<K>): Promise<MusicResponse[K]> => {
      set.headers['cache-control'] = cacheControl;
      if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
      if (action === 'account:read' && !actor.scopes.includes(action)) throw new ProblemError('forbidden');
      const options = {
        deadline: job.deadline,
        ...(write ? { idempotencyKey: idempotencyKeyOf(request.headers.get(IDEMPOTENCY_HEADER)) } : {}),
      };
      try {
        return await admission.run('normal', job, () => runMusicOperation(deps, actor, verb, body, options));
      } catch (error) {
        if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
        if (error instanceof ProblemError && error.code === 'private_file_integrity')
          throw new ProblemError('conflict');
        quotaError(error);
      }
    };
  }

  function read<K extends Read>(verb: K, action: Action, summary: string) {
    const options = {
      body: strictContentSchema(requests[verb]),
      response: { 200: success(responses[verb], false), ...failures.read },
      detail: { ...detail(verb, action, summary), 'x-read-only': true },
    };
    return [`/v1/music/${verb}`, options, handle(verb, action, false)] as const;
  }

  function write<K extends Exclude<Verb, Read>>(verb: K, action: MusicAuthorityAction, summary: string) {
    const family = verb === 'create' ? 'music_upload' : verb === 'upload' ? 'music_part' : 'write';
    const options = {
      headers: commandHeaders(),
      body: strictContentSchema(requests[verb]),
      response: { 200: success(responses[verb], true), ...failures.write },
      detail: { ...detail(verb, action, summary), 'x-rate-limit': defineRateLimit({ family, units: 1 }) },
    };
    return [`/v1/music/${verb}`, options, handle(verb, action, true)] as const;
  }

  return app
    .post(...write('create', 'music:upload', 'Pin a music file, rights evidence, recording and asset version'))
    .post(...write('upload', 'music:upload', 'Append the next immutable chunk of your submission'))
    .post(...write('submit', 'music:upload', 'Verify the pinned file and request independent review'))
    .post(...write('review', 'music:review', 'Approve or reject an exact music digest'))
    .post(...write('withdraw', 'music:upload', 'Move your submission to Trash and stop audio delivery'))
    .post(...read('list', 'account:read', 'Page through an authorized music queue'))
    .post(...read('resolve', 'music:view', 'Find current music by recording and asset version IDs'))
    .post(...read('read', 'account:read', 'Read one authorized audio chunk for playback, download or review'));
}
