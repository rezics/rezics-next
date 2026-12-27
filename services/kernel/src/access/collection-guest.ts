import { decideExposure } from '@rezics/access';
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { authoritativeTimeValue, hasLiveCommandTransaction, type AuthoritativeTime } from '../command/command.ts';
import type { Access, AccessClient, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { specializeCollectionListFromCatalogue } from './adapters/collection-policy.ts';
import { ordinaryGuestCatalogue } from './anonymous-subject-read.ts';
import { accessEvidenceDeadline } from './evidence-deadline.ts';
import { requiresExplicitExposureGrant } from './gates/catalogue.ts';
import { isPlatformResource } from './governance-reach.ts';
import { uniqueNativePolicyResourceType } from './policy-core.ts';
import { AccessUnavailableError, CommandUnavailableError, requireAccessDeadline } from './unavailable.ts';

type Observation = {
  route: number;
  collectionId: string;
  databaseAt: string;
  checkedAt: string;
  globalState: string | null;
  movedTo: string | null;
  opened: boolean;
  openUntil: string | null;
  eligible: boolean;
};

type Visitor = { actor: Actor; root: Access; pool: Pool };
const lifetimes = new WeakMap<object, (viewer: Visitor) => boolean>();

/** The closing exposure can shorten even an already issued reader cut. */
export function guestCollectionLive(source: object | undefined, viewer: Visitor) {
  return !source || (lifetimes.get(source)?.(viewer) ?? true);
}

/** Only the native anonymous point has no grant, denial, assignment or membership
 * operands. Specialize the mounted policy, leaving Library's point floor unbound.
 * The directory's public-only SQL binding does not apply to a link visit. */
export function guestCollectionAuthority(
  { root, actor, pool }: Visitor,
  id: string,
  clock: KernelClock,
  deadline: number,
) {
  const route = routeOf(id);
  if (route === null || isPlatformResource({ route, id })) return;
  const catalogue = ordinaryGuestCatalogue(root, actor);
  const action = catalogue?.actionByName['collection:read'];
  if (
    !catalogue ||
    !action?.anonymous ||
    action.globalReach ||
    action.authority !== 'resource' ||
    uniqueNativePolicyResourceType(catalogue, action.action) !== 'library.collection'
  )
    return;
  const policy = specializeCollectionListFromCatalogue(catalogue, false);
  if (policy.status !== 'ready' || policy.source !== 'public') return;
  let latest = -Infinity;
  let until = Infinity;
  function current() {
    const now = clock().getTime();
    return (
      Date.now() < deadline &&
      Number.isFinite(now) &&
      latest <= now &&
      now < until &&
      ordinaryGuestCatalogue(root, actor) === catalogue
    );
  }
  return {
    bind(source: object) {
      if (!Number.isFinite(latest) || lifetimes.has(source) || !current()) throw new AccessUnavailableError('deadline');
      lifetimes.set(source, (v) => v.actor === actor && v.root === root && v.pool === pool && current());
    },
    prepare() {
      const started = Date.now();
      const expires = accessEvidenceDeadline(deadline);
      let used = false;
      return {
        expires,
        decide(client: AccessClient, time: AuthoritativeTime, row: Observation) {
          requireAccessDeadline(expires);
          if (used || hasLiveCommandTransaction(client) || row.route !== route || row.collectionId !== id)
            throw new AccessUnavailableError('overloaded');
          used = true;
          const at = Date.parse(authoritativeTimeValue(time));
          const before = Date.parse(row.databaseAt);
          const after = Date.parse(row.checkedAt);
          if (
            !Number.isFinite(at) ||
            !(latest <= at && at < until) ||
            Date.now() < started ||
            !(before <= after && after < before + (expires - started))
          )
            throw new AccessUnavailableError('deadline');
          latest = at;
          if (!current()) throw new AccessUnavailableError('deadline');
          if (row.globalState === 'moved') {
            if (typeof row.movedTo !== 'string') throw new CommandUnavailableError('overloaded', 0);
            throw new CommandUnavailableError('moved', 0, row.movedTo);
          }
          if (row.globalState !== 'active' && row.globalState !== 'fenced')
            throw new CommandUnavailableError('overloaded', 0);
          const group = 'collections';
          const exposure = decideExposure({
            exposure: { kind: 'gate', group },
            open: row.opened === true && !requiresExplicitExposureGrant(group),
            actor: 'anonymous',
            clientScope: false,
            gateAuthority: false,
          });
          if (!exposure.allowed || row.eligible !== true) return false;
          if (row.openUntil !== null) until = Math.min(until, Date.parse(row.openUntil));
          if (!current()) throw new AccessUnavailableError('deadline');
          requireAccessDeadline(expires);
          return true;
        },
      };
    },
  };
}
