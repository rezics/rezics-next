import type { WishPrice } from '@rezics/client';

export type ReleaseRule = { kind: 'release' | 'demo' } | { kind: 'language'; language: string };
export type PriceRule = {
  kind: 'price';
  identity: string;
  offerId: string;
  productId: string;
  targetId: string;
  version: string;
  license: string;
  assetId: string;
  scale: number;
  limit: string;
  region?: string;
};
export type AlertCondition = PriceRule | ReleaseRule;
export type AlertTarget = { id: string; type: string };
export type Rule = {
  owner: string;
  id: string;
  target: AlertTarget;
  condition: AlertCondition;
  hours: number;
  next: number;
  version: number;
  cursor?: string | undefined;
  failed?: boolean;
  delivered?: { subjectId: string; at: number; amount?: string };
};

export type Observation =
  | { status: 'unavailable' }
  | { status: 'waiting'; cursor?: string }
  | { status: 'matched'; subjectId: string; amount?: string };

export function checkOffer(
  target: AlertTarget,
  rule: PriceRule,
  offers: readonly (WishPrice & { region?: string })[],
  scale: number,
): Observation {
  const offer = offers.find(
    (row) =>
      row.subject === target.id &&
      !row.owned &&
      row.id === rule.offerId &&
      row.productId === rule.productId &&
      row.targetId === rule.targetId &&
      row.version === rule.version &&
      row.license === rule.license &&
      (target.id === rule.targetId || target.id === rule.productId) &&
      row.identity === rule.identity &&
      row.assetId === rule.assetId &&
      row.region === rule.region &&
      scale === rule.scale,
  );
  if (!offer) return { status: 'unavailable' };
  return BigInt(offer.effective) <= BigInt(rule.limit)
    ? { status: 'matched', subjectId: offer.targetId, amount: offer.effective }
    : { status: 'waiting' };
}

/** Called inside the same write transaction as the read. A canceled or superseded rule cannot fire. */
export function applyObservation(
  rule: Rule | undefined,
  started: Rule,
  result: Observation | number,
  now: number,
): Rule | undefined {
  if (
    !rule ||
    rule.delivered ||
    rule.owner !== started.owner ||
    rule.id !== started.id ||
    rule.version !== started.version
  )
    return;
  if (typeof result === 'number') return { ...rule, hours: result, next: now, version: rule.version + 1 };
  const cursor = result.status === 'waiting' ? result.cursor : undefined;
  return {
    ...rule,
    version: rule.version + 1,
    cursor,
    failed: result.status === 'unavailable',
    next: result.status === 'matched' ? Number.MAX_SAFE_INTEGER : now + (cursor ? 30_000 : rule.hours * 3_600_000),
    ...(result.status === 'matched' && {
      delivered: {
        at: now,
        subjectId: result.subjectId,
        ...(result.amount !== undefined && { amount: result.amount }),
      },
    }),
  };
}
