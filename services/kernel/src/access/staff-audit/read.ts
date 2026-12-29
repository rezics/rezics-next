import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { authoritativeTimeValue, mintReadTime, releaseOperationalTime } from '../../command/command.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { readNativePartitionCoverage } from '../../partition/partition.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../../tokens/list-cursor.ts';
import type { KeyRing } from '../../tokens/seal.ts';
import { accessCheck, AuthenticationError, type Access, type Actor } from '../check.ts';
import { within } from '../deadline.ts';
import { PlatformClosedError } from '../contract/index.ts';
import { GLOBAL_CONTEXT } from '../gates/catalogue.ts';
import { withManagementReadConnection, withManagementReadSnapshot } from '../management-read-connection.ts';
import { CommandUnavailableError, requireAccessDeadline, throwAccessUnavailable } from '../unavailable.ts';
import { staffAuditPage, type AuditKey, type StaffAuditQuery } from './source.ts';

export const auditAction = 'staff:read_audit';
export const auditPath = '/v1/platform/staff/audit';
export type AuditDependencies = { pool: Pool; access: Access; clock: () => Date; cursorKeys: KeyRing };

/** The history permission admits only the operation summary. Verification
 * decision text additionally requires the current native review capability. */
export async function readStaffAudit(deps: AuditDependencies, actor: Actor, query: StaffAuditQuery, deadline: number) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const { pool, access, cursorKeys } = deps;
  const limit = query.limit ?? 20;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    (query.from && query.until && Date.parse(query.from) >= Date.parse(query.until))
  )
    throw new ProblemError('invalid_request');

  try {
    const time = await withManagementReadConnection(pool, deadline, (client) => mintReadTime(client, deps.clock, pool));
    try {
      const at = new Date(authoritativeTimeValue(time));
      const permitted = async (action: string) => {
        const check = await within(deadline, () =>
          accessCheck(access, actor, action, GLOBAL_CONTEXT, { pool, deadline, time }),
        );
        return withManagementReadConnection(pool, deadline, (client) => check(client, time));
      };
      const requireAudit = async () => {
        if (!(await permitted(auditAction))) throw new ProblemError('forbidden');
      };
      const canSeeReasons = async () => {
        const clientAction = 'account:verify_agent';
        if (!actor.scopes.includes(clientAction) || !(await permitted(clientAction))) return false;
        try {
          const { admitGroup } = await import('../gates/admission.ts');
          await admitGroup({
            pool,
            actor,
            access: () => access,
            group: 'agent_verification',
            clientAction,
            deadline,
            clock: () => at,
          });
          return true;
        } catch (error) {
          if (error instanceof PlatformClosedError) return false;
          throw error;
        }
      };
      await requireAudit();
      const reasons =
        (!query.action ||
          query.action.startsWith('access.agent-verification.') ||
          query.action === 'access.agent-claim.revoke') &&
        (await canSeeReasons());
      const { items, next, generation } = await withManagementReadSnapshot(pool, deadline, async (client) => {
        const generation = await readNativePartitionCoverage(client);
        if (!generation) throw new ProblemError('partition_unavailable');
        const binding: ListCursorBinding = {
          route: `GET ${auditPath}`,
          viewer: actor.accountId,
          query: {
            limit,
            generation,
            actorId: query.actorId ?? null,
            targetId: query.targetId ?? null,
            action: query.action ?? null,
            from: query.from ?? null,
            until: query.until ?? null,
            credential: createHash('sha256')
              .update(JSON.stringify([actor.clientId, actor.requestedBy, actor.authnEpoch, [...actor.scopes].sort()]))
              .digest('hex'),
          },
        };
        let after: AuditKey | null = null;
        if (query.cursor !== undefined) {
          const decoded = await decodeListCursor(cursorKeys, binding, query.cursor, at);
          if (!decoded.ok || decoded.epoch !== 1 || decoded.after.length !== 3)
            throw new ProblemError('invalid_cursor');
          const [key, transaction, partition] = decoded.after;
          if (typeof key !== 'string' || typeof transaction !== 'string' || typeof partition !== 'number')
            throw new ProblemError('invalid_cursor');
          after = { at: key, transaction, partition };
        }
        const page = await staffAuditPage(client, query, after, reasons);
        const next = page.continuation
          ? await encodeListCursor(cursorKeys, binding, { epoch: 1, after: page.continuation }, at)
          : null;
        return { generation, items: page.items, next };
      });
      if (items.some(({ reason }) => reason !== null) && !(await canSeeReasons())) {
        for (const item of items) item.reason = null;
      }
      if ((await withManagementReadConnection(pool, deadline, readNativePartitionCoverage)) !== generation)
        throw new ProblemError('partition_unavailable');
      await requireAudit();
      requireAccessDeadline(deadline);
      return { viewerId: actor.accountId, items, next };
    } finally {
      releaseOperationalTime(time);
    }
  } catch (error) {
    if (error instanceof ProblemError || error instanceof CommandUnavailableError) throw error;
    throwAccessUnavailable(error, deadline);
    throw new ProblemError('dependency_unavailable');
  }
}
