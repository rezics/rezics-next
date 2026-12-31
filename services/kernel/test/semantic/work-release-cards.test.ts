import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledDigest } from '@rezics/definitions/bundled';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import type { HttpResponse, StatementInput } from '../../../../specs/semantic-driver.ts';
import {
  createReleasedDiscoveryFixture,
  discoveryKey,
  discoveryStatement,
  type CreatedSubject,
  type ReleasedDiscoveryFixture,
} from '../support/released-discovery.ts';

let fixture: ReleasedDiscoveryFixture;
function body(response: HttpResponse, status = 200) {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  return response.body as Record<string, any>;
}
type Fact = Parameters<ReleasedDiscoveryFixture['adopt']>[1];
const named = (property: string, content: unknown) =>
  discoveryStatement(property, content as StatementInput['value']['content']);
async function selected(subject: CreatedSubject, fact: Fact) {
  const result = await fixture.adopt(subject, fact);
  expect(result.candidate).toBeTruthy();
  return result;
}

beforeAll(async () => {
  fixture = await createReleasedDiscoveryFixture({ version: 1 });
  await fixture.grant('steward', ['moderation:hide'], GLOBAL_CONTEXT);
});

afterAll(async () => {
  await fixture?.close();
});

test('native comparison composes exact public work membership, current release evidence and current work advice', async () => {
  const work = await fixture.createSubject('schema:VideoGame', 'Native VN work');
  const release = await fixture.createSubject('wd:Q20631656', 'Japanese Windows release');
  const sparse = await fixture.createSubject('wd:Q20631656', 'Sparse actual release');
  const platform = await fixture.createSubject('skos:Concept', 'Windows');
  const format = await fixture.createSubject('skos:Concept', 'Optical disc');
  const status = await fixture.createSubject('skos:Concept', 'Early access');
  const creator = await fixture.createSubject('schema:Person', 'Work creator');
  const publisher = await fixture.createSubject('schema:Organization', 'Release publisher');
  const producer = await fixture.createSubject('schema:Organization', 'Software producer');
  const developer = await fixture.createSubject('schema:Organization', 'Software developer');
  await selected(work, named('schema:author', creator.id));
  const membershipInput = named('schema:exampleOfWork', work.id);
  const membership = await selected(release, membershipInput);
  const sparseMembership = await selected(sparse, named('schema:exampleOfWork', work.id));
  await selected(release, named('schema:gamePlatform', platform.id));
  await selected(release, named('wdt:P437', format.id));
  await selected(release, named('schema:inLanguage', 'ja'));
  const dateInput = named('schema:datePublished', {
    time: '+2004-10-00T00:00:00Z',
    precision: 10,
    calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
  });
  const date = await selected(release, dateInput);
  await selected(release, named('schema:creativeWorkStatus', status.id));
  const producerInput = named('schema:producer', producer.id);
  producerInput.qualifiers = [
    { property: { id: 'wdt:P1932' }, value: { type: 'value', content: 'Harbour Studio source' } },
  ];
  const producerFact = await selected(release, producerInput);
  await selected(release, named('schema:publisher', publisher.id));
  await selected(release, named('wdt:P178', developer.id));
  await selected(release, named('wdt:P2899', { amount: '+17', unit: 'http://www.wikidata.org/entity/Q577' }));
  await fixture.catchUp([work, release, sparse, platform, format, status, creator, publisher, producer, developer]);

  const raw = body(
    await fixture.request(
      'anonymous',
      'GET',
      `/v1/subjects/${work.id}/links?property=schema%3AexampleOfWork&limit=20&language=en`,
    ),
  );
  expect(raw.freshness).toMatchObject({ caught_up: true });
  expect(raw.links).toHaveLength(2);
  expect(raw.workReleaseCards.state).toBe('available');
  const cards = raw.workReleaseCards.cards as Record<string, any>[];
  const card = cards.find((entry) => entry.subject === release.id)!;
  const sparseCard = cards.find((entry) => entry.subject === sparse.id)!;
  expect(card.membership.id).toBe(membership.candidate);
  expect(card.membership.property.id).toBe('schema:exampleOfWork');
  expect(card.membership.value.content).toBe(work.id);
  expect(card.membership.references).toEqual([
    {
      hash: 'ea95ee58649fa1465e87b1c6a5946826a1a81067c1776aa38488d54ddcab73f8',
      parts: [
        {
          property: { id: 'schema:url', data_type: 'url' },
          value: membershipInput.references![0]!.parts[0]!.value,
        },
      ],
    },
  ]);
  expect(card.membership.rezics).toMatchObject({ release: bundledDigest });
  expect(card.fields['schema:gamePlatform']).toMatchObject({
    state: 'available',
    statements: [{ value: { content: platform.id } }],
    related: { [platform.id]: { id: platform.id, label: { value: expect.stringContaining('Windows') } } },
  });
  expect(card.fields['wdt:P437']).toMatchObject({
    state: 'available',
    statements: [{ value: { content: format.id } }],
    related: { [format.id]: { id: format.id, label: { value: expect.stringContaining('Optical disc') } } },
  });
  expect(card.fields['schema:inLanguage'].statements[0].value.content).toBe('ja');
  expect(card.fields['schema:datePublished'].statements[0]).toMatchObject({
    id: date.candidate,
    value: {
      type: 'value',
      content: {
        time: '+2004-10-00T00:00:00Z',
        precision: 10,
        calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
      },
    },
    references: dateInput.references,
  });
  expect(card.fields['schema:creativeWorkStatus'].statements[0].value.content).toBe(status.id);
  expect(card.fields['wdt:P2899'].statements[0].value.content).toEqual({
    amount: '+17',
    unit: 'http://www.wikidata.org/entity/Q577',
  });
  expect(card.fields['schema:publisher'].related[publisher.id].label.value).toContain('Release publisher');
  expect(card.fields['schema:producer'].statements[0]).toMatchObject({
    id: producerFact.candidate,
    qualifiers: producerInput.qualifiers,
    references: producerInput.references,
    rank: 'preferred',
    rezics: { release: bundledDigest, revision: expect.any(Number) },
  });
  expect(card.fields['schema:producer'].related[producer.id].label.value).toContain('Software producer');
  expect(card.fields['wdt:P178'].related[developer.id].label.value).toContain('Software developer');
  const workRead = body(await fixture.read(work, 'anonymous'));
  expect(workRead.subject.statements['schema:author'][0].value.content).toBe(creator.id);
  expect(card.fields['schema:author']).toBeUndefined();
  expect(card.fields['wdt:P5804'].state).toBe('unsupported');
  expect(card.fields['schema:publisher'].state).toBe('available');
  expect(sparseCard.membership.id).toBe(sparseMembership.candidate);
  expect(sparseCard.fields['wdt:P2899'].state).toBe('missing');
  expect(sparseCard.fields['schema:producer'].state).toBe('missing');

  const wide = body(
    await fixture.request(
      'anonymous',
      'GET',
      `/v1/subjects/${work.id}/links?property=schema%3AexampleOfWork&limit=21&language=en`,
    ),
  );
  expect(wide.links).toHaveLength(2);
  expect(wide.workReleaseCards).toEqual({ state: 'unavailable' });

  const advice = body(await fixture.request('alice', 'GET', `/v1/subjects/${work.id}?includeViewerActions=true`));
  expect(advice.viewerActions.state).toBe('available');
  expect(JSON.stringify(advice.viewerActions)).not.toMatch(/publish/i);

  body(
    await fixture.request(
      'steward',
      'POST',
      `/v1/subjects/${developer.id}:hide`,
      { reason: 'Conceal target' },
      discoveryKey(),
    ),
  );
  await fixture.catchUp([developer]);
  const hidden = body(
    await fixture.request(
      'anonymous',
      'GET',
      `/v1/subjects/${work.id}/links?property=schema%3AexampleOfWork&limit=20&language=en`,
    ),
  );
  const hiddenCard = (hidden.workReleaseCards.cards as Record<string, any>[]).find(
    (entry) => entry.subject === release.id,
  )!;
  expect(hiddenCard.fields['wdt:P178'].state).toBe('withheld');
  expect(JSON.stringify(hiddenCard)).not.toContain(developer.id);
});

test('withholding a multi-developer field leaves only independently disclosed card summaries', async () => {
  const driver = fixture;
  const work = await driver.createSubject('schema:VideoGame', 'Shared development');
  const first = await driver.createSubject('schema:Organization', 'River studio');
  const second = await driver.createSubject('schema:Organization', 'Hill studio');
  const publisher = await driver.createSubject('schema:Organization', 'Third party publisher');
  const release = await driver.createSubject('wd:Q20631656', 'Co-produced release', {
    'schema:exampleOfWork': [named('schema:exampleOfWork', work.id)],
    'wdt:P178': [named('wdt:P178', first.id), named('wdt:P178', second.id)],
    'schema:publisher': [named('schema:publisher', publisher.id)],
  });
  await driver.catchUp([work, release, first, second, publisher]);
  const visit = async () => {
    const page = body(
      await driver.request(
        'anonymous',
        'GET',
        `/v1/subjects/${work.id}/links?property=schema%3AexampleOfWork&limit=20&language=en`,
      ),
    );
    expect(page.workReleaseCards.state).toBe('available');
    expect(page.workReleaseCards.cards).toHaveLength(1);
    const card = page.workReleaseCards.cards[0];
    expect(card.subject).toBe(release.id);
    expect(card.related[publisher.id].id).toBe(publisher.id);
    return card;
  };
  const original = await visit();
  const developers = original.fields['wdt:P178'].statements.map(
    (statement: { value: { content: string } }) => statement.value.content,
  ) as string[];
  expect([...developers].sort()).toEqual([first.id, second.id].sort());
  for (const id of developers) expect(original.related[id].id).toBe(id);
  const concealed = developers[1] === first.id ? first : second;
  const visible = concealed === first ? second : first;
  body(
    await driver.request(
      'steward',
      'POST',
      `/v1/subjects/${concealed.id}:hide`,
      { reason: 'Conceal one co-developer' },
      discoveryKey(),
    ),
  );
  await driver.catchUp([concealed]);
  const current = await visit();
  expect(current.fields['wdt:P178']).toEqual({ state: 'withheld' });
  expect(body(await driver.read(visible, 'anonymous')).subject.id).toBe(visible.id);
  for (const id of developers) expect(current.related[id]).toBeUndefined();
});
