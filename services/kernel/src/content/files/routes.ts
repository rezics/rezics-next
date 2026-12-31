import {
  driveSchemas,
  type DriveAction,
  type DriveOperation,
  type DriveRequest,
  type DriveResponse,
} from '@rezics/operations/drive';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { AuthenticationError, type AccessActor } from '../../access/contract/index.ts';
import { idempotencyKeyOf } from '../../http/idempotency-key.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { requiresNativeAdmission, type Admission, type JobContext } from '../../http/request.ts';
import { defineRateLimit, type createApp } from '../../http/route-metadata.ts';
import { authority, cacheControl, commandHeaders, hostedMediaFailures, success } from '../hosted-media-http.ts';
import { strictContentSchema } from '../schema-validation.ts';
import type { VideoDependencies } from '../video/model.ts';
import { changeDrive, type Write } from './commands.ts';
import { driveFailure } from './failure.ts';
import { readDrive, type DriveInput, type Read } from './reads.ts';

type Gate = `drive:${DriveAction}`;
type Action = Gate | 'account:read' | 'subject:read';
type Context<K extends DriveOperation> = {
  actor: AccessActor;
  admission: Admission;
  body: DriveRequest[K];
  job: JobContext;
  request: Request;
  set: { headers: Record<string, unknown> };
};

function detail(name: string, action: Action, summary: string) {
  return {
    operationId: 'drive.' + name.replace(/[A-Z]/g, (letter) => '_' + letter.toLowerCase()),
    summary,
    'x-action': action,
    ...authority(action),
    'x-private-response': true,
    'x-body-limit': name === 'append' ? 1_410_000 : 32_768,
    [requiresNativeAdmission]: true,
  };
}

export function driveRoutes(app: ReturnType<typeof createApp>, deps: VideoDependencies) {
  const { requests, responses } = driveSchemas();
  const failures = hostedMediaFailures();
  function read<K extends Read, A extends Action>(op: K, action: A, summary: string) {
    const guest = action === 'subject:read';
    const options = {
      body: strictContentSchema(requests[op]),
      response: { 200: success(responses[op], false), ...failures.read },
      detail: { ...detail(guest ? 'public_' + op : op, action, summary), 'x-read-only': true },
    };
    const handle = async ({ actor, admission, body, job, set }: Context<K>): Promise<DriveResponse[K]> => {
      set.headers['cache-control'] = cacheControl;
      const viewer = actor.kind === 'account' ? actor : null;
      if (!guest && !viewer) throw new AuthenticationError(401, 'Bearer');
      if (action === 'account:read' && !viewer?.scopes.includes(action)) throw new ProblemError('forbidden');
      try {
        return (await admission.run('normal', job, () =>
          readDrive(deps, guest ? null : viewer, { op, input: body } as DriveInput<Read>, job.deadline),
        )) as DriveResponse[K];
      } catch (error) {
        driveFailure(error);
      }
    };
    const path = (guest ? `/v1/drive/public/${op}` : `/v1/drive/${op}`) as A extends 'subject:read'
      ? `/v1/drive/public/${K}`
      : `/v1/drive/${K}`;
    return [path, options, handle] as const;
  }
  function write<K extends Write, A extends Gate>(op: K, action: A, summary: string) {
    const name = (action === 'drive:anonymous' ? 'publishAnonymous' : op) as A extends 'drive:anonymous'
      ? 'publishAnonymous'
      : K;
    const family = op === 'append' ? 'drive_part' : op === 'begin' ? 'drive_upload' : 'write';
    const options = {
      headers: commandHeaders(),
      body: strictContentSchema(requests[op]),
      response: { 200: success(responses[op], true), ...failures.write },
      detail: { ...detail(name, action, summary), 'x-rate-limit': defineRateLimit({ family, units: 1 }) },
    };
    const handle = async ({ actor, admission, body, job, request, set }: Context<K>): Promise<DriveResponse[K]> => {
      set.headers['cache-control'] = cacheControl;
      if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
      const context = {
        deadline: job.deadline,
        idempotencyKey: idempotencyKeyOf(request.headers.get(IDEMPOTENCY_HEADER)),
      };
      try {
        return (await admission.run('normal', job, () =>
          changeDrive(deps, actor, action, { op, input: body } as DriveInput<Write>, context),
        )) as DriveResponse[K];
      } catch (error) {
        driveFailure(error);
      }
    };
    return [`/v1/drive/${name}`, options, handle] as const;
  }
  return app
    .post(...read('capabilities', 'account:read', 'Read the acting account’s current Drive grants and sync position'))
    .post(...read('list', 'drive:read', 'Page a sorted folder, a name prefix by name or trash by deletion time'))
    .post(...read('get', 'drive:read', 'Read one owned file, project or folder'))
    .post(...write('folder', 'drive:write', 'Create a folder or a game, model or package project'))
    .post(...write('edit', 'drive:write', 'Move or rename an exact revision within its storage owner'))
    .post(...write('trash', 'drive:write', 'Move an item to trash and invalidate its links'))
    .post(...write('restore', 'drive:write', 'Restore an item during its recovery window'))
    .post(...read('versions', 'drive:read', 'Page through retained immutable versions'))
    .post(...write('removeVersion', 'drive:write', 'Move a historical version to Trash and invalidate its links'))
    .post(...write('begin', 'drive:upload', 'Reserve storage for a new file or version'))
    .post(...read('uploads', 'drive:upload', 'Page through resumable transfers'))
    .post(...read('status', 'drive:upload', 'Find the first missing chunk of a transfer'))
    .post(
      ...write('append', 'drive:upload', 'Append uploaded bytes or copy a matching chunk of a readable owned version'),
    )
    .post(...write('complete', 'drive:upload', 'Commit a verified version to the selected destination'))
    .post(...write('cancel', 'drive:upload', 'Cancel an upload and queue object retirement'))
    .post(...write('share', 'drive:share', 'Share an immutable version with one account'))
    .post(...write('publish', 'drive:publish', 'Propose a versioned release for independent review'))
    .post(...write('publish', 'drive:anonymous', 'Propose a release with anonymous distribution enabled'))
    .post(...write('review', 'drive:review', 'Review a release pinned to its exact digest'))
    .post(...write('revoke', 'drive:write', 'Revoke an issued link or cancel an outgoing transfer'))
    .post(...read('links', 'account:read', 'Page authorized shares, transfer requests and releases'))
    .post(...read('resolve', 'drive:download', 'Resolve a current share or approved release'))
    .post(...read('read', 'account:read', 'Read an authorized chunk for download or review'))
    .post(...read('resolve', 'subject:read', 'Resolve an approved release open to guests'))
    .post(...read('read', 'subject:read', 'Read one verified chunk of a public release'))
    .post(...write('transfer', 'drive:transfer', 'Offer ownership of a settled file or project'))
    .post(...write('decide', 'drive:transfer', 'Accept or decline a transfer after checking receiving capacity'))
    .post(
      ...read('usage', 'account:read', 'Read measured and charged totals, reservations, policies and separate credits'),
    )
    .post(...read('resources', 'account:read', 'Page resources in an authorized ownership category'))
    .post(...read('changes', 'drive:read', 'Resume synchronization from a committed sequence'))
    .post(...read('quotaRule', 'drive:admin', 'Read the current quota and inherited limits for a category or account'))
    .post(...write('policy', 'drive:admin', 'Configure a category quota or set or clear an account override'))
    .post(...read('subjectCapacity', 'account:read', 'Read the shared display capacity of a visible Subject'))
    .post(...read('subjectRules', 'drive:admin', 'Inspect display allowances for one supported Subject type'))
    .post(...write('subjectPolicy', 'drive:admin', 'Set a type allowance or change an exact Subject override'))
    .post(
      ...read('chargeRule', 'drive:admin', 'Inspect a category, account or resource charge rule and its inheritance'),
    )
    .post(...write('chargePolicy', 'drive:admin', 'Publish or reset a calculation rule for new resources'))
    .post(...read('chargeReview', 'drive:admin', 'Preview a bounded window of repricing or reversal effects'))
    .post(...write('reprice', 'drive:admin', 'Apply one reviewed charge change to an unchanged resource'))
    .post(...read('traffic', 'drive:admin', 'Read daily storage and delivery totals by category'));
}
