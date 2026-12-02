import { createHash } from 'node:crypto';
import type { KernelClock } from '../clock.ts';
import { authoritativeTimeValue, mintReadTime, releaseOperationalTime } from '../command/command.ts';
import { withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { Access, AccessContext, AccountActor } from '../request/access.ts';
import { readActionGrantOperands } from './action-grant-operands.ts';
import { readActionGrantCandidates } from './current-action-grant-candidates.ts';
import { readResourceDenialFrontier } from './resource-denial-frontier.ts';
import { readResourceRoleCandidates } from './resource-role-candidates.ts';
import { AccessUnavailableError, requireAccessDeadline } from './unavailable.ts';

const action = 'subject:read';
const deadlineError = () => new AccessUnavailableError('deadline');

/** Observe the reader's native grant inputs. Geo and Semantic retain their own current disclosure checks. */
export async function readGeoSearchReaderCut(
  access: Access,
  actor: AccountActor,
  context: Pick<AccessContext, 'pool' | 'deadline'>,
  clock: KernelClock,
): Promise<{ basis: string; validUntil: number } | null> {
  const { pool, deadline } = context;
  if (!actor.scopes.includes(action)) return null;
  const at = await withBoundedReadConnection(pool, deadline, (client) => mintReadTime(client, clock, pool), {
    deadlineError,
  });
  try {
    const time = Date.parse(authoritativeTimeValue(at));
    if (!Number.isFinite(time)) return null;
    const readOperands = () => readActionGrantOperands(access, { actor, action, time: at, context });
    const operands = await readOperands();
    if (!operands) return null;
    const source = await withBoundedReadOnlyTransaction(
      pool,
      deadline,
      async (client) => {
        const selection = { action, subjects: operands.subjects, at, after: null, limit: 1 };
        const direct = await readActionGrantCandidates(client, selection);
        if (direct.status !== 'ready') return null;
        const roles = await readResourceRoleCandidates(client, { ...selection, grantRoles: operands.grantRoles });
        if (roles.status !== 'ready') return null;
        const denial = await readResourceDenialFrontier(client, selection);
        return denial ? [direct, roles, denial] : null;
      },
      { deadlineError },
    );
    if (!source) return null;
    const current = await readOperands();
    if (!current || current.operandWitness !== operands.operandWitness) return null;
    const validUntil = Math.min(
      operands.validUntil,
      current.validUntil,
      operands.credentialValidUntil,
      current.credentialValidUntil,
      ...source.map((value) => value.validUntil ?? Infinity),
    );
    requireAccessDeadline(deadline);
    if (!Number.isFinite(validUntil) || validUntil <= Math.max(time, clock().getTime())) return null;
    const basis = createHash('sha256')
      .update(
        JSON.stringify([
          action,
          actor.accountId,
          actor.clientId,
          actor.requestedBy,
          actor.authnEpoch,
          operands.operandWitness,
          source.map((value) => [value.epoch, value.validUntil]),
        ]),
      )
      .digest('base64url');
    return { basis, validUntil };
  } finally {
    releaseOperationalTime(at);
  }
}
