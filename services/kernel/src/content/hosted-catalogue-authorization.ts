import type { Actor } from '../request/access.ts';
import type { CommandAuthorization } from '../command/command.ts';
import { hostedPostAuthorization, type ContentCommandDependencies } from './commands.ts';
import type { HostedCommandContext } from './hosted-chapters-model.ts';
import { manuscriptAuthorization } from './manuscript-authority.ts';

/** The stored opening selects the authority. A chapter never transfers its author's grants to the Book. */
export function hostedCatalogueAuthorization(
  deps: ContentCommandDependencies,
  actor: Actor,
  threadId: string | null,
  catalogueId: string,
  context: HostedCommandContext,
): CommandAuthorization {
  return threadId === null
    ? manuscriptAuthorization(deps, actor, catalogueId, context)
    : hostedPostAuthorization(deps, actor, threadId, catalogueId, context);
}
