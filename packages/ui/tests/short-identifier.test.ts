import { expect, test } from 'bun:test';
import { identityPeers, shortenIdentifier } from '../src/components/short-identifier';

test('a reader can distinguish IDs with the same prefix, or even the same two ends', () => {
  const first = '00000000-0000-4000-8000-000000000c402';
  const next = '00000000-0000-4000-8000-000000000c403';
  const middle = '00000000-0000-4000-9000-000000000c402';
  const short = shortenIdentifier(first, [first, next]);
  expect(short.length).toBeLessThan(first.length);
  expect(short).not.toBe(shortenIdentifier(next, [first, next]));
  const distinct = shortenIdentifier(first, [middle]);
  expect(distinct).not.toBe(shortenIdentifier(middle, [first]));
  expect(distinct.length).toBeLessThan(first.length);
  expect(shortenIdentifier(first, [middle, distinct])).not.toBe(distinct);
  expect(shortenIdentifier(first, [short])).not.toBe(short);
  expect(shortenIdentifier('reading-companion-zh-hant')).toBe('reading-companion-zh-hant');
});

test('long imported references stay compact through distant differences, repeated digits and Unicode', () => {
  const shared = 'archive/' + '0'.repeat(200);
  const ids = [shared, shared.replace('0', '1'), shared.slice(0, -7) + '2' + shared.slice(-6), shared + '0'];
  const texts = ids.map((id) => shortenIdentifier(id, ids));
  expect(new Set(texts).size).toBe(ids.length);
  expect(texts.every((text) => text.length < 40)).toBe(true);
  const language = '作品集👩🏾‍🎨/' + '原稿'.repeat(70) + '/校訂/最終版';
  expect(shortenIdentifier(language)).toBe('作品集👩🏾‍🎨…校訂/最終版');
});

test('a repeated record needs no code until another identity has the same visible facts', () => {
  const rows = ['a1b2c3d4ffee', 'a1b2c3d4ffee', 'a1b2c3d4ff11'];
  const group = (items: string[]) =>
    identityPeers(
      items,
      (id) => id,
      () => ['Shared title'],
    );
  expect(group(rows.slice(0, 2)).size).toBe(0);
  const first = rows[0]!;
  expect(shortenIdentifier(first, [], 8)).toBe('a1b2c3d4');
  const matches = group(rows);
  expect(shortenIdentifier(first, matches.get(first), 8)).toBe('a1b2c3d4ffe');
  expect(shortenIdentifier(rows[2]!, matches.get(rows[2]!), 8)).toBe('a1b2c3d4ff1');
});
