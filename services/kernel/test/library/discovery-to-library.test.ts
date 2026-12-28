import { expect, test } from 'bun:test';
import type { HttpResponse } from '../../../../specs/semantic-driver.ts';
import { discoveryKey, discoveryStatement } from '../support/released-discovery.ts';
import { createReleasedLibraryPopulation } from './support/released-library-population.ts';

function status(response: HttpResponse, expected: number, step: string) {
  expect(response.status, `${step}: ${JSON.stringify(response.body)}`).toBe(expected);
  return response.body;
}

test('a Book chosen from a search continuation keeps its exact identity through detail, private save, and removal', async () => {
  // The initial Subject generation must publish inside this journey's existing deadline.
  const coldPublicationDeadline = Date.now() + 160_000;
  const world = await createReleasedLibraryPopulation({
    version: 1,
    search: 'native',
    coldPublicationDeadline,
  });
  try {
    // Two identically named Books force the client to carry the returned subject identity, not a title guess.
    const marker = `cataloguelibrary${crypto.randomUUID().replaceAll('-', '').replace(/[0-9]/g, 'a')}`;
    const title = `${marker} — controlled discovery test case`;
    const otherAuthor = await world.base.createSubject('schema:Person', 'Nora Park');
    const author = await world.base.createSubject('schema:Person', 'Cora Lin');
    const twins = [
      await world.base.createSubject('schema:Book', marker),
      await world.base.createSubject('schema:Book', marker),
    ].sort((a, b) => a.id.localeCompare(b.id));
    const namesake = twins[0]!;
    const book = twins[1]!;
    await world.base.catchUp([otherAuthor, author, namesake, book]);

    // Start the edit clock only on an active, unfenced generation with no pending Subject homes.
    const native = world.base.search!;
    for (;;) {
      const {
        rows: [job],
      } = await world.base.inspect<{ phase: string; home: number; fenced: boolean }>(
        `SELECT phase,home,fence IS NOT NULL AS fenced FROM search.generation_publication
         WHERE partition_no=0 AND prefix=$1 AND family='subjects' ORDER BY generation DESC LIMIT 1`,
        [native.indexPrefix],
      );
      const behind = job?.phase === 'active' && !job.fenced ? (await native.freshness()).behind : null;
      if (Date.now() >= coldPublicationDeadline)
        throw new Error(`Initial Subject publication did not settle: ${JSON.stringify({ job, behind })}`);
      if (behind === 0) break;
      await Bun.sleep(250);
    }
    const editStarted = performance.now();
    const otherCredit = await world.base.adopt(namesake, discoveryStatement('schema:author', otherAuthor.id));
    const credit = await world.base.adopt(book, discoveryStatement('schema:author', author.id));
    const query = {
      text: marker,
      filter: { type: { in: ['schema:Book'] } },
      languages: ['en'],
      sort: 'id',
      limit: 1,
    } as const;
    const search = (cursor?: string) =>
      world.request('anonymous', 'POST', '/v1/subjects:search', { ...query, ...(cursor ? { cursor } : {}) });

    const first = status(await search(), 200, 'Read the first public result');
    expect(first.subjects).toMatchObject([
      { id: namesake.id, base: { url: { id: namesake.id }, title: { value: title, language: 'en' } } },
    ]);
    expect(first.next).toBeString();
    const second = status(await search(first.next as string), 200, 'Read the selected result using the opaque cursor');
    expect(second.subjects).toMatchObject([
      { id: book.id, base: { id: book.id, url: { id: book.id }, title: { value: title, language: 'en' } } },
    ]);
    const [selected] = second.subjects as { base: { url: { id: string } } }[];
    if (!selected) throw new Error('Expected the selected Book on the second page');

    const otherDetail = status(
      await world.request('anonymous', 'GET', `/v1/subjects/${namesake.id}`),
      200,
      'Check the competing author on the first Book',
    );
    expect(otherDetail.subject).toMatchObject({
      id: namesake.id,
      statements: {
        'schema:author': [{ id: otherCredit.candidate, value: { type: 'value', content: otherAuthor.id } }],
      },
    });

    // Title visibility can precede relation readiness. Keep both results in range if the predicate is ignored.
    const findByAuthor = () =>
      world.request('anonymous', 'POST', '/v1/subjects:search', {
        ...query,
        filter: { and: [query.filter, { statement: { property: 'schema:author', in: [author.id] } }] },
        limit: 2,
      });
    let response = await findByAuthor();
    let retries = 0;
    while (response.status === 503 && response.body.code === 'index_not_ready' && response.body.retryable === true) {
      expect(response.headers.get('retry-after')).toBe('1');
      if (performance.now() + 1_000 >= editStarted + 60_000) break;
      await Bun.sleep(1_000);
      if (performance.now() >= editStarted + 60_000) break;
      retries++;
      response = await findByAuthor();
    }
    const editElapsed = performance.now() - editStarted;
    console.info('Book author filter readiness', { retries, editElapsed });
    const byAuthor = status(response, 200, 'Find the same Book by title and author');
    expect(editElapsed).toBeLessThanOrEqual(60_000);
    expect(byAuthor.subjects).toHaveLength(1);
    expect(byAuthor.subjects).toMatchObject([
      { id: selected.base.url.id, base: { url: { id: book.id }, title: { value: title, language: 'en' } } },
    ]);

    const subjectRoute = `/v1/subjects/${selected.base.url.id}`;
    const detail = status(await world.request('alice', 'GET', subjectRoute), 200, 'Open exactly the selected Book');
    expect(detail.subject).toMatchObject({
      id: book.id,
      type: 'schema:Book',
      labels: { en: title },
      statements: { 'schema:author': [{ id: credit.candidate, value: { type: 'value', content: author.id } }] },
    });

    const { id } = detail.subject as { id: string };
    const path = `/v1/libraryEntries/${id}`;
    status(await world.request('alice', 'GET', path), 404, 'Selected Book is not already saved');
    const planned = world.profile('schema:Book').profile.entryStateSet?.states.find(({ role }) => role === 'planned');
    expect(planned, 'released Book profile must offer a planned reading state').toBeDefined();

    const put = status(
      await world.request('alice', 'PUT', path, { state: planned!.id }, discoveryKey()),
      201,
      'Save the selected Book',
    );
    const expected = {
      subjectId: id,
      state: planned!.id,
      revision: expect.any(Number),
      incarnationId: expect.any(String),
    };
    expect(put.libraryEntry).toMatchObject(expected);
    const own = status(await world.request('alice', 'GET', path), 200, 'Read the newly committed private entry');
    expect(own.libraryEntry).toEqual(put.libraryEntry);
    const ownList = status(
      await world.request('alice', 'GET', '/v1/libraryEntries?limit=2'),
      200,
      'Read the owner list',
    );
    expect(ownList.libraryEntries).toMatchObject([expected]);
    status(await world.request('bob', 'GET', path), 404, 'Another signed-in account cannot see the save');
    status(await world.request('alice', 'GET', `/v1/libraryEntries/${namesake.id}`), 404, 'The namesake is not saved');

    // Carry the actual returned incarnation and revision so removal is bound to this save.
    const { revision, incarnationId } = own.libraryEntry as { revision: number; incarnationId: string };
    const fence = new URLSearchParams({ revision: String(revision), incarnationId });
    status(
      await world.request('alice', 'DELETE', `${path}?${fence}`, undefined, discoveryKey()),
      204,
      'Remove this exact private Library entry',
    );
    status(await world.request('alice', 'GET', path), 404, 'Point read no longer finds the save');
    const after = status(
      await world.request('alice', 'GET', '/v1/libraryEntries?limit=2'),
      200,
      'Owner list no longer includes the save',
    );
    expect(after.libraryEntries).toEqual([]);

    const publicDetail = status(
      await world.request('anonymous', 'GET', subjectRoute),
      200,
      'Removing a save does not alter the public Book',
    );
    expect(publicDetail.subject).toMatchObject({ id, type: 'schema:Book', labels: { en: title } });
  } finally {
    await world.close();
  }
}, 240_000);
