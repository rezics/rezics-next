import type { Pool } from 'pg';
import { CommandUnavailableError } from '../command/command.ts';
import { readPartition } from '../partition/partition.ts';
import type { Access, AccessClient, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import readPolicy from './read-publication-policy.sql';
import { prepareReadDecisions } from './access-port.ts';
import { withSubjectDiscussionReadSnapshot } from './subject-discussion-read-connection.ts';

export type PublicationKind = 'discussion' | 'review';
export type PublicationPolicySelection = Readonly<{ placeId: string; kind: PublicationKind; audienceId?: string }>;

export function publicationPolicyParameters(selection: PublicationPolicySelection) {
  const route = routeOf(selection.placeId);
  if (route === null || (selection.audienceId !== undefined && routeOf(selection.audienceId) === null)) return;
  return {
    route: selection.audienceId === undefined ? route : routeOf(selection.audienceId)!,
    realm_id: selection.placeId === GLOBAL_CONTEXT ? null : selection.placeId,
    audience_id: selection.audienceId ?? null,
    purpose: selection.kind === 'review' ? 'reviews' : 'discussion',
  };
}

/** Resolve a policy identity. The caller independently checks the place and authorizes the requested action. */
export async function readPublicationPolicy(pool: Pool, selection: PublicationPolicySelection, deadline: number) {
  const parameters = publicationPolicyParameters(selection);
  if (!parameters) return;
  const partitionNo = partitionOf(parameters.route);
  return withSubjectDiscussionReadSnapshot(pool, deadline, async (client) => {
    const partition = await readPartition(client, partitionNo);
    if (!partition) throw new CommandUnavailableError('deadline', partitionNo);
    if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo);
    return (await readPolicy.run(client, parameters))?.board_id;
  });
}

/** Preserve explicit denials even when the inherited audience has public visibility. */
export async function preparePublicationAudienceRead(access: Access, actor: Actor, pool: Pool, deadline: number) {
  const actions = new Set(['board:read']);
  const decisions = await prepareReadDecisions(access, {
    actor, actions, typeActions: new Map([['content.board', actions]]), context: { pool, deadline },
  });
  return async (client: AccessClient, id: string, published: boolean) => {
    const result = await decisions.decide(client, {
      action: 'board:read',
      resourceType: 'content.board',
      ids: [id],
      eligibility: async () => ({ [id]: published }),
    });
    return result[id]?.allowed === true;
  };
}
