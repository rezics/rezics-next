import { expect, test } from 'bun:test';
import { bookPublicationStatements, type BookPublicationState } from '../../src/semantic/book-lifecycle.ts';
import { readBookLifecycle, readFirstBookListing } from '../../src/semantic/book-lifecycle-reader.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { subjectSource } from '../../src/semantic/search-source.ts';
import { updateSubjectIdentity } from '../../src/semantic/subject.ts';
import { subjectIdentityEditor } from './real-access.ts';
import { fixture, home, statement } from './support/public-filter-source.ts';

test('an editor replaces a cited completion without moving first listing, including after withdrawal and restoration', async () => {
  const f = await fixture({ isolated: true });
  try {
    const access = f.nativeAccess();
    const deps = () => ({ ...f.config, access, deadline: Date.now() + 30_000 });
    const scheme = await f.create('skos:ConceptScheme');
    const member = () => f.create('skos:Concept', { 'skos:inScheme': [statement('skos:inScheme', scheme)] });
    const bindings = {
      scheme,
      serialized: await member(),
      ongoing: await member(),
      paused: await member(),
      completed: await member(),
      cancelled: await member(),
      reopened: await member(),
    };
    const day = {
      time: '+2026-02-08T00:00:00Z',
      precision: 11 as const,
      calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
    };
    const source = 'https://example.test/book/end';
    const statements = bookPublicationStatements(bindings, { state: 'completed', source, effectiveDate: day });
    const work = await f.create('schema:Book', statements);
    const listing = await readFirstBookListing(deps(), work);
    expect(listing).toMatchObject({
      work,
      original: work,
      transactionId: expect.any(String),
      listedAt: expect.any(String),
    });
    const links = linkProjection(f.db.pool);
    const drain = async (id: string) => {
      for (let attempt = 0; attempt < 30; attempt++) {
        const result = await links.run(home(id));
        if (result.status !== 'read' || result.envelopes === 0) return;
      }
      throw new Error('Book link publication did not settle');
    };
    for (const id of Object.values(bindings)) await drain(id);
    const read = async () => {
      await drain(work);
      return readBookLifecycle(deps(), work, bindings);
    };
    expect(await read()).toMatchObject({
      serialized: true,
      status: 'completed',
      completionDay: { year: 2026, month: 2, day: 8 },
    });
    const property = 'schema:creativeWorkStatus';
    let head = 1;
    const replace = async (state: BookPublicationState) => {
      const { candidate } = await f.post(`/v1/subjects/${work}/candidates`, {
        statement: bookPublicationStatements(bindings, { state, source: source + '/' + state })[property][0],
      });
      await f.post(`/v1/subjects/${work}/candidates/${candidate}:accept`, {
        context: GLOBAL_CONTEXT,
        expected_head: null,
      });
      await f.post(`/v1/subjects/${work}:adopt`, {
        context: GLOBAL_CONTEXT,
        property,
        mode: 'replace',
        selection: [{ candidate, rank: 'preferred' }],
        expected_head: head++,
      });
      return candidate;
    };
    const reopened = await replace('reopened');
    expect(await read()).toMatchObject({
      status: 'ongoing',
      reopened: true,
      statusStatement: { id: reopened },
      completionDay: null,
    });
    await replace('paused');
    expect((await read())?.status).toBe('paused');
    await replace('ongoing');
    expect(await read()).toMatchObject({ status: 'ongoing', reopened: false });
    await replace('completed');
    expect(await read()).toMatchObject({ status: 'completed', effectiveDate: null, completionDay: null });

    // A fresh index-source reader sees the edited work without making a new admission.
    const snapshot = await subjectSource(f.db.pool, f.config.routeKey).read(home(work), [work]);
    expect(snapshot.subjects.map((row) => row.id)).toEqual([work]);
    expect(await readFirstBookListing(deps(), work)).toEqual(listing);

    await f.post(`/v1/subjects/${bindings.completed}:hide`, { reason: 'Withhold the status evidence' });
    expect((await read())?.status).toBeNull();
    await f.post(`/v1/subjects/${work}:hide`, { reason: 'Withhold the Work' });
    expect(await readFirstBookListing(deps(), work)).toBeNull();
    await f.post(`/v1/subjects/${work}:restore`, { reason: 'Restore the original listing' });
    expect(await readFirstBookListing(deps(), work)).toEqual(listing);

    // The previously catalogued Edition only enters the Book population at the editor's type correction.
    const correction = await f.create('bf:Instance');
    expect(await readFirstBookListing(deps(), correction)).toBeNull();
    for (const type of ['schema:Book', 'bf:Instance', 'schema:Book']) {
      await updateSubjectIdentity(f.db.pool, {
        subject: correction,
        type,
        release: f.meaning,
        ...(await subjectIdentityEditor(f.db.pool, f.real, 'editor')),
      });
      if (type === 'bf:Instance') expect(await readFirstBookListing(deps(), correction)).toBeNull();
    }
    const admitted = await readFirstBookListing(deps(), correction);
    const firstCorrection = await f.db.admin.query(
      "SELECT recorded_transaction_id FROM semantic.revision WHERE subject_id=$1 AND revision=2 AND kind='identity'",
      [correction],
    );
    expect(admitted?.transactionId).toBe(firstCorrection.rows[0].recorded_transaction_id);
    expect(admitted!.listedAt > listing!.listedAt).toBe(true);
  } finally {
    await f.close();
  }
}, 120_000);
