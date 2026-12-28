import { expect, test } from 'bun:test';
import type { HttpResponse } from '../../../../specs/semantic-driver.ts';
import { discoveryKey, discoveryStatement } from '../support/released-discovery.ts';
import { observeComposedWarmup } from '../search/support/composed-page-cost.ts';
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
    const otherCredit = await world.base.adopt(namesake, discoveryStatement('schema:author', otherAuthor.id));
    const credit = await world.base.adopt(book, discoveryStatement('schema:author', author.id));
    await world.base.catchUp([otherAuthor, author, namesake, book]);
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
      statements: { 'schema:author': [{ id: otherCredit.candidate, value: { type: 'value', content: otherAuthor.id } }] },
    });

    // Title visibility can precede relation readiness. Keep both results in range if the predicate is ignored.
    const filter = { and: [query.filter, { statement: { property: 'schema:author', in: [author.id] } }] };
    const findByAuthor = () =>
      observeComposedWarmup(() =>
        world.request('anonymous', 'POST', '/v1/subjects:search', { ...query, filter, limit: 2 }),
      );
    type Observed = Awaited<ReturnType<typeof findByAuthor>>;
    const stages = ({ stages }: Observed) =>
      stages.map(({ stage, status, reason, sourceReason, coverage, refusal, repair }) => ({
        stage, status, reason, sourceReason, coverage, refusal, repair: !!repair,
      }));
    const history = new Map<string, { count: number; first: number; last: number }>();
    const sample = (attempt: Observed, retry: number) => {
      const key = JSON.stringify(stages(attempt));
      const seen = history.get(key) ?? { count: 0, first: retry, last: retry };
      history.set(key, { ...seen, count: seen.count + 1, last: retry });
    };
    const repairProgress = async (attempt: Observed) => {
      const job = attempt.stages.find(({ job }) => job !== undefined)?.job;
      try {
        const { rows } = await world.base.inspect(
          `SELECT p.revision::text AS revision, p.lease_until>0 AS leased, w.status AS workflow
           FROM search.public_preparation p
           LEFT JOIN dbos.workflow_status w
             ON w.workflow_uuid=format('search.publicPreparation:%s:%s:repair',p.id,p.revision)
           WHERE p.partition_no=0 AND p.prefix=$1 AND p.kind='repair'
             AND ($2::text IS NULL OR p.locator#>>'{job,job}'=$2)
           ORDER BY p.due_at,p.id LIMIT 4`,
          [world.base.search!.indexPrefix, job ?? null],
        );
        return { scoped: job !== undefined, rows };
      } catch {
        return { inspection: 'unavailable' };
      }
    };
    let attempt = await findByAuthor();
    let response = attempt.value;
    let retries = 0;
    sample(attempt, retries);
    const initial = response.status === 503 ? await repairProgress(attempt) : undefined;
    while (response.status === 503 && response.body.code === 'index_not_ready' && response.body.retryable === true) {
      expect(response.headers.get('retry-after')).toBe('1');
      if (Date.now() + 1_000 >= coldPublicationDeadline) break;
      await Bun.sleep(1_000);
      if (Date.now() >= coldPublicationDeadline) break;
      retries++;
      attempt = await findByAuthor();
      response = attempt.value;
      sample(attempt, retries);
    }
    console.info('Book author filter readiness retries', retries);
    console.info('Book author stages', JSON.stringify(
      [...history].map(([key, counts]) => ({ stages: JSON.parse(key), ...counts })),
    ));
    if (response.status === 503 && response.body.code === 'index_not_ready') {
      try {
        const final = await repairProgress(attempt);
        const worker = await world.base.search!.workerStats();
        console.info('Book author progress', JSON.stringify({
          initial, final, adopt: [otherCredit.adoptionHead > 0, credit.adoptionHead > 0],
          started: [worker.startedServices.semantic, worker.startedServices.search],
          registrations: [worker.registrationCounts.semantic, worker.registrationCounts.search],
          defaultModules: worker.defaultModules.join() === worker.registeredModules.join(),
          starters: worker.searchStarterInvocations, stopped: worker.stopped,
        }));
        const comparison = await observeComposedWarmup(() =>
          world.request('anonymous', 'POST', '/v1/subjects:search', {
            text: marker, filter, descriptions: true, limit: 20,
          }),
        );
        const rows = comparison.value.body.subjects;
        console.info('Book author default comparison', JSON.stringify({
          status: comparison.value.status, stages: stages(comparison),
          exact: Array.isArray(rows) && rows.length === 1 && rows[0]?.id === book.id,
        }));
      } catch {
        console.info('Book author diagnostic unavailable');
      }
    }
    const byAuthor = status(response, 200, 'Find the same Book by title and author');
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
