import { createHash } from 'node:crypto';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { Access, AccessClient, AccessContext, AccountActor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readActionGrantOperands } from './action-grant-operands.ts';
import { accessCheck } from './check.ts';
import { readActionGrantCandidates } from './current-action-grant-candidates.ts';
import { accessRoot } from './derived-access.ts';
import { PLATFORM_RESOURCE } from './governance-reach.ts';
import { readResourceDenialFrontier } from './resource-denial-frontier.ts';
import { readResourceRoleCandidates } from './resource-role-candidates.ts';
import { resourceRoleCatalogue } from './resource-roles.ts';
import { AccessUnavailableError } from './unavailable.ts';

type Candidate = Readonly<{ route: number; resourceId: string }>;
type After = readonly [route: number, resourceId: string];
export type ModerationAccessCandidates =
  | { status: 'unavailable' }
  | Readonly<{
      status: 'ready';
      mode: 'inventory' | 'grants';
      epoch: string;
      validUntil: number;
      items: readonly Candidate[];
      next: After | null;
    }>;
const unavailable = { status: 'unavailable' } as const;
const action = 'moderation:read_reports';
const noCandidates = { status: 'ready', items: [], next: null, epoch: 'none', validUntil: null } as const;

function sortCandidates(left: Candidate, right: Candidate): number {
  return (
    left.route - right.route || (left.resourceId < right.resourceId ? -1 : left.resourceId > right.resourceId ? 1 : 0)
  );
}

async function observeSources(
  client: AccessClient,
  selection: Parameters<typeof readActionGrantCandidates>[1],
  grantRoles: readonly string[],
  grantScope: boolean,
) {
  const direct = grantScope ? await readActionGrantCandidates(client, selection) : noCandidates;
  if (direct.status !== 'ready') return null;
  const roles =
    grantScope && grantRoles.length
      ? await readResourceRoleCandidates(client, { ...selection, grantRoles })
      : noCandidates;
  if (roles.status !== 'ready') return null;
  const denial = await readResourceDenialFrontier(client, selection);
  if (!denial) return null;
  return {
    direct,
    roles,
    witness: [selection.action, direct.epoch, roles.epoch, denial.epoch],
    validUntil: Math.min(direct.validUntil ?? Infinity, roles.validUntil ?? Infinity, denial.validUntil ?? Infinity),
  };
}

/** Combine the bounded native authority inputs. Only the Content owner can turn
 * the returned references into disclosed Board destinations.
 */
export async function readModerationAccessCandidates(
  access: Access,
  input: Readonly<{
    actor: AccountActor;
    context: AccessContext;
    at: AuthoritativeTime;
    after: After | null;
    limit: number;
  }>,
): Promise<ModerationAccessCandidates> {
  const { actor, context, at, after, limit } = input;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    (after && (after.length !== 2 || routeOf(after[1]) !== after[0]))
  )
    throw new TypeError('Invalid moderation candidate selection');
  const root = accessRoot(access);
  const time = Date.parse(authoritativeTimeValue(at));
  const operands = await readActionGrantOperands(root, { actor, action, time: at, context });
  if (!operands || !Number.isFinite(time)) return unavailable;
  const bound = { ...context, time: at };
  const global = operands.globalReach ? await accessCheck(root, actor, action, PLATFORM_RESOURCE, bound) : undefined;
  const mountedRoles = [...(resourceRoleCatalogue(root)?.roles ?? [])];
  return withBoundedReadOnlyTransaction(
    context.pool,
    context.deadline,
    async (client): Promise<ModerationAccessCandidates> => {
      const inventory = global ? await global(client, at) : false;
      const selection = {
        subjects: operands.subjects,
        at,
        after: inventory ? null : after,
        limit: inventory ? 1 : limit,
      };
      const reports = await observeSources(client, { ...selection, action }, operands.grantRoles, true);
      if (!reports) return unavailable;
      const disclosure = [];
      for (const readAction of ['board:read', 'realm:read']) {
        const grantRoles = mountedRoles.filter(([, actions]) => actions.includes(readAction)).map(([role]) => role);
        const scope = await observeSources(
          client,
          { ...selection, action: readAction, after: null, limit: 1 },
          grantRoles,
          actor.scopes.includes(readAction),
        );
        if (!scope) return unavailable;
        disclosure.push(scope);
      }
      const validUntil = Math.min(
        operands.validUntil,
        reports.validUntil,
        ...disclosure.map((scope) => scope.validUntil),
      );
      if (validUntil <= time) return unavailable;
      const mode = inventory ? 'inventory' : 'grants';
      const epoch = createHash('sha256')
        .update(
          JSON.stringify([mode, operands.operandWitness, reports.witness, ...disclosure.map((scope) => scope.witness)]),
        )
        .digest('base64url');
      if (inventory) return { status: 'ready', mode, epoch, validUntil, items: [], next: null };

      const { direct, roles } = reports;
      const candidates = [
        ...new Map([...direct.items, ...roles.items].map((candidate) => [candidate.resourceId, candidate])).values(),
      ].sort(sortCandidates);
      const items = candidates.slice(0, limit);
      const last = items.at(-1);
      const more = candidates.length > limit || direct.next !== null || roles.next !== null;
      if (more && !last) return unavailable;
      return {
        status: 'ready',
        mode,
        epoch,
        validUntil,
        items,
        next: more && last ? [last.route, last.resourceId] : null,
      };
    },
    { deadlineError: () => new AccessUnavailableError('deadline') },
  );
}
