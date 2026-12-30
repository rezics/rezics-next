import type { CommandTransaction } from '../command/command.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import {
  ACCOUNT_ROLE_BITS,
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryRegistry,
} from '../history/contract/index.ts';
import { routeOf } from '../route/route.ts';

const sources = {
  'community.realm.claim-withdraw': 'com.rezics.community.realm.claim-withdrawn.v1',
  'community.realm.claim-request': 'com.rezics.community.realm.claim-requested.v1',
  'community.realm.admission': 'com.rezics.community.realm.admission.changed.v1',
  'community.realm.ban': 'com.rezics.community.realm.ban.v1',
  'community.realm.unban': 'com.rezics.community.realm.unban.v1',
} as const;
type Kind = keyof typeof sources;
const bits = ACCOUNT_ROLE_BITS;
const gap = { ready: false, gap: 'community-realm-association-unavailable' } as const;

function isBan(kind: Kind) {
  return kind === 'community.realm.ban' || kind === 'community.realm.unban';
}

/** Access supplies the authenticated attempt, including its delegated roles.
 * The owner supplies the target even if that account never called the API. */
export function declareRealmHistory(
  tx: CommandTransaction,
  kind: Kind,
  accountId: string,
  emitted: boolean,
  originalModerator?: string,
) {
  const accountRoute = routeOf(accountId);
  if (accountRoute === null) throw new TypeError('Invalid Realm history subject');
  const accounts = [{ accountId, accountRoute, roles: bits.subject | (isBan(kind) ? bits.member : 0) }];
  if (originalModerator) {
    const moderatorRoute = routeOf(originalModerator);
    if (moderatorRoute === null) throw new TypeError('Invalid Realm ban issuer');
    accounts.push({ accountId: originalModerator, accountRoute: moderatorRoute, roles: bits['related-party'] });
  }
  return declareCommandHistory(tx, kind, {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: emitted ? [{ artifactType: 'outbox-event/v1', accounts }] : [],
  });
}

function matches(kind: Kind, artifact: HistoryArtifact, barrier: HistoryBarrier): boolean {
  const { accounts, locator } = artifact;
  if (locator.artifactType === 'durable-work/v1' || locator.partitionNo !== artifact.partition) return false;
  if (!accounts.some((a) => a.accountId === barrier.accountId && a.accountRoute === barrier.accountRoute)) return false;
  const allowed = bits.actor | bits.principal | bits.delegate | bits['acting-human'] | bits.operator | bits.subject |
    (isBan(kind) ? bits.member : 0) | (kind === 'community.realm.ban' ? bits['related-party'] : 0);
  if (accounts.some((a) => !a.roles || (a.roles & ~allowed) !== 0 || routeOf(a.accountId) !== a.accountRoute))
    return false;
  const role = (mask: number) => accounts.filter((a) => (a.roles & mask) !== 0);
  if (role(bits['related-party']).length > 1) return false;
  const subjects = role(bits.subject);
  const actors = role(bits.actor);
  const principals = role(bits.principal);
  if (subjects.length !== 1 || actors.length !== 1 || principals.length !== 1 || role(bits.operator).length > 1)
    return false;
  const actor = actors[0]!;
  const delegated = principals[0]!.accountId !== actor.accountId;
  if (role(bits.delegate).length !== Number(delegated) || Boolean(actor.roles & bits.delegate) !== delegated)
    return false;
  if (isBan(kind) && (role(bits.member).length !== 1 || !(subjects[0]!.roles & bits.member))) return false;
  if (kind.startsWith('community.realm.claim-') && subjects[0]!.accountId !== actor.accountId) return false;
  return locator.artifactType !== 'command-receipt/v1' ||
    (locator.commandKindId === COMMAND_HISTORY_KINDS[kind] &&
      locator.principalKind === 'account' && locator.principalId === actor.accountId);
}

/** Membership operations and their transition receipts have separate, live consumers.
 * These HTTP responses are not those receipts. The outbox receiver independently
 * verifies exact dispatch and settlement, including the party locator projection. */
export function registerCommunityHistoryConsumers(history: HistoryRegistry) {
  for (const kind of Object.keys(sources) as Kind[]) {
    for (const artifactType of ['command-receipt/v1', 'outbox-event/v1'] as const) {
      history.registerOwner({
        name: artifactType === 'command-receipt/v1' ? kind : sources[kind],
        artifactType,
        version: 1,
        selectedReceiver: 'account-copy/v1',
        async readiness(_tx, artifact, barrier) {
          return artifact.locator.artifactType === artifactType && matches(kind, artifact, barrier)
            ? { ready: true }
            : gap;
        },
      });
    }
  }
}
