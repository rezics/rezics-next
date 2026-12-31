import { expect, test } from 'bun:test';
import { gameExample, gameId, editionId } from '../src/kernel/fixtures/game-reader';
import { gameReaderEntry, readGameReader } from '../src/features/catalogue/game-reader/model';
import { musicReleaseDate } from '../src/features/catalogue/music-release-reader/model';

test('ordinary Game facts preserve work identity, exact editions, qualified contributions and source meaning without hydration', async () => {
  const fixture = gameExample();
  const page = await fixture.read();
  if (!page.ok) throw new Error('Expected Game work');
  expect(page.admitted).toBe(true);
  expect(page.public.subject.id).toBe(gameId);
  expect(page.editionsAdmitted).toBe(true);
  expect(page.editions.map((row) => row.summary?.id)).toEqual([editionId]);
  expect(page.editions[0]?.assertion?.value.content).toBe(gameId);
  expect(page.groups.find((group) => group.id === 'classification')?.fields.map((field) => field.property)).toContain(
    'schema:gamePlatform',
  );
  const credit = page.groups
    .find((group) => group.id === 'credits')
    ?.fields.find((field) => field.property === 'wdt:P178')?.statements[0];
  expect(credit?.qualifiers[0]?.value.content).toBe('Harbour Studio');
  expect(credit?.references).toEqual(fixture.publicRead.subject.statements['wdt:P178']![0]!.references);
  expect(page.public.subject.sourceRecords).toEqual(fixture.publicRead.subject.sourceRecords);
  expect(page.editions[0]?.assertion?.qualifiers[0]?.value.content).toBe('Trial 0.8 · ja / Windows');
  expect(fixture.calls.map((url) => new URL(url).pathname)).toEqual([
    `/v1/subjects/${gameId}`,
    `/v1/subjects/${gameId}/links`,
  ]);
  const next = await fixture.read({ ...fixture.address, cursor: page.next! });
  expect(next.ok && next.editions).toEqual([]);
  expect(new URL(fixture.calls.at(-1)!).searchParams.get('cursor')).toBe('opaque:game/next');
});

test('mixed genres preserve game facts without manufacturing a release or requiring a genre lookup', async () => {
  const fixture = gameExample('visual-novel');
  const page = await fixture.read();
  if (!page.ok) throw new Error('Expected Game work');
  expect(page.public.subject.type).toBe('schema:VideoGame');
  const fields = page.groups.flatMap((group) => group.fields);
  const genres = fields.find((field) => field.property === 'schema:genre')!.statements;
  expect(genres.map((row) => page.public.related[String(row.value.content)]?.labels?.en)).toEqual([
    'Visual novel',
    'Narrative adventure',
  ]);
  expect(fields.find((field) => field.property === 'schema:gamePlatform')?.statements).toEqual(
    fixture.publicRead.subject.statements['schema:gamePlatform'],
  );
  expect(fixture.calls).toHaveLength(2);
  delete fixture.publicRead.subject.statements['schema:genre'];
  const reclassified = await fixture.read();
  if (!reclassified.ok) throw new Error('Expected the same Game after a genre correction');
  expect(reclassified.public.subject.id).toBe(page.public.subject.id);
  expect(reclassified.editions).toEqual(page.editions);
  expect(reclassified.groups.flatMap((group) => group.fields)).toEqual(
    fields.filter((field) => field.property !== 'schema:genre'),
  );
  fixture.respond(fixture.last);
  const empty = await fixture.read();
  expect(empty.ok && empty.editions).toEqual([]);
  expect(gameReaderEntry('wd:Q209163')).toBe(false);
  expect(gameReaderEntry('wd:Q20631656')).toBe(false);
  const unsupported = await gameExample('unconfigured').read();
  expect(unsupported.ok && unsupported.admitted).toBe(false);
});

test('Game dates keep partial, explicit TBA, no-value and unknown meanings', async () => {
  for (const scenario of ['work', 'tba'] as const) {
    const fixture = gameExample(scenario);
    const date = fixture.publicRead.subject.statements['schema:datePublished']![0]!;
    expect(musicReleaseDate(date, fixture.release.digest, 'en').kind).toBe(scenario === 'tba' ? 'tba' : 'partial');
    expect(musicReleaseDate({ ...date, value: { type: 'novalue' } }, fixture.release.digest, 'en').kind).toBe('none');
    expect(
      musicReleaseDate(
        { ...date, value: { type: 'value', content: { time: '+2024-13-01T00:00:00Z', precision: 11 } } },
        fixture.release.digest,
        'en',
      ).kind,
    ).toBe('unknown');
  }
});

test('bounded release navigation refuses changed identity, cursor loops, duplicates and oversized windows', async () => {
  const fixture = gameExample();
  const first = fixture.first;
  const row = first.links[0]!;
  for (const page of [
    { ...first, links: [{ ...row, summary: { ...row.summary!, id: gameId } }] },
    {
      ...first,
      links: [{ ...row, assertion: { ...row.assertion!, value: { type: 'value' as const, content: editionId } } }],
    },
    { ...first, links: [row, row] },
    { ...first, links: Array.from({ length: 21 }, () => row) },
    { ...first, next: 'x'.repeat(4097) },
  ]) {
    fixture.respond(page);
    expect(await fixture.read()).toEqual({ ok: false, reason: 'unavailable' });
  }
  fixture.respond(first);
  expect(await fixture.read({ ...fixture.address, cursor: first.next! })).toEqual({ ok: false, reason: 'unavailable' });
  expect(
    await readGameReader(fixture.client, fixture.release, { ...fixture.address, type: 'wd:Q20631656' }, 'en'),
  ).toEqual({ ok: false, reason: 'withheld' });
  fixture.fail(404);
  expect(await fixture.read()).toEqual({ ok: false, reason: 'withheld' });
});

test('typed Game actions use selected, unspoiled statements admitted on the holder, without guessing fallbacks', async () => {
  const { gameDestinationFields, gameExternalReading } = await import('../src/features/catalogue/game-reader/external');
  const { factGroups, stageFact } = await import('../src/features/catalogue/subject-facts');
  const fixture = gameExample();
  const { publicRead, release } = fixture;
  const subject = publicRead.subject;
  const play = 'rezics:gamePlayUrl';
  const prototype = subject.statements['wdt:P178']![0]!;
  const row: typeof prototype = {
    ...prototype,
    property: { id: play, data_type: 'url' },
    value: { type: 'value', content: 'https://game.example/start' },
    qualifiers: [],
  };
  const facts = { ok: true as const, public: publicRead, release, source: null };
  expect(factGroups(facts).text).toContain(play);
  expect(stageFact(facts, play, null)?.statement.property.id).toBe(play);
  const fields = gameDestinationFields(release, subject.type);
  const read = () => gameExternalReading(subject, fields);
  expect(read().links).toEqual([]);
  subject.statements[play] = [row];
  const page = await fixture.read();
  expect(page.ok && page.destinationFields).toEqual(fields);
  expect(read().links.map(({ url }) => url.host)).toEqual(['game.example']);
  expect(read().version).toBeUndefined();
  expect(gameDestinationFields(release, 'wd:Q209163')).toEqual([]);
  const withdrawn = structuredClone(release);
  delete withdrawn.properties[play];
  expect(gameExternalReading(subject, gameDestinationFields(withdrawn, subject.type)).links).toEqual([]);
  expect(gameExternalReading({ ...subject, release: 'different' }, fields).links).toEqual([]);
  const preferred: typeof row = { ...row, id: 'other', rank: 'preferred' };
  subject.statements[play] = [row, preferred];
  for (const content of [
    'http://example.test',
    'https://id@host.example',
    '//other.example',
    'https://game.example\\@shop.example',
  ]) {
    preferred.value = { type: 'value', content };
    expect(read().links).toEqual([]);
  }
  preferred.value = { type: 'novalue' };
  expect(read().links).toEqual([]);
  preferred.value = row.value;
  preferred.property = { id: 'schema:url', data_type: 'url' };
  expect(read().links).toEqual([]);
  preferred.property = row.property;
  preferred.qualifiers = [
    {
      property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
      value: { type: 'value', content: { amount: '+1', unit: '1' } },
    },
  ];
  expect(read().links).toEqual([]);
});
