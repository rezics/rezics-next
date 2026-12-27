import { nativeQueryValues } from '../database/native-source-query.ts';
import { appendSql, bindSqlOperands } from '../database/pg-parameters.ts';
import type { Access, AccessClient, AccessContext, Actor } from '../request/access.ts';
import { accessCheck } from './check.ts';
import type { PreparedEligibilityVerify, ReadEligibilityPoint } from './eligibility.ts';
import permission from './permission-check.sql';
import anonymous from './permission-check-anonymous.sql';

// Choose the plan before the standard question is read. The actual Access
// preparation still performs all identity, expiry and resource checks.
type Available = (actor: Actor, pool: AccessContext['pool']) => boolean;
const definitionReaders = new WeakMap<Access, Available>();
export function installDefinitionPoint(access: Access, available: Available) {
  const { prepare, authorize } = access;
  definitionReaders.set(
    access,
    (actor, pool) => access.prepare === prepare && access.authorize === authorize && available(actor, pool),
  );
}

export function supportsDefinitionPoint(
  access: Access,
  actor: Actor,
  pool: AccessContext['pool'],
  check: typeof accessCheck,
) {
  return check === accessCheck && definitionReaders.get(access)?.(actor, pool) === true;
}

// Correlate only the existing floor operand. All grant keys, T, scope handling
// and deadlines remain owned by the installed permission evaluator.
type Formula = typeof permission | typeof anonymous;
type Observation = { floor: boolean; rows: Awaited<ReturnType<Formula['run']>> };
function currentFormula(query: Formula) {
  if (!query.params.includes('floor')) throw new Error('Missing public floor operand');
  const operands = query.params.map((name, index) => {
    const slot = '$' + (index + 1);
    return name === 'floor' ? '(' + slot + '::boolean AND owner_point.public_floor)' : slot;
  });
  return bindSqlOperands(query.sql.trim().replace(/;$/, ''), operands);
}

const plans = new Map<Formula, string>();
export async function readPermissionPoint(
  client: AccessClient,
  verify: NonNullable<PreparedEligibilityVerify['point']>,
  input: Parameters<typeof permission.run>[1],
  at: string,
  scoped: boolean,
) {
  const query = input.anonymous ? anonymous : permission;
  let consumed = false;
  const result: { observation?: Observation } = {};
  const read: ReadEligibilityPoint = async <Row>(
    text: string,
    operands: readonly unknown[],
    projection?: 'identity',
  ) => {
    if (consumed) throw new Error('Repeated eligibility point');
    consumed = true;
    let formula = plans.get(query);
    if (!formula) {
      formula = currentFormula(query);
      plans.set(query, formula);
    }
    const values: unknown[] = input.anonymous
      ? nativeQueryValues(anonymous, input)
      : nativeQueryValues(permission, input);
    const owner = appendSql(values, text, operands);
    const grant = values.push(scoped);
    // Materialize the owner observation first. A missing anchor or a veto
    // cannot turn into a grant. Keep the original formula's wire projection.
    const { rows } = await client.query<(string | null)[]>({
      // A connection may serve both the full head and the narrow identity.
      name: `access_${input.action}_${input.anonymous ? 'anonymous' : 'direct'}_${projection ? 'identity_' : ''}point_v1`,
      text: `WITH eligible AS MATERIALIZED (${owner})
        SELECT row_to_json(owner_point)::text, decision.*
        FROM eligible owner_point
        CROSS JOIN LATERAL (${formula}) decision
        WHERE owner_point.public_floor OR $${grant}::boolean`,
      values,
      rowMode: 'array',
      types: { getTypeParser: () => (value: string) => value },
    });
    if (!rows.length) return null;
    const row = rows[0];
    if (rows.length !== 1 || !row?.[0]) throw new Error('Invalid eligibility point');
    const data = JSON.parse(row[0]);
    if (typeof data.public_floor !== 'boolean') throw new Error('Missing eligibility floor');
    result.observation = { floor: data.public_floor, rows: query['~standard'].query.decode([row.slice(1)]) };
    return data as Row;
  };
  const floor = await verify(client, at, read);
  const observation = result.observation;
  return observation && observation.floor === floor ? observation : null;
}
