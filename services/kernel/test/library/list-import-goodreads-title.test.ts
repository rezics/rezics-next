import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createSubjectIndex, subjectAlias, subjectIndexName } from '../../src/search/indices.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { subjectPartition } from '../../src/search/source.ts';
import {
  createReleasedDiscoveryFixture,
  discoveryStatement,
  type CreatedSubject,
  type ReleasedDiscoveryFixture,
} from '../support/released-discovery.ts';

const title = 'Aster (Lantern collection';
let fixture: ReleasedDiscoveryFixture;
let edition: CreatedSubject;
let label: string;

async function currentTitle(subject: CreatedSubject) {
  const deadline = Date.now() + 20_000;
  let response = await fixture.read(subject);
  while (response.status === 503 && Date.now() < deadline) {
    await Bun.sleep(100);
    response = await fixture.read(subject);
  }
  expect(response.status).toBe(200);
  return (response.body.subject as { labels: { en: string } }).labels.en;
}

beforeAll(async () => {
  fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native' });
  await fixture.grantAccount('alice', ['gate:library_portability']);
  const work = await fixture.createSubject('schema:Book', title);
  const works = { 'schema:exampleOfWork': [discoveryStatement('schema:exampleOfWork', work.id)] };
  edition = await fixture.createSubject('bf:Instance', title, works);
  const near = await fixture.createSubject('bf:Instance', `${title} sequel`, works);
  label = await currentTitle(edition);
  await currentTitle(near);
  const endpoint = process.env.OPENSEARCH_URL;
  if (!endpoint || !fixture.search) throw new Error('Native title acceptance requires the isolated Search fixture');
  await fixture.search.backgroundWork('paused');
  const engine = createOpenSearch(endpoint);
  const prefix = fixture.search.indexPrefix;
  const index = subjectIndexName(prefix, 1);
  await createSubjectIndex(engine, prefix, 1);
  // The second hit intentionally carries an older title. Semantic must check the current Edition label.
  for (const { id } of [edition, near]) {
    await engine.request(
      'PUT',
      `/${index}/_doc/${id}`,
      {
        id,
        type: 'bf:Instance',
        partition: subjectPartition(id),
        security_revision: 1,
        names: [label],
        name_sort: label,
      },
      { query: { refresh: true } },
    );
  }
  await engine.request('POST', '/_aliases', { actions: [{ add: { index, alias: subjectAlias(prefix) } }] });
}, 120_000);

afterAll(async () => fixture?.close(), 180_000);

test('reads a literal uploaded title through live Search and offers only the equal Edition label', async () => {
  const reader = await fixture.scoped('alice', ['subject:read', 'library_entry:read', 'library_entry:update']);
  const snapshot = () =>
    fixture.inspect(
      `SELECT (SELECT count(*) FROM search.recent_search WHERE account_id=$1) AS recent,
              (SELECT count(*) FROM search.trending_member WHERE account_id=$1) AS trending,
              (SELECT count(*) FROM semantic.public_filter_read_definition) AS definitions,
              (SELECT count(*) FROM search.public_filter_registration) AS registrations,
              (SELECT count(*) FROM search.public_preparation) AS preparations,
              (SELECT count(*) FROM library.entry WHERE account_id=$1) AS entries`,
      [reader.accountId],
    );
  const before = await snapshot();

  const payload = {
    csv: `Title,Author,ISBN,ISBN13,Exclusive Shelf\r\n${label},Avery Ray,080442957X,9780374602642,to-read`,
  };
  const path = '/v1/libraryImports/goodreads:preview';
  const deadline = Date.now() + 15_000;
  let response = await reader.request('POST', path, payload);
  while (response.status === 200 && !(response.body.rows as { candidates: unknown[] }[])[0]?.candidates.length) {
    if (Date.now() >= deadline) break;
    await Bun.sleep(100);
    response = await reader.request('POST', path, payload);
  }
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.body.rows).toEqual([
    expect.objectContaining({
      ordinal: 0,
      basis: 'title',
      duplicateOf: null,
      match: expect.stringMatching(/^(exact|incomplete)$/u),
      rowToken: expect.any(String),
      candidates: [expect.objectContaining({ id: edition.id, label, existingState: null })],
    }),
  ]);
  expect((await snapshot()).rows).toEqual(before.rows);
}, 45_000);
