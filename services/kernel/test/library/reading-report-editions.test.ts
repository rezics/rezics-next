import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { ReadingObservation, ReadingReportPage } from '@rezics/operations/reading-report';
import { createProfileEntryFixture, type NativeProfileFixture } from './support/profile-entry-fixture.ts';

const statement = (id: string, content: unknown) => [{ property: { id }, value: { type: 'value', content } }];

async function subject(
  native: NativeProfileFixture,
  label: string,
  edition?: { work: string; language: string; year: number },
  country?: string,
) {
  const response = await native.send(
    'owner',
    'POST',
    '/v1/subjects',
    {
      type: edition ? 'bf:Instance' : 'schema:Book',
      labels: { en: label },
      ...(country && {
        statements: {
          'schema:countryOfOrigin': statement('schema:countryOfOrigin', country),
          'rezics:characterCount': statement('rezics:characterCount', { amount: '+90000', unit: '1' }),
          'schema:wordCount': statement('schema:wordCount', { amount: '+15000', unit: '1' }),
        },
      }),
      ...(edition && {
        statements: {
          'schema:exampleOfWork': statement('schema:exampleOfWork', edition.work),
          'schema:inLanguage': statement('schema:inLanguage', edition.language),
          ...(edition.language === 'en'
            ? { 'rezics:characterCount': statement('rezics:characterCount', { amount: '+100000', unit: '1' }) }
            : { 'schema:wordCount': statement('schema:wordCount', { amount: '+22000', unit: '1' }) }),
          'schema:datePublished': statement('schema:datePublished', {
            time: `+${edition.year}-00-00T00:00:00Z`,
            precision: 9,
            calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
          }),
        },
      }),
    },
    native.homeKey(native.owner.actor.accountId),
  );
  expect(response.status).toBe(201);
  const id: string = (await response.json()).subject.id;
  await native.awaitCurrentIdentity(id);
  return { id, label };
}

async function finish(native: NativeProfileFixture, day: number, subjectId: string, versionSubjectId?: string) {
  const session = await native.send('other', 'POST', '/v1/progressSessions', {
    subjectId,
    versionSubjectId,
    mode: 'scalar_amount',
    unit: 'page',
  });
  expect(session.status).toBe(201);
  const path = '/v1/progressSessions/' + (await session.json()).progressSession.id;
  expect((await native.send('other', 'POST', path + ':complete', { revision: 1 })).status).toBe(200);
  const journal = await native.send('other', 'PATCH', path + '/journal', {
    revision: 0,
    finishDate: { year: 2024, month: 4, day },
  });
  expect(journal.status).toBe(200);
}

test('direct editions share their verified Work while a mismatched version cannot borrow the edition', async () => {
  const native = await createProfileEntryFixture({ ownerScopes: ['statement:propose'], projectLinks: true });
  try {
    await native.activate(await native.publish(bundledRelease));
    expect((await native.send('steward', 'POST', '/v1/platform/exposure/reading_progress:open')).status).toBe(200);
    const result = await native.send(
      'owner',
      'POST',
      '/v1/subjects',
      { type: 'schema:Country', labels: { en: 'Canada' } },
      native.homeKey(native.owner.actor.accountId),
    );
    expect(result.status).toBe(201);
    const country = { id: (await result.json()).subject.id as string, label: 'Canada' };
    await native.awaitCurrentIdentity(country.id);
    const work = await subject(native, 'The harbour', undefined, country.id);
    const first = await subject(native, 'The harbour in print', { work: work.id, language: 'en', year: 2012 });
    const second = await subject(native, 'Le port', { work: work.id, language: 'fr', year: 2018 });
    const unrelated = await subject(native, 'A separate work');
    await finish(native, 1, first.id);
    await finish(native, 2, second.id);
    await finish(native, 3, work.id, first.id);
    // A readable version is legal on a session even when it belongs to another Work.
    await finish(native, 4, unrelated.id, first.id);

    const base = '/v1/libraryReadingReport?year=2024&cohort=read&detail=catalogue&titles=show';
    const rows: ReadingObservation[] = [];
    let cursor: string | null = null;
    let examined = 0;
    do {
      const response = await native.send(
        'other',
        'GET',
        cursor ? base + '&cursor=' + encodeURIComponent(cursor) : base,
      );
      expect(response.status).toBe(200);
      const page: ReadingReportPage = await response.json();
      expect(page.examined).toBeGreaterThan(0);
      examined += page.examined;
      expect(examined).toBeLessThanOrEqual(4);
      rows.push(...page.rows);
      cursor = page.next;
    } while (cursor);

    rows.sort((a, b) => a.day! - b.day!);
    expect(rows.map((row) => row.day)).toEqual([1, 2, 3, 4]);
    for (const [index, edition, language, publishedYear] of [
      [0, first, 'en', 2012],
      [1, second, 'fr', 2018],
      [2, first, 'en', 2012],
    ] as const) {
      expect(rows[index]).toMatchObject({
        title: edition.label,
        dimensions: {
          book: work,
          country: [country],
          edition,
          language: [language],
          characters: language === 'en' ? '100000' : null,
          words: language === 'fr' ? '22000' : null,
          editionYear: publishedYear,
          publishedYear: null,
        },
        editionCaption: { edition, language: [language], publishedYear },
      });
    }
    expect(rows[0]!.key).not.toBe(rows[1]!.key);
    expect(rows[2]!.key).toBe(rows[0]!.key);
    expect(rows[3]!.key).not.toBe(rows[0]!.key);
    expect(rows[3]).toMatchObject({
      title: null,
      editionCaption: null,
      dimensions: { book: unrelated, country: [], edition: null, language: [], editionYear: null },
    });
  } finally {
    await native.close();
  }
}, 120_000);
