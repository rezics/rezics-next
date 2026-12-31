import { getPackage } from './objects/model.ts';
import type { InteractiveRequest, InteractiveTarget } from '@rezics/operations/interactive-post';
import { exposureGrantPrincipalId } from '../../access/contract/index.ts';
import {
  AppliedCommandResponseError,
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
  type CommandTransaction,
} from '../../command/command.ts';
import { requestDigest } from '../../command/request.ts';
import type { AccountActor } from '../../request/access.ts';
import { partitionOf } from '../../route/route.ts';
import { readAccount, resourceAuthorization, shareAccount } from '../access-port.ts';
import { lockErasureFence } from '../erasure-fence.ts';
import { withTime } from '../video/authority.ts';
import { read, requireVideoHomes } from '../video/database.ts';
import { denied, missing, route, unavailable } from '../video/model.ts';
import {
  destinationThread,
  prepareDestination,
  publicationAuthority,
  type Dependencies,
  type Destination,
} from './authority.ts';
import { authorGates, prepareInteractiveGates, requireInteractiveGates, reviewGates } from './gates.ts';
import {
  changeInteractiveObject,
  interactiveStatus,
  peekInteractivePackage,
  prepareInteractiveObject,
  type PreparedInteractiveObject,
} from './objects.ts';
import {
  decidePair,
  prepareSelection,
  readSelection,
  submission,
  submitPair,
  summary,
  type Submission,
} from './submissions.ts';

export type Write = 'begin' | 'append' | 'seal' | 'cancel' | 'submit' | 'decide' | 'withdraw';
export type Command = { [K in Write]: { op: K; input: InteractiveRequest[K] } }[Write];

async function resolveAuthority(deps: Dependencies, actor: AccountActor, command: Command, deadline: number) {
  const { op, input } = command;
  if (op === 'decide') {
    const row = await read(deps.pool, deadline, (db) => submission(db, input.approvalId));
    if (row.author_id === actor.accountId || row.state === 'withdrawn') missing();
    return { action: 'moderation:takedown', resource: { id: row.place_id, route: route(row.place_id) } };
  }
  if (op === 'cancel' || op === 'withdraw') {
    return { action: 'account:read', resource: { id: actor.accountId, route: route(actor.accountId) } };
  }
  let target: InteractiveTarget;
  if (op === 'begin' || op === 'submit') target = input.target;
  else {
    const upload = await peekInteractivePackage(deps, input.packageVersionId, deadline);
    if (upload.ownerId !== actor.accountId) missing();
    target = upload.target;
  }
  return { ...publicationAuthority(target), target };
}

async function fence(db: CommandTransaction, actor: AccountActor, home: string, author?: string) {
  const principal = actor.requestedBy ? (exposureGrantPrincipalId(actor.requestedBy) ?? denied()) : actor.accountId;
  for (const id of [...new Set([actor.accountId, principal, author ?? actor.accountId])].sort()) {
    await requireVideoHomes(db, id, home);
    await shareAccount(db, id);
    if (await lockErasureFence(db, id)) denied();
  }
}

export async function changeInteractive(
  deps: Dependencies,
  actor: AccountActor,
  command: Command,
  deadline: number,
  key: string,
) {
  const { op, input } = command;
  const gates = op === 'decide' ? reviewGates : authorGates;
  const owner = actor.accountId;
  await withTime(deps, deadline, undefined, (time) => requireInteractiveGates(deps, actor, gates, deadline, time));
  const anchor = await resolveAuthority(deps, actor, command, deadline);
  const home =
    op === 'begin'
      ? destinationThread(deps, actor, input.target)
      : 'approvalId' in input
        ? input.approvalId
        : input.packageVersionId;
  const partition = partitionOf(route(home));
  const kind = 'content.interactive.' + op;
  let prepared: PreparedInteractiveObject | undefined;
  let gate: Awaited<ReturnType<typeof prepareInteractiveGates>>;
  let destination: Awaited<ReturnType<typeof prepareDestination>> | undefined;
  let selection: Awaited<ReturnType<typeof prepareSelection>> | undefined;
  let place: Destination | undefined;
  let review: Submission | undefined;
  const native = resourceAuthorization({
    access: deps.access,
    actor,
    action: anchor.action,
    context: { pool: deps.pool, deadline, partition },
    anchor: {
      resource: anchor.resource,
      async validate(db) {
        if (destination) {
          await destination(db);
          return true;
        }
        if (selection) {
          await selection(db);
          return true;
        }
        return !!(await readAccount(db, route(owner), owner));
      },
    },
  });
  const authorization: CommandAuthorization = {
    ...native,
    async prepare(attempt) {
      const time = attempt.time;
      gate = await prepareInteractiveGates(deps, actor, gates, deadline, time);
      if ('target' in anchor && anchor.target)
        destination = await prepareDestination(deps, actor, anchor.target, deadline, time, attempt);
      if (op === 'decide' || op === 'withdraw')
        selection = await prepareSelection(
          deps,
          actor,
          op === 'decide' ? 'reviewer' : 'author',
          input.approvalId,
          deadline,
          time,
        );
      const proof = await native.prepare!(attempt);
      if ((op === 'append' || op === 'seal') && !prepared) {
        await requireInteractiveGates(deps, actor, gates, deadline, time);
        await read(deps.pool, deadline, (db) => destination!(db));
        prepared = await prepareInteractiveObject(deps, owner, command, deadline);
      }
      return proof;
    },
    async authorize(db, attempt, proof) {
      await gate(db);
      const mode = await native.authorize(db, attempt, proof);
      if (destination) place = await destination(db);
      if (selection) review = await selection(db);
      if ('packageVersionId' in input) {
        await getPackage(db, input.packageVersionId, owner);
      }
      return mode;
    },
  };
  const result = await runCommand<{ id: string }>(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition,
      deadline,
      clock: deps.clock,
      authorization,
      receipt: { kind, key, digest: requestDigest(kind, actor, input) },
    },
    async (db, { time }) => {
      const at = authoritativeTimeValue(time);
      await fence(db, actor, home, review?.author_id);
      if (op === 'begin' && !deps.interactiveStore) unavailable();
      const id =
        op === 'submit'
          ? await submitPair(db, actor, input, place!, at)
          : op === 'decide' || op === 'withdraw'
            ? await decidePair(db, actor, review!, input, at)
            : await changeInteractiveObject(
                db,
                owner,
                op === 'begin' ? { op, input: { ...input, threadId: home } } : command,
                at,
                prepared,
              );
      return { value: { id }, events: [{ type: 'com.rezics.content.interactive.changed.v1', subject: id, data: {} }] };
    },
  );
  try {
    const { id } = result.value;
    if (op === 'decide' || op === 'submit' || op === 'withdraw')
      return await readSelection(deps, actor, op === 'decide' ? 'reviewer' : 'author', id, deadline, false, summary);
    const status = await interactiveStatus(deps, owner, id, deadline);
    await withTime(deps, deadline, undefined, (time) => requireInteractiveGates(deps, actor, gates, deadline, time));
    return status;
  } catch (error) {
    throw new AppliedCommandResponseError(error);
  }
}
