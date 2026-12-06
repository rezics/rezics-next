import type { Pool } from 'pg';
import { CommandUnavailableError } from '../command/command.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import readPolicy from './read-publication-policy.sql';
import { withSubjectDiscussionReadSnapshot } from './subject-discussion-read-connection.ts';

export type PublicationKind = 'discussion' | 'review';
export type PublicationPolicySelection = Readonly<{ placeId: string; kind: PublicationKind }>;

export function publicationPolicyParameters(selection: PublicationPolicySelection) {
  const route = routeOf(selection.placeId);
  if (route === null) return;
  return {
    route,
    realm_id: selection.placeId === GLOBAL_CONTEXT ? null : selection.placeId,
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
