import { createHash } from 'node:crypto';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import type { Access, AccessClient, AccessContext, AccountActor } from '../request/access.ts';
import { accessRoot } from './derived-access.ts';
import type { GrantSubject } from './grant-subject.ts';

export type ActionGrantMembership = Readonly<{
  accountId: string;
  subject: Extract<GrantSubject, { kind: 'organization' | 'realm' }>;
  member: boolean;
  valid: string;
}>;
export type ActionGrantOperandFacts = Readonly<{
  time: AuthoritativeTime;
  principalId: string | null;
  assignmentValid: string | null;
  memberships: readonly ActionGrantMembership[];
  grantRoles: readonly string[];
  globalReach: boolean;
}>;
export type ActionGrantOperands = ActionGrantOperandFacts &
  Readonly<{
    subjects: readonly GrantSubject[];
    credentialValidUntil: number;
    validUntil: number;
    operandWitness: string;
  }>;

export type ActionGrantOperandInput = Readonly<{
  actor: AccountActor;
  action: string;
  time: AuthoritativeTime;
  context: AccessContext;
}>;
type Read = (input: ActionGrantOperandInput) => Promise<ActionGrantOperands | null>;
const readers = new WeakMap<Access, Read>();

export function installActionGrantOperandReader(access: Access, read: Read): void {
  if (accessRoot(access) !== access || readers.has(access))
    throw new Error('Invalid action grant operand installation');
  readers.set(access, read);
}

/** Native first observation for candidate preparation. The caller retains the
 * original operand facts and uses ordinary exact Access for disclosure.
 */
export function readActionGrantOperands(
  access: Access,
  input: ActionGrantOperandInput,
): Promise<ActionGrantOperands | null> {
  return readers.get(accessRoot(access))?.(input) ?? Promise.resolve(null);
}

/** Validate every positive and negative range at the exact native instant. A
 * negative proof's lower bound is minted for the read, so bind its upper only.
 */
export async function observeActionGrantOperandRanges(client: AccessClient, facts: ActionGrantOperandFacts) {
  const memberships = facts.memberships;
  const assignment = facts.assignmentValid;
  const ranges = [...memberships.map(({ valid }) => valid), ...(assignment ? [assignment] : [])];
  const positive = [...memberships.map(({ member }) => member), ...(assignment ? [true] : [])];
  const result = await client.query<{ current: boolean; boundary: string | null; intervals: string[] }>(
    `SELECT COALESCE(bool_and(valid @> $3::timestamptz),true) AS current,
       (min(upper(valid)) FILTER (WHERE isfinite(upper(valid))))::text AS boundary,
       COALESCE(array_agg(CASE WHEN positive THEN valid::text ELSE COALESCE(upper(valid)::text,'') END
         ORDER BY ordinal),ARRAY[]::text[]) AS intervals
     FROM unnest($1::tstzrange[],$2::boolean[]) WITH ORDINALITY AS p(valid,positive,ordinal)`,
    [ranges, positive, authoritativeTimeValue(facts.time)],
  );
  const row = result.rows[0];
  if (!row?.current || row.intervals.length !== ranges.length) return null;
  const validUntil = row.boundary === null ? Infinity : Date.parse(row.boundary);
  if (Number.isNaN(validUntil)) return null;
  const members = memberships
    .map(({ accountId, subject, member }, index) =>
      JSON.stringify([accountId, subject.kind, subject.id, subject.role, member, row.intervals[index]]),
    )
    .sort();
  const witness = createHash('sha256')
    .update(
      JSON.stringify([
        facts.principalId,
        assignment ? row.intervals.at(-1) : null,
        members,
        [...facts.grantRoles].sort(),
        facts.globalReach,
      ]),
    )
    .digest('hex');
  return { validUntil, witness };
}
