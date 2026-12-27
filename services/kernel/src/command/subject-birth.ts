import type { Pool, PoolClient } from 'pg';
import { isPostgresServerError } from '../database/bounded-read-lifetime.ts';
import type { AuthoritativeTime, CommandAuthorization, CommandTransaction } from './command.ts';

type Operation = () => Promise<unknown>;
type Owner =
  | 'grants'
  | 'identity'
  | 'facts'
  | 'components'
  | 'factsAndComponents'
  | 'history'
  | 'canonicalCoverage'
  | 'initialHolder';
type Installation = {
  readonly epoch: number;
  readonly position: bigint;
  operations?: Partial<Record<Owner, Operation>>;
};
const eligible = new WeakSet<CommandTransaction>();
export function offerSubjectBirth(tx: CommandTransaction): void {
  eligible.add(tx);
}

const installations = new WeakMap<CommandTransaction, Installation>();

/** An exact home and expected next position from the live writer snapshot.
 * The actual fence has to return both before this transaction may commit.
 */
export function prepareSubjectBirth(tx: CommandTransaction, epoch: number, position: bigint): void {
  if (!eligible.delete(tx)) return;
  if (!Number.isSafeInteger(epoch) || position < 1n || installations.has(tx))
    throw new TypeError('Invalid Subject writer point');
  installations.set(tx, { epoch, position });
}

/** Semantic opts in only after validating all targets and opening this
 * original's unique Subject, revision, Source set and erasure enrollment.
 */
export function beginSubjectBirthInstall(tx: CommandTransaction): boolean {
  const install = installations.get(tx);
  if (!install) return false;
  if (install.operations) throw new TypeError('Repeated Subject installation');
  install.operations = {};
  return true;
}

export function subjectBirthInstall(tx: CommandTransaction) {
  const install = installations.get(tx);
  if (!install?.operations) return;
  return { epoch: install.epoch, position: install.position, operations: install.operations };
}

export function orderedSubjectBirth(operations: Partial<Record<Owner, Operation>>): Operation[] {
  const { grants, identity, facts, components, factsAndComponents, history } = operations;
  if (!grants || !identity || !history) throw new TypeError('Incomplete Subject installation');
  if (factsAndComponents) {
    if (facts || components || operations.canonicalCoverage || operations.initialHolder)
      throw new TypeError('Conflicting Subject installation');
    return [grants, identity, factsAndComponents, history];
  }
  if (!facts || !components) throw new TypeError('Incomplete Subject installation');
  return [grants, identity, facts, components, history];
}

/** The native direct projection could not be proved. Roll back *all*
 * provisional writes and re-enter the general owner path with fresh authority.
 */
export class IndirectSubjectBirth extends Error {}

/** Each operation must dispatch its sole parameterized statement before
 * yielding. pg runs them in submission order on the one serializable writer.
 * An earlier abort can produce 25P02 in every following operation. Drain all
 * of them, report the first failure and never include a terminal command.
 */
export async function submitSubjectBirth(operations: readonly Operation[]): Promise<void> {
  const issued: Promise<unknown>[] = [];
  try {
    for (const operation of operations) issued.push(operation());
  } catch (error) {
    issued.push(Promise.reject(error));
  }
  let indirect: IndirectSubjectBirth | undefined;
  for (const outcome of await Promise.allSettled(issued)) {
    if (outcome.status !== 'rejected') continue;
    // Only a native rejection already classified by the owner explains subsequent
    // aborted statements. A client-side decline cannot excuse a server failure.
    if (
      isPostgresServerError(indirect?.cause) &&
      isPostgresServerError(outcome.reason) &&
      outcome.reason.code === '25P02'
    )
      continue;
    if (!(outcome.reason instanceof IndirectSubjectBirth)) throw outcome.reason;
    indirect ??= outcome.reason;
  }
  if (indirect) throw indirect;
}

type Admission = (client: PoolClient, clock: Promise<AuthoritativeTime>) => Promise<AuthoritativeTime>;
const sessions = new WeakMap<Admission, (time: AuthoritativeTime) => boolean>();
const admissions = new WeakMap<CommandAuthorization, { pool: Pool; prepare: Admission }>();
export function bindSubjectAdmission(authorization: CommandAuthorization, pool: Pool, prepare: Admission) {
  admissions.set(authorization, { pool, prepare });
}

/** The mounted owner may retain only this exact unwrapped admission. Its
 * first read must prove that all subsequent preparation is local and bounded. */
export function offerSubjectSession(
  authorization: CommandAuthorization,
  pool: Pool,
  local: (time: AuthoritativeTime) => boolean,
) {
  const admission = subjectAdmission(authorization, pool);
  if (admission) sessions.set(admission, local);
}

export function subjectSession(admission: Admission) {
  return sessions.get(admission);
}

/** The actor observation belongs to Access's exact pool. A different
 * authority, a copied authorization or a wrapper with its own finalizer
 * must keep independent checkouts and ordinary callback order.
 */
export function subjectAdmission(authorization: CommandAuthorization, pool: Pool) {
  const registered = admissions.get(authorization);
  if (registered?.pool === pool) return registered.prepare;
}
