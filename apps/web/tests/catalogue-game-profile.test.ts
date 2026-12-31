import { expect, test } from 'bun:test';
import { gameDraft, gameFields, gameTarget, gameType } from '../src/features/catalogue/game-profile';
import { statementInput } from '../src/features/catalogue/statement-editor';
import {
  gameExample,
  gameId,
  gameAddonId,
  gameProfileFixture,
  gameStatement,
} from '../src/kernel/fake/catalogue-game-profile';

test('Game creation uses the same native write and reader across works, releases and add-ons', async () => {
  for (const type of ['schema:VideoGame', 'wd:Q209163', 'wd:Q20631656']) {
    const fixture = gameProfileFixture();
    const item = gameExample(type);
    const draft = gameDraft(fixture.release, item, Object.values(item.statements).flat());
    expect(draft.errors).toEqual([]);
    expect(gameType(fixture.release, type)).toBe(true);
    const result = await fixture.transport.create({ item: draft.item, key: crypto.randomUUID() });
    expect(result).toEqual({
      ok: true,
      id: gameId,
      reader: {
        state: 'ready',
        href: `/en/subjects/${gameId}/the-lantern-game`,
        identity: { id: gameId, type, label: 'The Lantern Game' },
      },
    });
    expect(fixture.calls.find((call) => call.method === 'POST')).toMatchObject({
      path: '/v1/subjects',
      body: item,
      authorization: 'Bearer fixture',
    });
    expect(fixture.publicRead.subject.type).toBe(type);
    expect(fixture.publicRead.subject.sourceRecords).toEqual([]);
    expect(fixture.calls.filter((call) => call.path === '/v1/subjects' && call.method === 'POST')).toHaveLength(1);
    if (type === 'schema:VideoGame') {
      expect(gameFields(fixture.release, type)).toEqual(
        expect.arrayContaining(['schema:genre', 'schema:gamePlatform', 'wdt:P178', 'wdt:P5732', 'wdt:P3180']),
      );
    }
    expect(fixture.publicRead.subject.statements['schema:gamePlatform']![0]!.qualifiers).toMatchObject([
      { property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'ja' } },
    ]);
    expect(gameFields(fixture.release, type)).not.toContain('schema:name');
    const baseline = structuredClone(fixture.publicRead.subject);
    const correction = statementInput(baseline.statements['schema:inLanguage']![0]!);
    correction.value = { type: 'value', content: 'fr' };
    const proposed = await fixture.transport.facts.propose({
      id: gameId,
      key: crypto.randomUUID(),
      statement: correction,
    });
    expect(proposed.ok && proposed.kind).toBe('proposed-awaiting-review');
    expect(fixture.publicRead.subject).toEqual(baseline);
    expect([...fixture.candidates.values()][0]?.decision).toBeNull();
    expect(fixture.calls.find((call) => call.path.endsWith('/candidates') && call.method === 'POST')?.body).toEqual({
      statement: correction,
    });
    expect(fixture.calls.some((call) => call.path.endsWith(gameId) && call.authorization === null)).toBe(true);
  }
});

test('A game release offers games and add-ons as separate works and keeps each citation', () => {
  const { release } = gameProfileFixture();
  const item = gameExample('wd:Q20631656');
  const property = 'schema:exampleOfWork';
  expect(gameTarget(release, property, 'schema:VideoGame', item.type)).toBe(true);
  expect(gameTarget(release, property, 'wd:Q209163', item.type)).toBe(true);
  expect(gameTarget(release, property, 'schema:SoftwareApplication', item.type)).toBe(false);
  const first = item.statements[property]![0]!;
  const other = gameStatement(property, gameAddonId);
  const result = gameDraft(release, item, [first, other]);
  expect(result.errors).toEqual([]);
  expect(result.item.statements[property]).toEqual([first, other]);
});

test('Uncertain creation retains the exact command; platform correction preserves statement-level language and evidence', async () => {
  const fixture = gameProfileFixture('uncertain');
  const command = { item: gameExample(), key: crypto.randomUUID() };
  expect(await fixture.transport.create(command)).toEqual({ ok: false, reason: 'unavailable' });
  expect((await fixture.transport.create(command)).ok).toBe(true);
  expect(fixture.receipts.size).toBe(1);
  const writes = fixture.calls.filter((call) => call.method === 'POST');
  expect(writes[0]?.key).toBe(writes[1]?.key);
  expect(writes[0]?.body).toEqual(writes[1]?.body);
  const selected = fixture.publicRead.subject.statements['schema:gamePlatform']![0]!;
  const correction = statementInput(selected);
  correction.value = { type: 'value', content: '00000000-0000-4000-8000-00000000f105' };
  const result = await fixture.transport.classifications.propose({
    id: gameId,
    statement: correction,
    key: crypto.randomUUID(),
  });
  expect(result.ok).toBe(true);
  const candidate = [...fixture.candidates.values()][0]!;
  expect(candidate.statement.qualifiers).toEqual(selected.qualifiers);
  expect(candidate.statement.references).toEqual(selected.references);
  expect(fixture.publicRead.subject.statements['schema:gamePlatform']![0]).toEqual(selected);
});
