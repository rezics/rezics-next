import { createKernelClient } from '@rezics/client';
import { expect, test } from 'bun:test';
import * as v from 'valibot';
import { shopRequest } from '../src/economy/asset-shop';
import { requestShop } from '../src/economy/asset-shop-native';

test('subscription review requires affirmative terms and an explicit renewal choice', () => {
  const offer = {
    kind: 'subscribe',
    key: crypto.randomUUID(),
    planId: 'monthly',
    review: 'a'.repeat(64),
    acceptTerms: true,
  };
  expect(v.safeParse(shopRequest, offer).success).toBeFalse();
  expect(v.safeParse(shopRequest, { ...offer, allowRenewal: true, acceptTerms: false }).success).toBeFalse();
  expect(v.safeParse(shopRequest, { ...offer, allowRenewal: false }).success).toBeTrue();
  expect(v.safeParse(shopRequest, { ...offer, allowRenewal: true, renewAt: '2027-01-01' }).success).toBeFalse();
});

test('retrying an uncertain subscription carries the same renewal consent, terms and command key', async () => {
  const calls: unknown[] = [];
  const client = createKernelClient('https://kernel.invalid', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      calls.push({ url: request.url, key: request.headers.get('idempotency-key'), body: await request.json() });
      if (calls.length === 1) throw new Error('Lost response');
      return Response.json({ operation: 'subscribe', orders: [] });
    }) as typeof fetch,
  });
  const key = crypto.randomUUID();
  const body = {
    kind: 'subscribe',
    planId: 'monthly',
    review: 'a'.repeat(64),
    allowRenewal: false,
    acceptTerms: true,
  } as const;
  expect(await requestShop(client, { ...body, key })).toEqual({ kind: 'uncertain' });
  expect(await requestShop(client, { ...body, key })).toEqual({ kind: 'accepted', orders: [] });
  const attempt = { url: 'https://kernel.invalid/v1/assetShop/subscriptions', key: JSON.stringify(key), body };
  expect(calls).toEqual([attempt, attempt]);
});
