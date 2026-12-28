import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AssetSaleLedgerConfig } from '../src/economy/asset-sale-contract.ts';
import type { Approval, Inventory } from '../src/commerce/asset-shop-contract.ts';
import { digest } from '../src/commerce/asset-shop-model.ts';
import { loadStock } from '../src/commerce/asset-shop-stock.ts';

function chime() {
  const rate = 48000;
  const pcm = Buffer.alloc(rate * 2 * 4);
  for (let i = 0; i < pcm.length / 2; i++) {
    const time = i / rate;
    const note = (at: number, hz: number) =>
      at < 0
        ? 0
        : Math.min(1, at * 180) *
          Math.exp(-2.1 * at) *
          (Math.sin(2 * Math.PI * hz * at) + 0.27 * Math.sin(4.02 * Math.PI * hz * at));
    pcm.writeInt16LE(Math.round(12500 * (note(time, 660) + note(time - 0.55, 880) + note(time - 1.1, 1320))), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF');
  header.writeUInt32LE(pcm.length + 36, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export async function prepareStock(
  directory: string,
  seller: string,
  partner: string | undefined,
  config: Pick<AssetSaleLedgerConfig, 'assetId' | 'escrowAccountId' | 'feeAccountId'>,
) {
  mkdirSync(directory, { mode: 0o700 });
  const creators = partner
    ? [
        { accountId: seller, shareBps: 7000 },
        { accountId: partner, shareBps: 3000 },
      ]
    : [{ accountId: seller, shareBps: 10000 }];
  const files = new Map<string, Buffer>();
  const file = (name: string, bytes: Uint8Array) => {
    const buffer = Buffer.from(bytes);
    const sha256 = digest(buffer);
    files.set(sha256, buffer);
    return { name, size: buffer.length, sha256 };
  };
  const subject = (number: number) => '0193d000-0000-7000-8000-' + String(number).padStart(12, '0');
  const license = {
    name: 'Personal preview',
    terms:
      'Synthetic test content. One person may modify the files for local use with credit to North Quay. No redistribution, training or commercial use.',
    attribution: true,
    commercial: false,
    modify: true,
    redistribute: false,
    training: false,
    seats: 1,
  };
  const audio = file('quay-chime.wav', chime());
  const info = {
    name: 'quay-lights',
    title: 'North Quay Lights',
    author: 'North Quay',
    version: '1.0.0',
    factorio_version: '2.0',
    dependencies: ['base >= 2.0.0'],
  };
  // The epoch keeps both the Unix timestamp and the ZIP minimum DOS date stable across time zones.
  const lastModified = 0;
  const archive = new Bun.Archive(
    {
      'quay-lights_1.0.0/info.json': new File([JSON.stringify(info)], 'info.json', { lastModified }),
      'quay-lights_1.0.0/locale/en/quay.cfg': new File(['[entity-name]\nsmall-lamp=North Quay lantern\n'], 'quay.cfg', {
        lastModified,
      }),
    },
    { format: 'zip' },
  );
  const locale = file('quay-lights_1.0.0.zip', await archive.bytes());
  const base = { creators, active: true, requires: [], license, version: '1.0.0' };
  const sound: Approval = {
    ...base,
    id: 'quay-chime',
    title: 'Quay chime',
    productId: subject(410),
    targetId: subject(510),
    kind: 'asset',
    price: '80',
    files: [audio],
  };
  const inventory: Inventory = {
    version: 1,
    assetId: config.assetId,
    feeAccountId: config.feeAccountId,
    escrowAccountId: config.escrowAccountId,
    feeBps: 1000,
    plans: [
      {
        id: 'quay-monthly',
        title: 'Quay membership',
        terms:
          'Synthetic license. Use the two personal releases during the paid month. Permanently claim one per period under its stated license. Unused claims and shop discounts expire. No refunds on paid periods.',
        price: '55',
        cadence: 'month',
        access: ['quay-locale', 'quay-chime'],
        keep: 1,
        discountTargets: ['festival-kit', 'quay-pro'],
        discountBps: 1000,
        credits: '25',
      },
      {
        id: 'quay-yearly',
        title: 'Quay studio membership',
        terms:
          'Synthetic license. Five studio seats while the annual subscription is active. No permanent claims or refunds on paid periods.',
        price: '150',
        cadence: 'year',
        access: ['quay-pro'],
        keep: 0,
        discountTargets: [],
        discountBps: 0,
        credits: '0',
      },
    ],
    promotions: [
      {
        id: 'festival',
        label: 'Festival collection',
        assetId: config.assetId,
        targets: ['quay-locale', 'quay-chime', 'festival-kit'],
        requireAll: true,
        code: 'QUAY10',
        benefit: { kind: 'percent', bps: 1000 },
        perBuyer: 1,
        maxUses: 100,
      },
      {
        id: 'sound',
        label: 'Sound credit',
        assetId: config.assetId,
        targets: ['quay-chime', 'quay-pro'],
        requireAll: false,
        code: 'SOUND20',
        benefit: { kind: 'amount', units: '20' },
        minSpend: '80',
        perBuyer: 1,
      },
      {
        id: 'lighting',
        label: 'Lighting set',
        assetId: config.assetId,
        targets: ['quay-locale', 'quay-chime', 'festival-kit'],
        requireAll: true,
        code: 'LIGHTS',
        benefit: { kind: 'set-price', units: '300' },
        perBuyer: 1,
      },
    ],
    offers: [
      {
        ...base,
        id: 'quay-locale',
        title: 'Quay lights for Factorio',
        productId: subject(511),
        targetId: subject(512),
        kind: 'package',
        price: '120',
        files: [locale],
      },
      sound,
      {
        ...sound,
        id: 'quay-pro',
        title: 'Quay chime · studio',
        price: '300',
        license: {
          ...license,
          name: 'Studio preview',
          commercial: true,
          seats: 5,
          terms:
            'Synthetic test content. Five studio seats, commercial projects with credit to North Quay. Modifications allowed. No standalone redistribution or training.',
        },
      },
      {
        ...base,
        id: 'festival-kit',
        title: 'Festival lighting kit',
        kind: 'bundle',
        productId: subject(513),
        targetId: subject(514),
        price: '200',
        requires: ['quay-locale', 'quay-chime'],
        files: [
          file(
            'lantern.svg',
            Buffer.from(
              '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path stroke="#39455c" stroke-width="6" fill="none" d="M34 24a16 16 0 0 1 32 0"/><rect x="20" y="22" width="60" height="66" rx="14" fill="#de523a"/><circle cx="50" cy="55" r="20" fill="#ffcf58"/><path fill="#39455c" d="M25 18h50v8H25zm0 66h50v8H25z"/></svg>',
            ),
          ),
          file('credits.txt', Buffer.from('Festival lighting kit. Synthetic test assets by North Quay.\n')),
        ],
      },
    ],
  };
  for (const [name, body] of files) writeFileSync(join(directory, name), body, { flag: 'wx', mode: 0o600 });
  writeFileSync(join(directory, 'store.json'), JSON.stringify(inventory, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  return loadStock(directory);
}
