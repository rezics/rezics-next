import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { acquireWikidataPlace, readWikidataPlace } from '../src/on-demand/wikidata-place.ts';

const snapshots = new Map(
  readFileSync(new URL('./fixtures/wikidata-gazetteer.jsonl', import.meta.url), 'utf8')
    .trimEnd()
    .split('\n')
    .map((text) => [JSON.parse(text).id as string, text]),
);
const sourceText = (externalId: string): string => snapshots.get(externalId)!;
const place = (externalId: string) => readWikidataPlace({ externalId, text: sourceText(externalId) });
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

test('converts the pinned CC0 city, administrative areas and venue with exact references', () => {
  const japan = place('Q17');
  const tokyo = place('Q1490');
  const hachioji = place('Q208863');
  const bunkyo = place('Q212713');
  const koraku = place('Q11488350');
  const dome = place('Q733748');
  const theater = place('Q657896');
  expect(japan).toMatchObject({ kind: 'country', parents: [] });
  expect(tokyo).toMatchObject({
    kind: 'administrativeArea',
    source: {
      source: 'wikidata',
      external_id: 'Q1490',
      record_revision: '2576286441',
      digest: sha256(sourceText('Q1490')),
      converter_revision: 'wikidata-place@1',
      field_group: 'facts',
    },
    citation: 'https://www.wikidata.org/wiki/Special:EntityData/Q1490.json?revision=2576286441',
    parents: [{ externalId: japan.source.external_id, claimId: 'Q1490$A77946FF-5B9F-4352-9341-45A735160710' }],
  });
  expect(tokyo.names).toContainEqual({ language: 'ja', value: '東京都', kind: 'primary' });
  expect(tokyo.names).toContainEqual({ language: 'en', value: 'Tokyo Metropolis', kind: 'alias' });
  expect(tokyo.points).toEqual([
    {
      coordinates: [139.69166666666666, 35.68944444444445],
      accuracyMeters: expect.closeTo(30.888, 2),
      claimId: 'Q1490$EA5AC733-7FFC-4BE4-A029-0AD30C14DE7C',
    },
  ]);
  expect(hachioji.kind).toBe('city');
  expect(hachioji.parents).toEqual([
    { externalId: tokyo.source.external_id, claimId: 'q208863$44d34d28-4ce2-0845-72f4-6e0046ad2452' },
  ]);
  expect(hachioji.gaps.filter(({ property }) => property === 'P131')).toHaveLength(3);
  expect(bunkyo.parents[0]?.externalId).toBe(tokyo.source.external_id);
  expect(koraku.parents[0]?.externalId).toBe(bunkyo.source.external_id);
  expect(dome).toMatchObject({
    kind: 'venue',
    address: { lines: [{ language: 'ja', value: '〒112-0004 東京都文京区後楽1-3-61' }] },
    parents: [{ externalId: koraku.source.external_id }],
    countries: [{ externalId: japan.source.external_id }],
  });
  expect(theater).toMatchObject({
    kind: 'venue',
    address: { lines: [{ language: 'ja', value: '東京都新宿区霞ヶ丘町4番1号' }], postalCode: '160-0013' },
  });
});

test('retains Earth coordinate and current parent alternatives without treating P17 as containment', () => {
  const raw = JSON.parse(sourceText('Q733748'));
  const [original] = raw.claims.P625;
  const allowed = structuredClone(original);
  allowed.id = 'Q733748$0e266764-190f-4ed0-a9e1-eb961de5a991';
  allowed.rank = 'preferred';
  allowed.mainsnak.datavalue.value.longitude = 139.752;
  const offEarth = structuredClone(allowed);
  offEarth.id = 'Q733748$0e266764-190f-4ed0-a9e1-eb961de5a992';
  offEarth.mainsnak.datavalue.value.globe = 'http://www.wikidata.org/entity/Q111';
  raw.claims.P625.push(allowed, offEarth);
  const parent = structuredClone(raw.claims.P131[0]);
  parent.id = 'Q733748$0e266764-190f-4ed0-a9e1-eb961de5a993';
  parent.mainsnak.datavalue.value = { 'entity-type': 'item', id: 'Q212713', 'numeric-id': 212713 };
  raw.claims.P131.push(parent);
  const result = readWikidataPlace({ externalId: 'Q733748', text: JSON.stringify(raw) });
  expect(result.points.map(({ claimId }) => claimId)).toEqual([original.id, allowed.id]);
  expect(result.gaps).toContainEqual({ property: 'P625', claimId: offEarth.id, reason: 'unsupported-value' });
  expect(result.parents.map(({ externalId }) => externalId)).toEqual(['Q11488350', 'Q212713']);
  expect(result.countries.map(({ externalId }) => externalId)).toEqual(['Q17']);
});

test('pins genuine source identity, revision, claim ownership and raw digest before returning mapped data', () => {
  const original = sourceText('Q1490');
  expect(() => readWikidataPlace({ externalId: 'Q17', text: original })).toThrow('item identity');
  expect(() => readWikidataPlace({ externalId: 'Q1490', text: original + '\n', sha256: sha256(original) })).toThrow(
    'digest did not match',
  );
  const raw = JSON.parse(original);
  raw.lastrevid = 1.5;
  expect(() => readWikidataPlace({ externalId: 'Q1490', text: JSON.stringify(raw) })).toThrow('entity revision');
  raw.lastrevid = 2576286441;
  raw.claims.P625[0].id = 'Q17$EA5AC733-7FFC-4BE4-A029-0AD30C14DE7C';
  expect(() => readWikidataPlace({ externalId: 'Q1490', text: JSON.stringify(raw) })).toThrow('claim identity');
});

test('large name sets require an explicit language selection while retaining the input digest', () => {
  const raw = JSON.parse(sourceText('Q1490'));
  raw.aliases.de = Array.from({ length: 64 }, (_, index) => ({ language: 'de', value: `Name ${index}` }));
  const text = JSON.stringify(raw);
  expect(() => readWikidataPlace({ externalId: 'Q1490', text })).toThrow('at most 64 Wikidata names');
  const result = readWikidataPlace({ externalId: 'Q1490', text, languages: ['ja'] });
  expect(result.source.digest).toBe(sha256(text));
  expect(result.names).toContainEqual({ language: 'ja', value: '東京都', kind: 'primary' });
  expect(result.names.every(({ language }) => language === 'ja')).toBe(true);
});

test('acquires one official EntityData record without sending catalogue credentials', async () => {
  const item = JSON.parse(sourceText('Q733748'));
  const body = JSON.stringify({ entities: { Q733748: item } }) + '\n';
  const fetcher = (async (input, init) => {
    const request = new Request(input, init);
    expect(request.url).toBe('https://www.wikidata.org/wiki/Special:EntityData/Q733748.json');
    expect(request.headers.get('authorization')).toBeNull();
    expect(init?.credentials).toBe('omit');
    expect(request.redirect).toBe('error');
    return new Response(body);
  }) as typeof fetch;
  const result = await acquireWikidataPlace('Q733748', { fetch: fetcher });
  expect(result.source.digest).toBe(sha256(body));
  expect(result.source.record_revision).toBe(String(item.lastrevid));
  expect(result.citation).toContain(`?revision=${item.lastrevid}`);
});
