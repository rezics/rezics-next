import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, lstatSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { approved, shopChunkBytes, type Approval } from '../src/commerce/asset-shop-contract.ts';
import { createAssetShop } from '../src/composition/asset-shop.ts';
import { reviewAssetSubmission } from '../src/commerce/asset-review.ts';
import type { Stock } from '../src/commerce/asset-shop-stock.ts';
import type { AssetSaleLedgerConfig } from '../src/economy/asset-sale-contract.ts';

// Only caller-selected local files enter this disposable demonstration.
export async function studioExample(
  pool: Pool,
  config: AssetSaleLedgerConfig,
  stock: Stock,
  directory: string,
  paths: string[],
) {
  const shop = createAssetShop(pool, config, stock);
  const template = stock.inventory.offers.find((o) => o.id === 'quay-pro')!;
  const seller = () => ({ accountId: template.creators[0]!.accountId, deadline: Date.now() + 5000 });
  const partner = () => ({ accountId: template.creators[1]!.accountId, deadline: Date.now() + 5000 });
  const current = join(directory, 'inventory');
  const sources = paths.length ? paths : [join(current, template.files[0]!.sha256)];
  if (sources.length > 8) throw new Error('Choose up to eight files.');
  const names = new Set(stock.inventory.offers.flatMap((offer) => offer.files.map((file) => file.name.toLowerCase())));
  const digests = new Set<string>();
  const files = [];
  for (const path of sources) {
    const info = lstatSync(path);
    if (!info.isFile() || info.size < 1 || info.size > 32 * 1024 ** 2)
      throw new Error('Select local example files up to 32 MiB each.');
    const name = paths.length ? basename(path) : 'studio-bells.wav';
    if (names.has(name.toLowerCase())) throw new Error('Choose distinct file names outside the sample stock.');
    names.add(name.toLowerCase());
    const hash = createHash('sha256');
    for await (const bytes of createReadStream(path)) hash.update(bytes);
    const sha256 = hash.digest('hex');
    if (digests.has(sha256)) throw new Error('Choose distinct files for the studio offer.');
    digests.add(sha256);
    files.push({ name, sha256, size: info.size });
  }
  const proposal: Approval = {
    ...template,
    active: false,
    kind: 'asset',
    title: 'Harbour studio collection',
    id: 'harbour-studio',
    productId: '0193d000-0000-7000-8000-000000000601',
    targetId: '0193d000-0000-7000-8000-000000000602',
    price: '100',
    files,
  };
  if (!Value.Check(approved, proposal)) throw new Error('Invalid demonstration proposal.');
  const submissionId = randomUUID();
  const draft = await shop.publish(seller(), {
    kind: 'submit',
    submissionId,
    proposal,
    expectedAssetId: config.assetId,
    expectedFeeBps: stock.inventory.feeBps,
  });
  const { stamp } = draft;
  for (const [index, file] of files.entries()) {
    let offset = 0;
    for await (const bytes of createReadStream(sources[index]!, { highWaterMark: shopChunkBytes })) {
      await shop.publish(seller(), {
        kind: 'upload',
        submissionId,
        stamp,
        sha256: file.sha256,
        offset,
        data: bytes.toString('base64'),
      });
      offset += bytes.length;
    }
  }
  const signed = await shop.publish(partner(), { kind: 'consent', submissionId, stamp });
  const next = await reviewAssetSubmission(
    pool,
    { bookId: config.bookId, directory: current },
    submissionId,
    stamp,
    join(directory, 'approved'),
  );
  const reviewed = createAssetShop(pool, config, next);
  const listing = (await reviewed.page(seller(), true)).offers.find((o) => o.id === proposal.id)!;
  const now = Date.now();
  const sale = {
    bps: 2000,
    startsAt: new Date(now - 60000).toISOString(),
    endsAt: new Date(now + 86400000).toISOString(),
  };
  await reviewed.commit(seller(), 'studio-sale', {
    id: proposal.id,
    price: listing.price,
    stamp: listing.stamp,
    active: true,
    sale,
  });
  return { shop: reviewed, signed };
}
