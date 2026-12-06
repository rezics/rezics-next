import { AuthenticationError } from '../access/contract/authentication.ts';
import { GrantDeniedError } from '../access/contract/index.ts';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { accessCommandAuthorization, commandAccessContext } from './access-port.ts';
import type { RequestContext } from './model.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
import {
  preparePublicationSignalInspection,
  requirePublicationSignalBoard,
  retainPublicationSignalTarget,
} from './publication-frequency-disclosure.ts';
import type { ContentReadDependencies } from './reads.ts';
import readSignal from './read-publication-frequency-signal.sql';
import markReviewed from './mark-publication-frequency-signal-reviewed.sql';

const kind = 'content.publication-frequency-signal.mark-reviewed';
const missing = () => new ProblemError('not_found');

/** Current disclosure and the separate native write grant both precede receipt lookup. */
export async function markPublicationFrequencySignalReviewed(
  dependencies: ContentReadDependencies,
  actor: Actor,
  boardId: string,
  placeId: string,
  signalId: string,
  context: RequestContext & { request: Request },
) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(boardId);
  if (route === null || routeOf(signalId) === null) throw missing();
  const partition = partitionOf(route);
  const resource = { route, id: placeId };
  const readContext = { actor, deadline: context.deadline, request: context.request };
  const accessContext = { pool: dependencies.pool, deadline: context.deadline };
  const parameters = { route, board_id: boardId, signal_id: signalId };
  const write = await accessCommandAuthorization(
    dependencies.access,
    actor,
    'moderation:takedown',
    resource,
    accessContext,
    () => new GrantDeniedError(),
  );
  const authorization: CommandAuthorization = {
    action: write.action,
    resource,
    denied: write.denied,
    async prepare(attempt) {
      await requirePublicationSignalBoard(dependencies, boardId, readContext);
      const inspect = await preparePublicationSignalInspection(
        dependencies,
        actor,
        resource,
        boardId,
        commandAccessContext(accessContext, attempt),
      );
      const { value: source } = await moderationReadSnapshot(
        dependencies.pool,
        route,
        context.deadline,
        async (client) => ((await inspect(client, attempt.time)) ? await readSignal.run(client, parameters) : null),
      );
      if (!source) throw missing();
      const target = await retainPublicationSignalTarget(dependencies, boardId, source, readContext);
      if (!target) throw missing();
      const proof = await write.prepare!(attempt);
      if (!(await target())) throw missing();
      return { inspect, source, proof };
    },
    async authorize(tx, attempt, evidence) {
      const { inspect, source, proof } = evidence as {
        inspect: Awaited<ReturnType<typeof preparePublicationSignalInspection>>;
        source: NonNullable<Awaited<ReturnType<typeof readSignal.run>>>;
        proof: unknown;
      };
      if (!(await inspect(tx, attempt.time))) throw missing();
      const current = await readSignal.run(tx, parameters);
      if (
        !current ||
        current.post_id !== source.post_id ||
        current.thread_id !== source.thread_id ||
        current.revision_id !== source.revision_id
      )
        throw missing();
      if ((await write.authorize(tx, attempt, proof)) !== 'execute') throw write.denied();
      return 'execute';
    },
  };
  return runCommand(
    dependencies.pool,
    {
      ...principalCommandIdentity(actor),
      partition,
      deadline: context.deadline,
      clock: dependencies.clock,
      authorization,
      receipt: {
        kind,
        key: context.idempotencyKey,
        digest: requestDigest(kind, actor, { boardId, signalId }),
      },
    },
    async (tx, command) => {
      const written = await markReviewed.run(tx, { ...parameters, reviewed_at: authoritativeTimeValue(command.time) });
      if (!written?.reviewed_at) throw new ProblemError('conflict');
      return {
        value: { placeId, signalId, reviewedAt: written.reviewed_at },
        events: [
          {
            type: 'com.rezics.content.moderation.publication-signal-reviewed.v1',
            subject: boardId,
            data: { boardId, signalId },
          },
        ],
      };
    },
  );
}
