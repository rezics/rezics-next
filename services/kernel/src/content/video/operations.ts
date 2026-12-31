import type { VideoOperationRequest, VideoOperationResponse, VideoSubmission } from '@rezics/definitions/video';
import { AppliedCommandResponseError } from '../../command/command.ts';
import { AuthenticationError, type AccountActor, type Actor } from '../../request/access.ts';
import { changeVideo, type VideoCommand } from './commands.ts';
import { authorizeVideoResource, beginVideo, masterVideo } from './delivery.ts';
import { galleryEligibility } from './gallery.ts';
import { resolveVideo, videoSummaries, videoAppearances, videoWorkPolicy } from './resolution.ts';
import type { RequestContext, VideoDependencies } from './model.ts';
import { listVideos, readVideoSubmission, videoCapabilities } from './studio.ts';
import { inventoryPage, reservationReadback, uploadAdmission } from './transfer.ts';

export type { VideoDependencies } from './model.ts';
type AccountOperation = Exclude<keyof VideoOperationRequest, 'resolve' | 'appearances'>;
type Operations = {
  [K in AccountOperation]: (body: VideoOperationRequest[K]) => Promise<VideoOperationResponse[K]>;
};

/** The HTTP contract covers agents and Web alike. Guest operations use current catalogue and published Post authority. */
export function runVideoOperation<K extends keyof VideoOperationRequest>(
  deps: VideoDependencies,
  actor: Actor,
  verb: K,
  input: VideoOperationRequest[K],
  context: RequestContext,
): Promise<VideoOperationResponse[K]> {
  const operations: {
    [V in keyof VideoOperationRequest]: (body: VideoOperationRequest[V]) => Promise<VideoOperationResponse[V]>;
  } = {
    appearances: (body) => videoAppearances(deps, actor, body, context.deadline),
    resolve: (body) => resolveVideo(deps, actor, body, context.deadline),
    ...accountOperations(deps, actor, context),
  };
  return operations[verb](input);
}

function accountOperations(deps: VideoDependencies, actor: Actor, context: RequestContext): Operations {
  const { deadline } = context;
  function account(): AccountActor {
    if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
    return actor;
  }
  async function apply<T>(command: VideoCommand, read: (value: { id: string; revision: number }) => Promise<T>) {
    const result = await changeVideo(deps, account(), command, context);
    try {
      return await read(result);
    } catch (error) {
      throw new AppliedCommandResponseError(error);
    }
  }
  const change = (cmd: VideoCommand): Promise<VideoSubmission> =>
    apply(cmd, ({ id }) => readVideoSubmission(deps, account(), id, deadline));
  return {
    capabilities: () => videoCapabilities(deps, account(), deadline),
    eligibility: (body) => galleryEligibility(deps, account(), body, deadline),
    list: (body) => listVideos(deps, account(), body, deadline),
    read: (body) => readVideoSubmission(deps, account(), body.id, deadline),
    inventory: (body) => inventoryPage(deps, account(), body, deadline),
    preview: (body) => beginVideo(deps, account(), { kind: 'preview', ...body }, deadline),
    master: (body) => masterVideo(deps, account(), body, deadline),
    summaries: (body) => videoSummaries(deps, account(), body, deadline),
    begin: (body) => beginVideo(deps, account(), { kind: 'watch', selection: body }, deadline),
    'upload-admission': (body) => uploadAdmission(deps, account(), body, deadline),
    'playback-admission': (body) => authorizeVideoResource(deps, account(), body, deadline),
    confirm: (input) => apply({ op: 'confirm', input }, async () => ({ confirmed: true as const })),
    reserve: (input) => apply({ op: 'reserve', input }, () => reservationReadback(deps, account(), input, deadline)),
    trash: (input) => apply({ op: 'trash', input }, async (value) => ({ ...value, state: 'trashed' as const })),
    retire: (input) => apply({ op: 'retire', input }, async (value) => ({ ...value, state: 'retired' as const })),
    create: (input) => change({ op: 'create', input }),
    edit: (input) => change({ op: 'edit', input }),
    start: (input) => change({ op: 'start', input }),
    seal: (input) => change({ op: 'seal', input }),
    cancel: (input) => apply({ op: 'cancel', input }, async (value) => ({ ...value, state: 'trashed' as const })),
    review: (input) => change({ op: 'review', input }),
    publish: (input) => change({ op: 'publish', input }),
    withdraw: (input) => change({ op: 'withdraw', input }),
    appeal: (input) => change({ op: 'appeal', input }),
    policy: (body) => videoWorkPolicy(deps, account(), body, deadline),
    restrict: (input) => apply({ op: 'restrict', input }, () => videoWorkPolicy(deps, account(), input, deadline)),
    moderate: (input) => change({ op: 'moderate', input }),
  };
}
