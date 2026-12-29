import type { Pool } from 'pg';
import { principalCommandIdentity, runCommand, type CommandOutcome } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { agentIdentityMaintenance } from './adapters/bind.ts';
import { type AgentClaim, ownerClaimActions } from './agent-claim-reads.ts';
import {
  AgentVerificationConflictError,
  claimChanged,
  penNameRoute,
  currentClaimLabel,
  declareAgentHistory,
  findClaim,
  insertClaim,
  validBylineLabel,
  type ClaimVisibility,
} from './agent-claim-store.ts';
import {
  AgentVerificationDeniedError,
  freshAccountAuthorization,
  globalCommandAuthorization,
  humanAccount,
  type VerificationAccount,
  type VerificationContext,
} from './agent-verification.ts';
import accountRead from './agent-verification-account-read.sql';
import close from './agent-claim-end.sql';
import change from './agent-claim-visibility.sql';

type Config = { pool: Pool; access: Access; clock(): Date };
export type ClaimChange =
  | { kind: 'visibility'; visibility: ClaimVisibility; expectedVisibility: ClaimVisibility }
  | { kind: 'release' }
  | { kind: 'revoke'; reason: string };

export async function createPenName(
  config: Config & { routeKey: Uint8Array },
  context: VerificationContext,
  request: { accountId: string; name: string; key: string },
): Promise<CommandOutcome<AgentClaim>> {
  const { accountId, key } = request;
  const { actor } = context;
  const accountRoute = routeOf(accountId);
  if (
    accountRoute === null ||
    actor.kind !== 'account' ||
    actor.accountId !== accountId ||
    actor.requestedBy !== null ||
    context.pool !== config.pool
  )
    throw new AgentVerificationDeniedError();
  const name = request.name.trim().normalize('NFC');
  if (Array.from(name).length > 80 || !validBylineLabel(name)) throw new ProblemError('invalid_request');
  const route = penNameRoute(config.routeKey, accountId);
  const partition = partitionOf(route);
  const id = newId(route);
  const subjectId = newId(route);
  const owner = freshAccountAuthorization(
    config.access,
    actor,
    accountId,
    'account:update',
    context,
    'secondary',
    partition,
  );
  const semantic = agentIdentityMaintenance();
  const kind = 'access.agent-claim.create';
  return semantic.runTerminalCommand<AgentClaim>(
    config.pool,
    {
      partition,
      ...principalCommandIdentity(actor),
      clock: config.clock,
      deadline: context.deadline,
      authorization: semantic.penNameProducer(owner, subjectId),
      receipt: { kind, key, digest: requestDigest(kind, actor, { accountId, name }) },
    },
    async (tx, { transactionId }) => {
      await partitionReadClient(tx, partitionOf(accountRoute));
      const account = await accountRead.run(tx, { route: accountRoute, account_id: accountId });
      if (!humanAccount(account as VerificationAccount | null, actor)) throw new AgentVerificationDeniedError();
      const events = await semantic.createPenNameSubject(tx, { accountId, subjectId, name, transactionId });
      events.push(claimChanged(accountId, id));
      await declareAgentHistory(tx, kind, accountId, events.length);
      const row = await insertClaim(
        tx,
        {
          id,
          accountId,
          subjectId,
          relationship: 'pen_name',
          visibility: 'private',
          origin: 'created',
        },
        transactionId,
      );
      return {
        value: { ...row, label: name, usable: true, viewerActions: ownerClaimActions('account:update') },
        events,
      };
    },
  );
}

export async function changeAgentClaim(
  config: Config,
  context: VerificationContext,
  input: { accountId: string; claimId: string; key: string },
  changeRequest: ClaimChange,
): Promise<CommandOutcome<{ claimId: string }>> {
  const { actor } = context;
  const { accountId, claimId, key } = input;
  const edit = { ...changeRequest };
  const route = routeOf(claimId);
  if (actor.kind !== 'account' || context.pool !== config.pool) throw new AgentVerificationDeniedError();
  if (route === null || routeOf(accountId) === null) throw new ProblemError('invalid_request');
  if (edit.kind === 'revoke' && (!edit.reason.trim() || Array.from(edit.reason).length > 500))
    throw new ProblemError('invalid_request');
  if (
    edit.kind === 'visibility' &&
    (edit.visibility === edit.expectedVisibility ||
      !['private', 'public'].includes(edit.visibility) ||
      !['private', 'public'].includes(edit.expectedVisibility))
  )
    throw new ProblemError('invalid_request');
  const partition = partitionOf(route);
  const authorization =
    edit.kind === 'revoke'
      ? globalCommandAuthorization(config.access, actor, context, partition)
      : freshAccountAuthorization(
          config.access,
          actor,
          accountId,
          actor.accountId === accountId ? 'account:update' : 'account:manage',
          context,
          'secondary',
          partition,
        );
  const kind = 'access.agent-claim.' + edit.kind;
  return runCommand(
    config.pool,
    {
      ...principalCommandIdentity(actor),
      partition,
      clock: config.clock,
      deadline: context.deadline,
      authorization,
      receipt: { kind, key, digest: requestDigest(kind, actor, { accountId, claimId, edit }) },
    },
    async (tx, { transactionId }) => {
      const fields = { route, account_id: accountId, claim_id: claimId, transaction_id: transactionId };
      const claim = await findClaim(tx, accountId, claimId);
      if (!claim) throw new AgentVerificationConflictError();
      // Hiding a relationship and ending it remain available even if the target was removed.
      if (edit.kind === 'visibility' && edit.visibility === 'public') {
        const subjects = await agentIdentityMaintenance().readClaimSubjects(tx, [claim.subjectId]);
        if (!currentClaimLabel(claim.relationship, subjects.get(claim.subjectId)))
          throw new AgentVerificationConflictError();
      }
      await declareAgentHistory(tx, kind, accountId);
      const saved =
        edit.kind === 'visibility'
          ? await change.run(tx, {
              ...fields,
              expected_visibility: edit.expectedVisibility,
              visibility: edit.visibility,
            })
          : await close.run(tx, {
              ...fields,
              kind: edit.kind === 'release' ? 'released' : 'revoked',
            });
      if (!saved || (Array.isArray(saved) && !saved.length)) throw new AgentVerificationConflictError();
      // Only the erasable decision receipt carries the reviewer’s reason. Both
      // its audience and retention are the same as for a canonical revocation.
      const value = edit.kind === 'revoke' ? { accountId, claimId, reason: edit.reason } : { claimId };
      return { value, events: [claimChanged(accountId, claimId)] };
    },
  );
}
