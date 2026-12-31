import { expect, test } from 'bun:test';
import type { HttpResponse, Part } from '../../../../specs/semantic-driver.ts';
import type { CollectionView, MemberView } from '../../src/library/collection-reads.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createReleasedDiscoveryFixture, discoveryKey, discoveryStatement } from '../support/released-discovery.ts';

function body(response: HttpResponse, expected = 200) {
  expect(response.status, JSON.stringify(response.body)).toBe(expected);
  return response.body;
}

const qualifier = (id: string, content: string): Part => ({ property: { id }, value: { type: 'value', content } });
const match = (revision: number) => ({ ...discoveryKey(), 'If-Match': `"${revision}"` });

test('a private plan, two appearances of a Chapter, and a shared guide keep independent stops and decisions', async () => {
  const f = await createReleasedDiscoveryFixture({ version: 1 });
  try {
    await f.setup.openFeatures(['personal_library']);
    const chapter = await f.createSubject('schema:Chapter', 'Crossing');
    const series = await f.createSubject('schema:BookSeries', 'At the river');
    const book = await f.createSubject('schema:Book', 'Collected crossings');
    const membership = await f.adopt(book, discoveryStatement('wdt:P179', series.id));
    const language = await f.adopt(book, discoveryStatement('schema:inLanguage', 'ja'));
    const firstSlot = await f.createSubject('skos:Concept', 'Opening');
    const secondSlot = await f.createSubject('skos:Concept', 'Reprise');
    const episode = await f.createSubject('schema:Episode', 'The crossing on screen');
    const placement = (slot: string, position: string) => ({
      ...discoveryStatement('rezics:chapter', chapter.id),
      qualifiers: [qualifier('schema:position', position), qualifier('wdt:P642', slot)],
    });
    const use = (kind: string) => ({
      ...discoveryStatement('rezics:featuresWork', chapter.id),
      qualifiers: [qualifier('rezics:workUse', kind)],
    });
    const first = await f.adopt(book, placement(firstSlot.id, '1'));
    const second = await f.adopt(book, placement(secondSlot.id, '12'));
    const source = await f.adopt(episode, use('adaptation'));
    await f.catchUp([chapter, book, series, episode]);
    const firstStop = {
      subjectId: chapter.id,
      destination: {
        context: GLOBAL_CONTEXT,
        holderId: book.id,
        statement: first.candidate,
        language: 'ja',
        languageStatement: language.candidate,
        series: { id: series.id, statement: membership.candidate },
        origin: { id: episode.id, statement: source.candidate },
      },
    };
    const secondStop = {
      subjectId: chapter.id,
      destination: { context: GLOBAL_CONTEXT, holderId: book.id, statement: second.candidate },
    };

    const collections = '/v1/collections';
    const preview = body(
      await f.request('alice', 'POST', collections + '/plan-preview', {
        plan: [
          firstStop,
          { ...secondStop, subjectId: episode.id },
          // The same statement and an English catalogue title cannot establish an English publication.
          { ...firstStop, destination: { ...firstStop.destination, language: 'en' } },
        ],
      }),
    );
    expect(preview.members).toMatchObject([
      { subjectId: chapter.id, destination: { ...firstStop.destination, state: 'available', position: '1' } },
      { subjectId: episode.id, destination: { state: 'unavailable' } },
      { subjectId: chapter.id, destination: { state: 'unavailable' } },
    ]);
    expect(JSON.stringify(preview)).not.toContain(second.candidate);

    const plan = Array.from({ length: 13 }, (_, i) => (i === 1 ? secondStop : firstStop));
    const draft = { title: 'Across both versions', visibility: 'private', plan };
    body(await f.request('alice', 'POST', collections, { ...draft, plan: [...plan, secondStop] }, discoveryKey()), 400);
    const key = discoveryKey();
    const save = async () =>
      body(await f.request('alice', 'POST', collections, draft, key), 201).collection as CollectionView;
    const saved = await save();
    expect((await save()).id).toBe(saved.id);
    const guide = collections + '/' + saved.id;
    const members = async (persona: 'alice' | 'bob' | 'anonymous', path: string) =>
      body(await f.request(persona, 'GET', path + '/members?limit=20')).members as MemberView[];
    const stops = await members('alice', guide);
    expect(new Set(stops.map((row) => row.id)).size).toBe(13);
    expect(stops.map((row) => row.destination)).toMatchObject(
      plan.map(({ destination }) => ({ state: 'available', ...destination })),
    );
    const start = stops[0]!;
    const reprise = stops[1]!;
    const last = stops[12]!;
    const address = (member: MemberView) => guide + '/members/' + member.id;
    const detail = async () => body(await f.request('alice', 'GET', guide)).collection as CollectionView;
    expect((await detail()).reading).toEqual({ revision: 0, currentMemberId: start.id });
    const mark = (row: MemberView, choice: string, readingRevision: number) =>
      f.request('alice', 'PATCH', address(row), { choice, readingRevision }, match(saved.revision));
    expect(body(await mark(start, 'done', 0))).toMatchObject({
      reading: { revision: 1, currentMemberId: null },
      member: { readingChoice: 'done' },
    });
    body(await mark(last, 'current', 0), 409);
    body(await mark(reprise, 'skip', 1));
    body(await mark(last, 'current', 2));
    expect(await detail()).toMatchObject({
      revision: saved.revision,
      reading: { revision: 3, currentMemberId: last.id },
    });
    const ownerPath = address(last) + '?ownerManagement=true';
    expect(body(await f.request('alice', 'GET', ownerPath)).member).toMatchObject({
      id: last.id,
      destination: firstStop.destination,
    });
    body(await f.request('bob', 'GET', ownerPath), 404);
    expect((await members('alice', guide)).map((row) => row.readingChoice)).toEqual(
      plan.map((_, i) => (i === 0 ? 'done' : i === 1 ? 'skip' : undefined)),
    );

    // Two identical placements are still separate occurrences. A rejected target
    // must leave the current pointer and both revision preconditions intact.
    const finish = (from: MemberView, to: MemberView, headers = match(saved.revision)) =>
      f.request(
        'alice',
        'PATCH',
        address(from),
        { choice: 'done', readingRevision: 3, continueAtMemberId: to.id },
        headers,
      );
    body(await finish(last, last), 400);
    body(await finish(last, start), 409);
    body(await finish(last, reprise), 409);
    body(await finish(stops[2]!, stops[3]!), 409);
    const handoff = match(saved.revision);
    const finished = body(await finish(last, stops[3]!, handoff));
    expect(finished).toMatchObject({
      member: { id: last.id, readingChoice: 'done' },
      reading: { revision: 4, currentMemberId: stops[3]!.id },
    });
    expect(body(await finish(last, stops[3]!, handoff))).toEqual(finished);
    body(await finish(last, stops[2]!, handoff), 422);
    expect(await detail()).toMatchObject({
      revision: saved.revision,
      reading: { revision: 4, currentMemberId: stops[3]!.id },
    });

    // The plan editor still has the empty note when a second editor saves text.
    expect(last.note).toBeNull();
    const edit = (patch: unknown, headers: Record<string, string> = match(saved.revision)) =>
      f.request('alice', 'PATCH', address(last), patch, headers);
    const note = 'Return to the second crossing.';
    const change = { destination: secondStop.destination };
    body(await edit({ note }));
    expect((await detail()).revision).toBe(saved.revision);
    body(await edit({ ...change, note: null }), 400);
    body(await edit({}), 400);
    body(await edit(change, discoveryKey()), 400);
    const replacement = match(saved.revision);
    const updated = await edit(change, replacement);
    const revision = saved.revision + 1;
    expect(updated.headers.get('Library-Collection-Revision')).toBe(String(revision));
    expect(body(await edit(change, replacement))).toEqual(body(updated));
    body(await edit({ destination: null }), 409);
    expect((await detail()).revision).toBe(revision);
    const kept = { id: last.id, note, ...change };
    expect(body(await f.request('alice', 'GET', ownerPath)).member).toMatchObject(kept);

    const moved = await f.request('alice', 'POST', address(last) + ':move', { after: reprise.id }, match(revision));
    body(moved);
    const afterMove = Number(moved.headers.get('Library-Collection-Revision'));
    expect((await members('alice', guide))[2]).toMatchObject(kept);
    const clearNote = match(afterMove);
    body(await edit({ note: null }, clearNote));
    body(await edit({ destination: null }, clearNote), 422);
    expect(body(await f.request('alice', 'GET', ownerPath)).member).toMatchObject({ ...kept, note: null });
    body(await edit({ destination: null }, match(afterMove)));
    expect((await members('alice', guide))[2]).not.toHaveProperty('destination');

    const published = body(
      await f.request(
        'alice',
        'PATCH',
        guide,
        {
          revision: afterMove + 1,
          visibility: 'public',
        },
        discoveryKey(),
      ),
    ).collection as CollectionView;
    expect(body(await f.request('anonymous', 'GET', guide)).collection).not.toHaveProperty('reading');
    expect(body(await f.request('anonymous', 'GET', address(start))).member).toMatchObject({
      id: start.id,
      destination: firstStop.destination,
    });
    expect(JSON.stringify(await members('anonymous', guide))).not.toContain('readingChoice');
    const selection = { sourceRevision: published.revision, memberIds: [reprise.id, start.id] };
    const checked = body(await f.request('bob', 'POST', guide + '/copy-preview', selection));
    expect(checked.members).toMatchObject([
      { id: start.id, destination: firstStop.destination },
      { id: reprise.id, destination: secondStop.destination },
    ]);
    const copy = body(
      await f.request(
        'bob',
        'POST',
        collections,
        {
          title: 'My re-read',
          visibility: 'private',
          copy: { ...selection, sourceCollectionId: saved.id, previewSha256: checked.previewSha256 },
        },
        discoveryKey(),
      ),
      201,
    ).collection as CollectionView;
    const personal = collections + '/' + copy.id;
    body(await f.request('alice', 'PATCH', address(start), change, match(published.revision)));
    const review = body(await f.request('bob', 'GET', personal + '?reviewCopy=true')).collection as CollectionView;
    expect(review.copiedFrom?.review?.readings).toMatchObject([
      { position: 1, noteChanged: false, destinationChanged: true },
      { position: 2, noteChanged: false, destinationChanged: false },
    ]);
    expect(await members('bob', personal)).toMatchObject([firstStop, secondStop]);

    // Losing a rationale and losing a chapter placement have different disclosure consequences.
    await f.adopt(episode, use('reference'), source.adoptionHead);
    await f.adopt(book, placement(secondSlot.id, '13'), second.adoptionHead);
    await f.catchUp([episode, book]);
    const changed = await members('bob', personal);
    expect(changed[0]?.destination).toMatchObject({
      state: 'available',
      statement: first.candidate,
      originUnavailable: true,
    });
    expect(changed[1]?.destination).toEqual({ state: 'unavailable' });
    expect(JSON.stringify(changed)).not.toContain(source.candidate);
    expect(body(await f.request('anonymous', 'GET', address(reprise))).member).toMatchObject({
      destination: { state: 'unavailable' },
    });
    body(await f.request('alice', 'POST', collections, draft, discoveryKey()), 404);
    expect((await save()).id).toBe(saved.id);
  } finally {
    await f.close();
  }
}, 180_000);
