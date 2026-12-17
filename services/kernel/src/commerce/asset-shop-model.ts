import { createHash } from 'node:crypto';
import { readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import canonicalize from 'canonicalize';
import { Value } from 'typebox/value';
import { solvePackages } from '@rezics/distribution/solver';
import { ProblemError } from '../http/problem-error.ts';
import {
  inventorySchema,
  type Approval,
  type ShopOffer,
  type Inventory,
  type ShopQuote,
} from './asset-shop-contract.ts';

export const digest = (input: Buffer | string) => createHash('sha256').update(input).digest('hex');
export const fingerprint = (input: unknown) => digest(canonicalize(input)!);
export type Stock = { inventory: Inventory; bytes: ReadonlyMap<string, Buffer> };

// The operator approves a fixed portfolio and its beneficiaries before any seller can list a file.
// Load only immutable digest paths. A client cannot supply a storage URL or a path.
export function loadStock(directory: string): Stock {
  function read(name: string, max: number) {
    const path = join(directory, name);
    const info = lstatSync(path);
    if (!info.isFile() || info.size > max) throw new Error('Invalid test shop file.');
    const bytes = readFileSync(path);
    if (bytes.length > max) throw new Error('Oversize test shop file.');
    return bytes;
  }
  const inventory: unknown = JSON.parse(read('store.json', 256 * 1024).toString('utf8'));
  if (!Value.Check(inventorySchema, inventory)) throw new Error('Invalid asset shop inventory.');
  const ids = new Set(inventory.offers.map((row) => row.id));
  if (ids.size !== inventory.offers.length) throw new Error('Duplicate offer ID.');
  const bytes = new Map<string, Buffer>();
  let total = 0;
  for (const offer of inventory.offers) {
    if (
      offer.creators.reduce((sum, row) => sum + row.shareBps, 0) !== 10000 ||
      new Set(offer.creators.map((row) => row.accountId)).size !== offer.creators.length ||
      new Set(offer.files.map((row) => row.name.toLowerCase())).size !== offer.files.length ||
      new Set(offer.files.map((row) => row.sha256)).size !== offer.files.length ||
      offer.requires.some((id) => !ids.has(id) || id === offer.id) ||
      !offer.license.terms.trim()
    )
      throw new Error('Ambiguous test shop offer.');
    for (const file of offer.files) {
      if (!bytes.has(file.sha256)) {
        total += file.size;
        if (total > 128 * 1024 ** 2) throw new Error('Test shop exceeds 128 MiB.');
        const body = read(file.sha256, file.size);
        if (digest(body) !== file.sha256) throw new Error('Test shop digest mismatch.');
        bytes.set(file.sha256, body);
      }
      if (bytes.get(file.sha256)!.length !== file.size) throw new Error('Test shop length mismatch.');
    }
  }
  return { inventory, bytes };
}

export type Listing = { offer_id: string; definition: string; revision: number; active: boolean; price: string };
export type Item = { offer: ShopOffer; definition: string; creators: Approval['creators']; revision: number };
export function benefitKey(offer: Omit<ShopOffer, 'price' | 'active' | 'owned' | 'stamp'>) {
  const { kind, productId, targetId, version, files, license, requires } = offer;
  return fingerprint({ kind, productId, targetId, version, files, license, requires });
}
export function listedItems(inventory: Inventory, settings: Listing[], owned: ReadonlyMap<string, string>) {
  const items = new Map<string, Item>();
  for (const approved of inventory.offers) {
    const { creators, active: initial, price: initialPrice, ...facts } = approved;
    const definition = fingerprint(approved);
    const setting = settings.find((row) => row.offer_id === approved.id);
    // A changed operator definition retires prior price overrides and needs deliberate republication.
    const current = setting?.definition === definition ? setting : undefined;
    const revision = setting?.revision ?? 0;
    const price = current?.price ?? initialPrice;
    const active = current?.active ?? (!setting && initial);
    const stamp = fingerprint({
      definition,
      revision,
      price,
      active,
      asset: inventory.assetId,
      fee: inventory.feeBps,
      escrowAccountId: inventory.escrowAccountId,
      feeAccountId: inventory.feeAccountId,
    });
    const previous = owned.get(approved.id);
    const matches = previous === benefitKey(facts);
    items.set(approved.id, {
      definition,
      revision,
      creators,
      offer: { ...facts, price, active: active && (!previous || matches), owned: matches, stamp },
    });
  }
  return items;
}

function stale(): never {
  throw new ProblemError('conflict', { detail: 'Review the current offers and licenses again.' });
}

/** The seller nominates exact prerequisite offers. Use the shared solver to enforce one edition per
 * product, collapse diamonds and report cycles. An independently acquired license remains paid. */
export function priceCart(
  items: Map<string, Item>,
  ids: string[],
  buyer: string,
  assetId: string,
  bookId: string,
): ShopQuote {
  const ref = (id: string) => {
    const item = items.get(id);
    if (!item) return stale();
    return { packageId: item.offer.productId, releaseId: id };
  };
  const plan = solvePackages({
    roots: ids.map(ref),
    candidates: [...items.values()].map(({ offer }) => ({
      ...ref(offer.id),
      version: offer.version,
      requires: offer.requires.map(ref),
    })),
  });
  if (plan.status !== 'resolved' || plan.selected.length > 12) return stale();
  let total = 0n;
  const lines = plan.selected.map(({ releaseId: id }) => {
    const { offer, creators } = items.get(id)!;
    if ((!offer.active && !offer.owned) || creators.some((row) => row.accountId === buyer)) return stale();
    const units = offer.owned ? '0' : offer.price;
    total += BigInt(units);
    return { id, stamp: offer.stamp, owned: offer.owned, units };
  });
  const quote = fingerprint({ bookId, buyer, assetId, ids, lines });
  return {
    quote,
    lines,
    total: String(total),
    assetId,
    cycles: plan.cycles.map((group) => group.map((ref) => ref.releaseId)),
  };
}
