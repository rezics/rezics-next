import { expect, test } from 'bun:test';
import type { HttpResponse } from '../../../../specs/semantic-driver.ts';
import { discoveryKey } from '../support/released-discovery.ts';
import { createReleasedLibraryPopulation } from './support/released-library-population.ts';

function status(response: HttpResponse, expected: number, step: string) {
  expect(response.status, `${step}: ${JSON.stringify(response.body)}`).toBe(expected);
  return response.body;
}

test('a Book chosen from a search continuation keeps its exact identity through detail, private save, and removal', async () => {
  // The initial Subject generation must publish inside this journey's existing deadline.
  const world = await createReleasedLibraryPopulation({
    version: 1,
    search: 'native',
    coldPublicationDeadline: Date.now() + 160_000,
  });
  try {
    // Two identically named Books force the client to carry the returned subject identity, not a title guess.
    const marker = `cataloguelibrary${crypto.randomUUID().replaceAll('-', '').replace(/[0-9]/g, 'a')}`;
    const title = `${marker} — controlled discovery test case`;
    const twins = [
      await world.base.createSubject('schema:Book', marker),
      await world.base.createSubject('schema:Book', marker),
    ];
    await world.base.catchUp(twins);
    const ids = twins.map(({ id }) => id).sort();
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
    expect(first.subjects).toMatchObject([{ id: ids[0] }]);
    expect(first.next).toBeString();
    const second = status(await search(first.next as string), 200, 'Read the selected result using the opaque cursor');
    expect(second.subjects).toMatchObject([
      { id: ids[1], base: { id: ids[1], url: { id: ids[1] }, title: { value: title, language: 'en' } } },
    ]);
    const [selected] = second.subjects as { base: { url: { id: string } } }[];
    if (!selected) throw new Error('Expected the selected Book on the second page');
    const subjectRoute = `/v1/subjects/${selected.base.url.id}`;
    const detail = status(await world.request('alice', 'GET', subjectRoute), 200, 'Open exactly the selected Book');
    expect(detail.subject).toMatchObject({ id: ids[1], type: 'schema:Book', labels: { en: title } });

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
    status(await world.request('alice', 'GET', `/v1/libraryEntries/${ids[0]}`), 404, 'The namesake is not saved');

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
