import { expect, test } from 'bun:test';
import { priceWithPromotions } from '../../src/economy/promotions.ts';
import type { Promotion } from '../../src/economy/promotion-contract.ts';

const startsAt = '2026-12-01T00:00:00.000Z';
const endsAt = '2026-12-02T00:00:00.000Z';
const context = { assetId: 'points', now: new Date(startsAt), counts: new Map() };
const lines = [
  { id: 'a', units: '3' },
  { id: 'b', units: '3' },
  { id: 'owned', units: '0' },
  { id: 'tiny', units: '1' },
];
const rule: Promotion = {
  id: 'collection',
  assetId: 'points',
  label: 'Collection',
  startsAt,
  endsAt,
  targets: lines.map((row) => row.id),
  requireAll: true,
  perBuyer: 1,
  benefit: { kind: 'set-price', units: '4' },
};

test('zero-cost prerequisites complete a set without receiving credit, even in a different input order', () => {
  const reverse = { ...rule, targets: [...rule.targets].reverse() };
  const result = priceWithPromotions(lines, [reverse], context);
  expect(result).toEqual(priceWithPromotions(lines, [rule], context));
  expect(result?.lines.map((row) => row.units)).toEqual(['1', '2', '0', '1']);
  expect(
    priceWithPromotions(
      lines.filter((row) => row.id !== 'owned'),
      [rule],
      context,
    )?.discount,
  ).toBe('0');
  expect(priceWithPromotions(lines, [{ ...rule, benefit: { kind: 'amount', units: '99' } }], context)?.total).toBe('3');
  expect(priceWithPromotions(lines, [{ ...rule, benefit: { kind: 'set-price', units: '2' } }], context)?.discount).toBe(
    '0',
  );
});

test('a supplied code cannot displace a better sale or outlive a limit or its end instant', () => {
  const code = 'COLLECT';
  const campaign = { ...rule, code, maxUses: 3 };
  const sale = { startsAt, endsAt, bps: 9000 };
  const offers = lines.map((row) => ({ ...row, sale }));
  expect(priceWithPromotions(offers, [campaign], context)?.total).toBe('3');
  expect(priceWithPromotions(offers, [campaign], { ...context, code })).toBeNull();
  expect(priceWithPromotions(lines, [campaign], { ...context, code })?.total).toBe('4');
  expect(priceWithPromotions(lines, [campaign], { ...context, code, now: new Date(endsAt) })).toBeNull();
  for (const counts of [
    { used: 1, byBuyer: 1 },
    { used: 3, byBuyer: 0 },
  ])
    expect(
      priceWithPromotions(lines, [campaign], { ...context, code, counts: new Map([[rule.id, counts]]) }),
    ).toBeNull();
});

test('no fractional precision loss and no pricing across different settlement assets', () => {
  const large = [{ id: 'large', units: '999999999999999999' }];
  const offer: Promotion = { ...rule, targets: ['large'], benefit: { kind: 'percent', bps: 5000 } };
  expect(priceWithPromotions(large, [offer], context)?.total).toBe('500000000000000000');
  expect(() => priceWithPromotions(large, [offer], { ...context, assetId: 'other' })).toThrow();
  expect(() => priceWithPromotions(large, [{ ...offer, targets: ['large', 'large'] }], context)).toThrow();
});
