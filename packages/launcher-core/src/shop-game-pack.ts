import type { ShopPage } from '@rezics/client';
import { gamePackCandidate } from '@rezics/launcher-contract';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import * as v from 'valibot';
import { revisionOf } from './extensions/registry.ts';
import { applyGamePack, reviewGamePack, type GamePackTarget } from './game-packs.ts';

type Offer = ShopPage['offers'][number];
type Receipt = Pick<Offer, 'id' | 'productId' | 'targetId' | 'version' | 'license' | 'title' | 'requires' | 'stamp'> & {
  file: Offer['files'][number];
  source: NonNullable<Offer['delivery']>;
};
export type ShopGamePack = GamePackTarget & { gameVersion: string; file: string; receipt: string };

// A local comparison record has no authority. Paths, game and version are always independent choices.
const id = v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9._-]{0,63}$/u));
const subject = v.pipe(v.string(), v.uuid());
const digest = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/u));
const label = v.pipe(v.string(), v.minLength(1), v.maxLength(288), v.regex(/^[^\p{Cc}\p{Cf}]+$/u));
const transactionId = v.pipe(v.string(), v.minLength(1), v.maxLength(512), v.regex(/^[^\p{Cc}\p{Cf}]+$/u));
const record = v.strictObject({
  receipt: v.strictObject({
    id,
    productId: subject,
    targetId: subject,
    version: label,
    title: label,
    stamp: digest,
    requires: v.pipe(v.array(id), v.maxLength(8)),
    license: v.strictObject({
      name: label,
      terms: v.pipe(v.string(), v.minLength(1), v.maxLength(4096)),
      commercial: v.boolean(),
      modify: v.boolean(),
      redistribute: v.boolean(),
      attribution: v.boolean(),
      training: v.boolean(),
      seats: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(10000)),
    }),
    file: v.pipe(
      v.strictObject({
        name: v.pipe(v.string(), v.regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,123}\.zip$/iu)),
        size: v.number(),
        sha256: digest,
      }),
      v.check((file) => gamePackCandidate(file)),
    ),
    source: v.variant('kind', [
      v.strictObject({
        kind: v.literal('order'),
        orderId: subject,
        transactionId,
        status: v.picklist(['held', 'settled']),
      }),
      v.strictObject({ kind: v.literal('claim'), subscriptionId: subject, transactionId }),
      v.strictObject({
        kind: v.literal('period'),
        subscriptionId: subject,
        transactionId,
        endsAt: v.pipe(v.string(), v.isoTimestamp()),
      }),
    ]),
  }),
});

async function readReceipt(path: string): Promise<Receipt> {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size < 1 || info.size > 65536)
      throw new Error('Choose a shop pack receipt up to 64 KiB.');
    const bytes = Buffer.alloc(info.size + 1);
    if ((await handle.read(bytes, 0, bytes.length, 0)).bytesRead !== info.size) throw new Error('Incomplete receipt.');
    try {
      const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, info.size)));
      return v.parse(record, value).receipt;
    } catch {
      throw new Error('Choose the complete receipt from a finished shop pack download.');
    }
  } finally {
    await handle.close();
  }
}

async function inspect({ receipt: path, ...input }: ShopGamePack) {
  const receipt = await readReceipt(path);
  const request = { ...input, action: 'install' as const, size: receipt.file.size, sha256: receipt.file.sha256 };
  const preview = await reviewGamePack(request);
  if (preview.action !== 'install') throw new Error('Review a game pack installation.');
  const revision = revisionOf(receipt, preview.revision);
  return { request, preview, revision, receipt };
}

export async function reviewShopGamePack(input: ShopGamePack) {
  const { receipt, preview, revision } = await inspect(input);
  return { receipt, preview: { ...preview, revision } };
}

export async function applyShopGamePack(input: ShopGamePack, confirm: string, signal?: AbortSignal) {
  const { request, preview, revision } = await inspect(input);
  if (confirm !== revision) throw new Error('Review the receipt, game instance and files again.');
  signal?.throwIfAborted();
  return applyGamePack(request, preview.revision, signal);
}
