import type { Pool } from 'pg';
import { bindSubjectAdmission, offerSubjectSession } from '../command/subject-birth.ts';
import type { AuthoritativeTime, CommandAuthorization } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { routeOf } from '../route/route.ts';
import type { Access, AccountActor } from './check.ts';
import { permissionReadTransport } from './permission-read-connection.ts';
import { type Account, readAccount } from './account-data.ts';
import timeEmptyInverse from './permission-time-empty-inverse.sql';

type Observation = {
  actor: AccountActor;
  pool: Pool;
  deadline: number;
  current: Account | null;
  retained?: true;
  recorded: { databaseAt: string; at: string; observedAt: number; emptyInverse: boolean };
};
const observations = new WeakMap<AuthoritativeTime, Observation>();

type Native = (actor: AccountActor, pool: Pool) => boolean;
const nativePreparations = new WeakMap<Access, Native>();
export function installSubjectPreparation(access: Access, authenticated: Native) {
  const { prepare, authorize } = access;
  nativePreparations.set(
    access,
    (actor, pool) => access.prepare === prepare && access.authorize === authorize && authenticated(actor, pool),
  );
}

/** Only the mounted Subject route supplies the native Global validator and
 * two-entry creation manifest. A nonempty inverse may need foreign owners.
 * Return the account lease before entering that preparation. */
export function offerSubjectPreparation(
  authorization: CommandAuthorization,
  access: Access,
  actor: AccountActor,
  pool: Pool,
) {
  const native = nativePreparations.get(access);
  if (!native?.(actor, pool)) return;
  offerSubjectSession(authorization, pool, (time) => {
    const observed = observedSubjectAccount(time, actor, pool);
    if (!observed?.recorded.emptyInverse || !native(actor, pool)) return false;
    observed.retained = true;
    return true;
  });
}

/** The executor opens a fresh T for every attempt. Both observations are from
 * this one actor home after T. They grant nothing. The installed authenticator
 * still compares its original immutable floor, operator, lifetime and state.
 */
export function bindSubjectAccount(
  authorization: CommandAuthorization,
  actor: AccountActor,
  pool: Pool,
  deadline: number,
) {
  const route = routeOf(actor.accountId);
  if (route === null) return;
  bindSubjectAdmission(authorization, pool, async (client, clock) => {
    const observedAt = Date.now();
    const [time, current, inverse] = await Promise.allSettled([
      clock,
      readAccount(client, route, actor.accountId),
      nativeSourceQuery(permissionReadTransport(client), timeEmptyInverse, {
        at: '',
        route,
        account_id: actor.accountId,
      }),
    ]);
    if (time.status === 'rejected') throw time.reason;
    if (current.status === 'rejected') throw current.reason;
    if (inverse.status === 'rejected') throw inverse.reason;
    const row = inverse.value;
    if (!row?.databaseAt || !row.at) throw new Error('Missing Subject actor clock');
    observations.set(time.value, {
      actor,
      pool,
      deadline,
      current: current.value,
      recorded: { databaseAt: row.databaseAt, at: row.at, observedAt, emptyInverse: row.emptyInverse === true },
    });
    return time.value;
  });
}

export function observedSubjectAccount(time: AuthoritativeTime, actor: AccountActor, pool: Pool) {
  const observed = observations.get(time);
  if (observed?.actor === actor && observed.pool === pool && Date.now() < observed.deadline) return observed;
}
