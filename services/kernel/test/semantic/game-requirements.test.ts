import { expect, test } from 'bun:test';
import { bundledDigest } from '@rezics/definitions/bundled';
import type { Statement, StatementInput, Subject } from '../../../../specs/semantic-driver.ts';
import { createReleasedDiscoveryFixture, discoveryKey, discoveryStatement } from '../support/released-discovery.ts';

const minimum = 'rezics:gameMinimumSystemRequirements';
const recommended = 'rezics:gameRecommendedSystemRequirements';
const processor = 'rezics:gameRequirementProcessor';
const memory = 'rezics:gameRequirementMemory';
const byte = 'http://www.wikidata.org/entity/Q8799';

function requirements(
  property: string,
  platformId: string,
  qualifiers: NonNullable<StatementInput['qualifiers']>,
): StatementInput {
  return {
    ...discoveryStatement(property, platformId),
    qualifiers,
    references: [
      {
        parts: [
          {
            property: { id: 'schema:url' },
            value: { type: 'value', content: 'https://example.org/harbour-game/system-requirements' },
          },
        ],
      },
    ],
  };
}

test('exact game requirements compile, validate and round trip through the ordinary native Subject and candidate routes', async () => {
  const fixture = await createReleasedDiscoveryFixture({ version: 1 });
  try {
    const windows = await fixture.createSubject('skos:Concept', 'Windows');
    const linux = await fixture.createSubject('skos:Concept', 'Linux');
    const cpu = await fixture.createSubject('skos:Concept', 'Synthetic processor model');
    const work = await fixture.createSubject('schema:VideoGame', 'Harbour game');
    const addOn = await fixture.createSubject('wd:Q209163', 'Harbour expansion');
    const sibling = await fixture.createSubject('wd:Q20631656', 'Harbour game regional release');
    const measured = (amount: string) => ({
      property: { id: memory },
      value: { type: 'value' as const, content: { amount, unit: byte } },
    });
    const initial = requirements(minimum, windows.id, [measured('+8589934592')]);
    const linuxMinimum = requirements(minimum, linux.id, [measured('+4294967296')]);
    const correction = requirements(recommended, windows.id, [
      { property: { id: processor }, value: { type: 'value', content: cpu.id } },
      measured('+17179869184'),
    ]);
    const release = await fixture.createSubject('wd:Q20631656', 'Harbour game exact release', {
      [minimum]: [initial, linuxMinimum],
    });
    await fixture.adopt(release, discoveryStatement('schema:exampleOfWork', work.id));
    await fixture.adopt(sibling, discoveryStatement('schema:exampleOfWork', work.id));
    const selected = await fixture.adopt(release, correction);

    const current = await fixture.read(release);
    expect(current.status, JSON.stringify(current.body)).toBe(200);
    const facts = (current.body.subject as Subject).statements;
    expect(facts[minimum]).toHaveLength(2);
    expect(facts[recommended]).toHaveLength(1);
    expect(facts[recommended]?.[0]?.id).toBe(selected.candidate);
    for (const expected of [initial, linuxMinimum, correction]) {
      const factsForTier = facts[expected.property.id]!;
      const fact = factsForTier.find((item) => item.value.content === expected.value.content) as Statement;
      expect(fact).toMatchObject({
        value: expected.value,
        qualifiers: expected.qualifiers,
        references: expected.references,
        rezics: { release: bundledDigest },
      });
      expect(fact.references[0]?.hash).toMatch(/^[0-9a-f]{64}$/);
    }
    const related = current.body.related as Record<string, { labels: Record<string, string> }>;
    for (const target of [windows, linux, cpu]) {
      const targetRead = await fixture.read(target);
      expect(targetRead.status).toBe(200);
      expect(related[target.id]?.labels.en).toBe((targetRead.body.subject as Subject).labels.en);
    }

    for (const holder of [work, addOn, sibling]) {
      const read = await fixture.read(holder);
      expect(read.status).toBe(200);
      expect((read.body.subject as Subject).statements[minimum]).toBeUndefined();
      expect((read.body.subject as Subject).statements[recommended]).toBeUndefined();
    }
    for (const holder of [work, addOn]) {
      const response = await fixture.request(
        'editor',
        'POST',
        `/v1/subjects/${holder.id}/candidates`,
        { statement: correction },
        discoveryKey(),
      );
      expect(response.status).toBe(422);
    }

    const invalid = [
      { ...initial, value: { type: 'somevalue' } },
      { ...initial, qualifiers: [] },
      { ...initial, qualifiers: [measured('+1'), measured('+2')] },
      { ...initial, qualifiers: [measured('+0')] },
      { ...initial, references: [] },
      { ...initial, value: { type: 'value', content: work.id } },
    ];
    for (const statement of invalid) {
      const proposed = await fixture.request(
        'editor',
        'POST',
        `/v1/subjects/${release.id}/candidates`,
        { statement },
        discoveryKey(),
      );
      expect(proposed.status, JSON.stringify(proposed.body)).toBe(422);
      const created = await fixture.request(
        'editor',
        'POST',
        '/v1/subjects',
        {
          type: 'wd:Q20631656',
          labels: { en: 'Invalid synthetic requirement' },
          statements: { [minimum]: [statement] },
        },
        discoveryKey(),
      );
      expect(created.status, JSON.stringify(created.body)).toBe(422);
    }
  } finally {
    await fixture.close();
  }
}, 180_000);
