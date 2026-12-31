import type { DriveRequest, DriveResponse } from '@rezics/operations/drive';
import type { CommandTransaction } from '../../command/command.ts';
import { jsonObjectParameter } from '../../database/json.ts';
import { query } from '../video/database.ts';
import { invalid, route } from '../video/model.ts';
import rule from './charge-rule.sql';
import publish from './set-charge-policy.sql';

type Target = DriveRequest['chargeRule'];

/** A snapshot has an opaque v4 storage key on the account route. Other resources carry their own route. */
export function chargeHome({ accountId, resourceId, category }: Target, actor: string) {
  if (resourceId && !accountId) invalid('Select the current account for a resource');
  if (resourceId === '00000000-0000-0000-0000-000000000000') invalid();
  if (accountId) route(accountId);
  return (category === 'save' ? null : resourceId) ?? accountId ?? actor;
}

function selector(input: Target, actor: string) {
  return {
    category: input.category,
    account: input.accountId,
    resource: input.resourceId,
    route: route(chargeHome(input, actor)),
  };
}

export async function readChargeRule(db: CommandTransaction, actor: string, input: Target) {
  const result = await query<{ item: DriveResponse['chargeRule'] }>(db)(rule, selector(input, actor));
  return result.rows[0]!.item;
}

export async function setChargePolicy(db: CommandTransaction, actor: string, input: DriveRequest['chargePolicy']) {
  await query(db)(publish, {
    ...selector(input, actor),
    expected: input.expectedRevision,
    effective: input.expectedEffectiveRevision,
    inherited: input.expectedInheritedRevision,
    settings: input.settings && jsonObjectParameter(input.settings),
  });
}
