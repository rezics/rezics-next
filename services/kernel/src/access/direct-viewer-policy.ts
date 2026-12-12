import { directViewerPolicy } from './policy-core.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import type { AccessClient, ReadDecisions } from '../request/access.ts';
import { deadlineClient, within } from './deadline.ts';
import { GLOBAL_CONTEXT } from './gates/catalogue.ts';
import { AccessUnavailableError, requireAccessDeadline } from './unavailable.ts';
import packet from './direct-viewer-policy.sql';

type Request = Readonly<{
  time: AuthoritativeTime;
  type: string;
  ids: readonly string[];
  actions: readonly string[];
  readAction: string;
  eligibility: Readonly<Record<string, boolean>>;
}>;
type Answers = Map<string, Readonly<Record<string, { allowed: boolean }>>>;
type Reader = (client: AccessClient, request: Request) => Promise<Answers> | undefined;
type Action = { action: string; grant_roles: readonly string[]; reach: boolean };
type Point = {
  action: string;
  id: string;
  denied: boolean;
  directGrant: boolean;
  roleGrant: boolean;
  deadlineLive: boolean;
  assignmentValid: boolean;
};

// Only the handle issued by the factory is used by the viewer. Never share answers or a checkout.
const readers = new WeakMap<ReadDecisions, Reader>();
export function installDirectViewerReader(handle: ReadDecisions, read: Reader) {
  readers.set(handle, read);
}
export function directViewerReader(handle: ReadDecisions) {
  return readers.get(handle);
}

function subject(row: Point) {
  return {
    actionGrant: row.directGrant,
    resourceRoleGrant: row.roleGrant,
    ownAccount: false,
    authenticatedBenefit: false,
  };
}

export function ordinaryViewerActions(
  client: AccessClient,
  request: Request,
  actions: readonly Action[],
  evaluate: ReturnType<typeof directViewerPolicy>,
  actor: string,
  scopes: readonly string[],
  deadline: number,
  databaseDeadline: string,
): Promise<Answers> {
  return within(deadline, async () => {
    const { type, time, ids, readAction, eligibility } = request;
    const rows = await packet.run(deadlineClient(client, deadline), {
      actor,
      platform: GLOBAL_CONTEXT.id,
      at: authoritativeTimeValue(time),
      ids: [...ids],
      actions: JSON.stringify(actions),
      deadline: databaseDeadline,
    });
    requireAccessDeadline(deadline);
    const points = new Map<string, Point>();
    const expected = actions.length * ids.length + actions.filter((a) => a.reach).length;
    if (rows.length !== expected) throw new AccessUnavailableError('overloaded');
    for (const row of rows) {
      if (row.live !== true || row.deadlineLive !== true || row.assignmentValid !== true || typeof row.denied !== 'boolean' ||
          typeof row.directGrant !== 'boolean' || typeof row.roleGrant !== 'boolean' ||
          typeof row.action !== 'string' || typeof row.id !== 'string')
        throw new AccessUnavailableError('overloaded');
      const key = JSON.stringify([row.action, row.id]);
      if (points.has(key)) throw new AccessUnavailableError('overloaded');
      points.set(key, {
        action: row.action, id: row.id, denied: row.denied,
        directGrant: row.directGrant, roleGrant: row.roleGrant,
        deadlineLive: row.deadlineLive, assignmentValid: row.assignmentValid,
      });
    }
    const point = (action: string, id: string) => {
      const value = points.get(JSON.stringify([action, id]));
      if (!value) throw new AccessUnavailableError('overloaded');
      return value;
    };
    const results: Answers = new Map();
    for (const { action, reach } of actions) {
      const global = reach ? point(action, GLOBAL_CONTEXT.id) : undefined;
      const scope = scopes.includes(action);
      const decisions: Record<string, { allowed: boolean }> = Object.create(null);
      for (const id of ids) {
        const local = point(action, id);
        const decision = evaluate(
          action, type,
          {
            standing: true, assignment: local.assignmentValid, deadlineLive: local.deadlineLive, scope,
            localDenial: local.denied, publicFloor: action === readAction && eligibility[id] === true,
            actor: subject(local),
            ...(global ? { global: { denial: global.denied, actor: subject(global) } } : {}),
          },
        );
        decisions[id] = { allowed: decision.decision === 'allow' };
      }
      results.set(action, decisions);
    }
    authoritativeTimeValue(time);
    requireAccessDeadline(deadline);
    return results;
  });
}
