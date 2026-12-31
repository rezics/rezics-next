import { INTERACTIVE_POST_SCOPES, type InteractivePostGate } from '../../access/contract/index.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../../command/command.ts';
import { ProblemError } from '../../http/problem-error.ts';
import type { AccessClient, AccessContext, AccountActor } from '../../request/access.ts';
import { authorizeExposureGroup, prepareReadDecisions } from '../access-port.ts';
import { ContentNotFoundError } from '../command-errors.ts';
import type { VideoAuthorityDependencies } from '../video/authority.ts';

export const authorGates = ['interactive_post_read', 'interactive_post_author'] as const;
export const reviewGates = ['interactive_post_read', 'interactive_post_review'] as const;
export const readGates = ['interactive_post_read'] as const;

export async function requireInteractiveGates(
  deps: VideoAuthorityDependencies,
  actor: AccountActor,
  groups: readonly InteractivePostGate[],
  deadline: number,
  time: AuthoritativeTime,
  client?: AccessClient,
  concealRead = false,
  context: AccessContext = { pool: deps.pool, deadline, time },
) {
  for (const group of groups) {
    const clientAction = INTERACTIVE_POST_SCOPES[group];
    if (
      !actor.scopes.includes(clientAction) ||
      !(await authorizeExposureGroup({
        access: deps.access,
        actor,
        group,
        clientAction,
        context,
        at: authoritativeTimeValue(time),
        ...(client ? { client } : {}),
      }))
    ) {
      if (concealRead && group === 'interactive_post_read') throw new ContentNotFoundError();
      throw new ProblemError('platform_closed');
    }
  }
}

/** Prepare the authenticated read handle before the host opens its command or
 * final disclosure snapshot. Every gate is evaluated on that same connection. */
export async function prepareInteractiveGates(
  deps: VideoAuthorityDependencies,
  actor: AccountActor,
  groups: readonly InteractivePostGate[],
  deadline: number,
  time: AuthoritativeTime,
  concealRead = false,
) {
  const context = { pool: deps.pool, deadline, time };
  await prepareReadDecisions(deps.access, { actor, actions: new Set(['post:read']), context, time });
  return async (client: AccessClient) => {
    await requireInteractiveGates(deps, actor, groups, deadline, time, client, concealRead, context);
  };
}
