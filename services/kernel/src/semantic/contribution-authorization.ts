import type { Pool } from 'pg';
import { GrantDeniedError } from '../access/grant-commands.ts';
import { resourceAuthorization } from '../access/resource-authorization.ts';
import type { Access, AccountActor, Resource } from '../request/access.ts';
import type { CommandAuthorization } from '../command/command.ts';
import { partitionOf } from '../route/route.ts';
import { globalContextAnchor } from './context.ts';

export function createContributionAuthorization(pool: Pool, access: () => Access) {
  return function contributionAuthorization(
    actor: AccountActor,
    action: 'statement:delete' | 'statement:restore',
    resource: Resource,
    deadline: number,
    includeGlobalPropose: boolean,
  ): CommandAuthorization {
    const context = { pool, deadline, partition: partitionOf(resource.route) };
    const author = resourceAuthorization({
      access: access(),
      actor,
      action,
      anchor: {
        resource,
        async validate(client) {
          const result = await client.query(
            `SELECT 1 FROM access.resource_initialization
             WHERE route=$1 AND resource_id=$2 AND resource_type='semantic.revision'`,
            [resource.route, resource.id],
          );
          return result.rows.length === 1;
        },
      },
      context,
    });
    if (!includeGlobalPropose) return author;
    const proposal = resourceAuthorization({
      access: access(),
      actor,
      action: 'statement:propose',
      anchor: globalContextAnchor,
      context,
    });
    return {
      action,
      resource: author.resource,
      denied: () => new GrantDeniedError(),
      async prepare(attempt) {
        const authorProof = await author.prepare!(attempt);
        const proposalProof = await proposal.prepare!(attempt);
        return { authorProof, proposalProof };
      },
      async authorize(tx, attempt, proof) {
        const prepared = proof as { authorProof: unknown; proposalProof: unknown };
        await author.authorize(tx, attempt, prepared.authorProof);
        await proposal.authorize(tx, attempt, prepared.proposalProof);
        return 'execute';
      },
    };
  };
}
