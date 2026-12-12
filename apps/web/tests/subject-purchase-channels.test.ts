import { expect, test } from 'bun:test';
import { subjectPurchaseChannels } from '../src/features/pages/subject-purchase-channels';
import { purchaseChannels } from '../src/subject/purchase-channel';
import type { Related, Stmt } from '../src/features/pages/shared';

const related: Related = {
  shop: { type: 'rezics:Platform', labels: { en: 'Store', fr: 'Boutique' } },
  france: { type: 'schema:Country', labels: { en: 'France' } },
  canada: { type: 'schema:Country', labels: { en: 'Canada' } },
};
const part = (id: string, data_type: string, content: unknown) => ({
  property: { id, data_type },
  value: { type: 'value', content },
});
function listing(url: string, market = 'france'): Stmt {
  return {
    id: market,
    rank: 'normal',
    ...part('rezics:distributedOn', 'wikibase-item', 'shop'),
    qualifiers: [
      part('rezics:purchaseUrl', 'url', url),
      part('rezics:market', 'wikibase-item', market),
      part('rezics:platformItemId', 'string', 'A44'),
      part('schema:inLanguage', 'string', 'ja'),
    ],
    references: [],
  };
}

test('listings keep the localized platform and exact market, item and language on one visible statement', () => {
  const first = listing('https://shop.example/fr');
  const second = listing('https://shop.example/ca', 'canada');
  const hidden = listing('https://shop.example/spoiler');
  hidden.qualifiers.push(part('rezics:spoilerLevel', 'quantity', { amount: '2' }));
  const channels = subjectPurchaseChannels([first, second, first, hidden], related, 'fr', 0);
  expect(channels).toEqual([
    { platform: 'Boutique', market: 'France', language: 'japonais', itemId: 'A44', url: 'https://shop.example/fr' },
    { platform: 'Boutique', market: 'Canada', language: 'japonais', itemId: 'A44', url: 'https://shop.example/ca' },
  ]);
  expect(subjectPurchaseChannels([first, { ...second, rank: 'preferred' }], related, 'fr', 0)).toEqual(channels);
  const preferred = { ...listing('https://shop.example/replacement'), rank: 'preferred' };
  expect(subjectPurchaseChannels([first, preferred, second], related, 'fr', 0).map((row) => row.url)).toEqual([
    'https://shop.example/replacement',
    'https://shop.example/ca',
  ]);
  expect(subjectPurchaseChannels([{ ...first, rank: 'deprecated' }], related, 'fr', 0)).toEqual([]);
});

test('an undisclosed platform, ambiguous qualifier or unsafe destination cannot become a buying option', () => {
  const valid = listing('https://shop.example/42');
  const duplicate = { ...valid, qualifiers: [...valid.qualifiers, valid.qualifiers[0]!] };
  const hidden = listing('https://shop.example/hidden', 'hidden');
  const unsafe = [
    'http://shop.example', 'javascript:alert(1)', '//shop.example', 'https://buyer@shop.example/',
    'https://shop.example\\@other.example', 'https://shop.example/' + 'a'.repeat(1500), 'https://shop.example/\u202e',
  ].map((url) => listing(url));
  expect(subjectPurchaseChannels([duplicate, hidden, ...unsafe], related, 'en', 0)).toEqual([]);
  expect(subjectPurchaseChannels([valid], {}, 'en', 0)).toEqual([]);
  expect(subjectPurchaseChannels([valid], { ...related, shop: related.france! }, 'en', 0)).toEqual([]);
});

test('standalone store URLs preserve their sources without duplicating a structured listing', () => {
  const url = 'https://shop.example/edition';
  const channels = subjectPurchaseChannels([listing(url)], related, 'en', 0);
  const navigate = () => {};
  const listingData = { sources: ['https://press.example/a'], navigate };
  const store = { platform: 'Store', url, listing: listingData };
  const other = { ...store, url: 'https://other.example' };
  expect(purchaseChannels(channels, [store, store, other])).toEqual([{ ...channels[0], listing: listingData }, other]);
});
