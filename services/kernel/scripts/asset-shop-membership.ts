import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { AssetShopPort, ShopRequest } from '../src/commerce/asset-shop-contract.ts';
import { digest } from '../src/commerce/asset-shop-model.ts';

export async function subscriptionExample(shop: AssetShopPort, buyer: () => ShopRequest, directory: string) {
  const { plan, review } = (await shop.subscriptions(buyer())).plans.find((entry) => entry.plan.id === 'quay-monthly')!;
  const purchase = { kind: 'subscribe', planId: plan.id, review, allowRenewal: true, acceptTerms: true } as const;
  const initial = await shop.commit(buyer(), 'enroll', purchase);
  const replay = await shop.commit(buyer(), 'enroll', purchase);
  const membership = (await shop.subscriptions(buyer())).subscriptions[0]!;
  const { subscriptionId, revision } = membership;
  const downloads = join(directory, 'delivery');
  mkdirSync(downloads, { mode: 0o700 });
  for (const offer of membership.contents)
    for (const file of offer.files) {
      const chunks: Buffer[] = [];
      for (let offset = 0; offset < file.size;) {
        const part = await shop.benefit(buyer(), { subscriptionId, offerId: offer.id, sha256: file.sha256, offset });
        const bytes = Buffer.from(part.data, 'base64');
        if (!bytes.length || part.offset !== offset || part.sha256 !== file.sha256 || part.size !== file.size)
          throw new Error('Incomplete member download.');
        chunks.push(bytes);
        offset += bytes.length;
      }
      const bytes = Buffer.concat(chunks);
      if (bytes.length !== file.size || digest(bytes) !== file.sha256) throw new Error('Unexpected file.');
      writeFileSync(join(downloads, file.name), bytes, { flag: 'wx', mode: 0o600 });
    }
  const claim = await shop.commit(buyer(), 'claim', {
    kind: 'claim',
    subscriptionId,
    revision,
    offerId: 'quay-chime',
    acceptTerms: true,
  });
  const afterClaim = (await shop.subscriptions(buyer())).subscriptions[0]!;
  const ids = ['festival-kit'];
  const cart = await shop.quote(buyer(), ids);
  const purchaseReceipt = await shop.commit(buyer(), 'buy', { ids, quote: cart.quote, acceptTerms: true });
  for (const orderId of purchaseReceipt.orders)
    await shop.commit(buyer(), 'settle-' + orderId, { kind: 'settle', orderId, revision: 1 });
  const cancelled = await shop.commit(buyer(), 'cancel', {
    kind: 'cancel',
    subscriptionId,
    revision: afterClaim.revision,
  });
  const final = await shop.subscriptions(buyer());
  const receipt = await shop.page(buyer(), false);
  return { initial, replay, membership, claim, afterClaim, cart, purchaseReceipt, cancelled, final, receipt };
}
