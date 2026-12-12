import { expect, test } from 'bun:test';
import { subjectPurchaseChannels } from '../src/features/pages/subject-purchase-channels';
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
  expect(subjectPurchaseChannels([first, { ...second, rank: 'preferred' }], related, 'fr', 0)).toEqual([channels[1]!]);
  expect(subjectPurchaseChannels([{ ...first, rank: 'deprecated' }], related, 'fr', 0)).toEqual([]);
});

test('an undisclosed platform, ambiguous qualifier or unsafe destination cannot become a buying option', () => {
  const valid = listing('https://shop.example/42');
  const duplicate = { ...valid, qualifiers: [...valid.qualifiers, valid.qualifiers[0]!] };
  const hidden = listing('https://shop.example/hidden', 'hidden');
  const unsafe = [
    'http://shop.example', 'javascript:alert(1)', '//shop.example', 'https://buyer@shop.example/',
    'https://shop.example\\@other.example', 'https://127.0.0.1', 'https://store.localhost', 'https://shop.example/\u202e',
  ].map((url) => listing(url));
  expect(subjectPurchaseChannels([duplicate, hidden, ...unsafe], related, 'en', 0)).toEqual([]);
  expect(subjectPurchaseChannels([valid], {}, 'en', 0)).toEqual([]);
  expect(subjectPurchaseChannels([valid], { ...related, shop: related.france! }, 'en', 0)).toEqual([]);
});
