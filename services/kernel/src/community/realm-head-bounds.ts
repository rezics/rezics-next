import { realmPlan } from './eligibility-access-work.ts';
import read from './realm-read.sql';
import followingTargets from './following-realm-targets-page.sql';
import addressClaims from './realm-address-batch-active.sql';

/** The exact head statement has fixed bounds. Its caller charges the original positional binds. */
export function realmHeadStatementPlan(sql: string) {
  return sql === read.sql ? realmPlan : undefined;
}

/** Match before receiving any positional binds from the caller's dispatch. */
export function matchFollowingRealmStatement(sql: string) {
  if (sql === followingTargets.sql) return followingTargetsPlan;
  if (sql === addressClaims.sql) return addressClaimsPlan;
  return undefined;
}

type FollowWire = { arrayValues(value: unknown): readonly unknown[]; size(value: unknown): number };
const uuid = 'f'.repeat(36);

function followingTargetsPlan(operands: readonly unknown[], wire: FollowWire) {
  const count = wire.arrayValues(operands[followingTargets.params.indexOf('ids')]).length;
  const accounts = wire.arrayValues(operands[followingTargets.params.indexOf('accounts')]).length;
  const keys = (2 + accounts) * count;
  return {
    keys,
    rows: (7 + 3 * accounts) * count + 1,
    points: keys,
    seeks: keys,
    output: count,
    width: wire.size({
      realm_id: uuid,
      head_revision_id: uuid,
      lifecycle_version: '-9223372036854775808',
      address: 'a'.repeat(64),
      title: '\u0001'.repeat(1024),
    }),
  };
}

function addressClaimsPlan(operands: readonly unknown[], wire: FollowWire) {
  const index = addressClaims.params.indexOf('addresses');
  const count = wire.arrayValues(operands[index]).length;
  // The output allowance includes the original address bind, even when encoded as text.
  const addressBytes = wire.size(operands[index]);
  return {
    keys: count,
    rows: 4 * count,
    points: count,
    seeks: count,
    output: count,
    width: wire.size({ requested_realm_id: uuid, address: '', claimed_realm_id: uuid }) + addressBytes,
  };
}
