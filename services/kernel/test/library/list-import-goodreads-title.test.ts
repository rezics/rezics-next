import { afterAll, beforeAll, expect, test } from 'bun:test';
import {
  createReleasedDiscoveryFixture,
  discoveryStatement,
  type CreatedSubject,
  type ReleasedDiscoveryFixture,
} from '../support/released-discovery.ts';

const title = 'Aster (Lantern collection';
let fixture: ReleasedDiscoveryFixture;
let edition: CreatedSubject;

beforeAll(async () => {
  fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native' });
  await fixture.grantAccount('alice', ['gate:library_portability']);
  const work = await fixture.createSubject('schema:Book', title);
  const works = { 'schema:exampleOfWork': [discoveryStatement('schema:exampleOfWork', work.id)] };
  edition = await fixture.createSubject('bf:Instance', title, works);
  const near = await fixture.createSubject('bf:Instance', `${title} sequel`, works);
  await fixture.search!.converge([work, edition, near]);
}, 120_000);

afterAll(async () => fixture?.close(), 180_000);

test('reads a literal uploaded title through live Search and offers only the equal Edition label', async () => {
  const disclosed = await fixture.read(edition);
  expect(disclosed.status).toBe(200);
  const label = (disclosed.body.subject as { labels: { en: string } }).labels.en;
  const reader = await fixture.scoped('alice', ['subject:read', 'library_entry:read', 'library_entry:update']);
  const snapshot = () =>
    fixture.inspect(
      `SELECT (SELECT count(*) FROM search.recent_search WHERE account_id=$1) AS recent,
              (SELECT count(*) FROM search.trending_member WHERE account_id=$1) AS trending,
              (SELECT count(*) FROM library.entry WHERE account_id=$1) AS entries`,
      [reader.accountId],
    );
  const before = await snapshot();

  const response = await reader.request('POST', '/v1/libraryImports/goodreads:preview', {
    csv: `Title,Author,ISBN,ISBN13,Exclusive Shelf\r\n${label},Avery Ray,,,to-read`,
  });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.body.rows).toEqual([
    expect.objectContaining({
      ordinal: 0,
      match: expect.stringMatching(/^(exact|incomplete)$/u),
      rowToken: expect.any(String),
      candidates: [expect.objectContaining({ id: edition.id, label, existingState: null })],
    }),
  ]);
  expect((await snapshot()).rows).toEqual(before.rows);
}, 45_000);
