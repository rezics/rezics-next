import type { Pool } from 'pg';
import type { ContentEditionBenefit } from '../../../src/access/content-benefit.ts';
import type { CapturedContentEdition } from '../../../src/commerce/model.ts';
import { newId, routeOf } from '../../../src/route/route.ts';

export function capturedEdition(benefit: ContentEditionBenefit, subjectId: string): CapturedContentEdition {
  const sourceRoute = benefit.resource.route;
  return {
    benefit,
    creatorAccountId: newId(sourceRoute),
    targetSubjectId: subjectId,
    source: { threadId: newId(sourceRoute), postId: newId(sourceRoute), licence: 'CC-BY-4.0' },
    saleTermsReference: 'native-fixed-edition-terms',
    delivery: 'fixed-content-edition',
    acquisition: 'one-time-account-bound',
    quantity: 1,
  };
}

export async function insertEditionEntitlement(
  pool: Pool,
  id: string,
  accountId: string,
  sourceRoute: number,
  subjectId: string,
  captured: CapturedContentEdition | null,
) {
  const route = routeOf(accountId)!;
  await pool.query(
    `INSERT INTO commerce.entitlement
        (route,entitlement_id,account_id,order_id,offer_id,target_subject_id,granted_at,revision,transaction_id,content_edition)
       VALUES ($1,$2,$3,$4,$5,$6,clock_timestamp(),7,$2,$7::jsonb)`,
    [
      route,
      id,
      accountId,
      newId(route),
      newId(sourceRoute),
      subjectId,
      captured === null ? null : JSON.stringify(captured),
    ],
  );
}

export async function removeEditionEntitlements(pool: Pool, buyerAccountId: string) {
  const route = routeOf(buyerAccountId)!;
  await pool.query('DELETE FROM commerce.entitlement WHERE route=$1 AND account_id=$2', [route, buyerAccountId]);
}
