import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { CommandUnavailableError } from '../../src/access/unavailable.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { checkHits } from '../../src/search/disclosure/check.ts';
import { activeRelease } from '../../src/semantic/definitions.ts';
import { subjectSource } from '../../src/semantic/search-source.ts';
import { readLabelChoices } from '../../src/semantic/subject.ts';
import { readSubjectSummaries } from '../../src/semantic/summaries.ts';
import { createNativeSemanticTitleProvenance } from '../../src/semantic/title-inputs-provenance.ts';
import { citedValue, createListPresentationFixture, listRouteKey } from './support/list-presentation-fixture.ts';

test('retracted Global imports stay out of positive and negative ranges, cards and titles after replay', async () => {
  const f = await createListPresentationFixture();
  try {
    const book = await f.create('schema:Book', {}, { en: 'Amber', fr: 'Zinc' });
    const peer = await f.create('schema:Book');
    const route = routeOf(book)!;
    const partition = partitionOf(route);
    const owner = [route, book];
    const origin = {
      source: 'native_list_fixture',
      external_id: randomUUID(),
      record_revision: '1',
      digest: 'a'.repeat(64),
      converter_revision: '1',
      field_group: 'facts' as const,
    };
    async function imported(property: string, content: unknown) {
      const statement = citedValue(property, content);
      const common = { subject: book, source: origin };
      const { candidate } = await f.batch({
        ...common,
        key: randomUUID(),
        op: 'propose',
        statement: { ...statement, references: statement.references! },
      });
      await f.adopt(book, property, [candidate]);
      return { ...common, key: randomUUID(), op: 'retract' as const, candidate, references: statement.references! };
    }
    const count = await imported('schema:wordCount', { amount: '+1200', unit: '1' });
    const date = await imported('schema:datePublished', {
      time: '+2000-00-00T00:00:00Z',
      precision: 9,
      calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
    });
    const language = await imported('schema:inLanguage', 'fr');
    const { admin } = f.db;
    const consent = await admin.query(
      'SELECT 1 FROM semantic.statement_disclosure WHERE route=$1 AND subject_id=$2 LIMIT 1',
      owner,
    );
    expect(consent.rows).toEqual([]);

    const source = subjectSource(f.pool, listRouteKey);
    const deadline = () => Date.now() + 30_000;
    const { digest, head } = (await activeRelease(f.pool))!;
    const opening = (await source.read(partition, [book])).subjects[0]!;
    const hits = [{ id: book, partition, securityRevision: opening.securityRevision, matched: [] }];
    const range = (gte: number) => ({ statement: { property: 'schema:wordCount', range: { gte, unit: '1' } } });
    async function expectCount(present: boolean) {
      // A missing count cannot satisfy even the negation of a range that excludes 1200.
      for (const filter of [range(1000), { not: range(2000) }]) {
        const result = await checkHits(source, hits, new Map(), { filter, includeOutcomes: true });
        expect(result.outcomes).toEqual([present]);
      }
      const packet = await source.readBookFilterCandidates!([book], deadline());
      const statements = packet!.get(partition)!.subjects[0]!.statements;
      expect(statements.some((row) => row.property === 'schema:wordCount')).toBe(present);
    }

    const titles = createNativeSemanticTitleProvenance(f.pool, listRouteKey);
    async function expectPresentation(year: string | undefined, original: string | null) {
      const properties = ['schema:author', 'schema:datePublished'];
      const cards = await source.readTitleCards!([book], { activation: { digest, head }, properties }, deadline());
      const holder = cards!.holders.snapshots.get(partition)!.subjects[0]!;
      const dates = holder.statements.filter((row) => row.property === 'schema:datePublished');
      expect(dates.map((row) => row.facet)).toEqual(year ? [{ kind: 'time', year: Number(year) }] : []);
      for (const languages of [[], ['de']]) {
        const summaries = await readSubjectSummaries(await f.deps(), [book], {
          languages,
          publicationDateFor: new Set([book]),
        });
        expect(summaries.get(book)?.date).toBe(year);
        expect(summaries.get(book)?.label?.language).toBe(original ?? 'en');
      }
      // Two keys exercise the split terms reader. Names and shelf provenance have separate SQL.
      const terms = await source.readCandidateTerms!([book, peer], deadline());
      const names = await source.readBookCandidateNames!([book]);
      for (const rows of [terms, names]) {
        const item = rows!.get(partition)!.subjects.find(({ id }) => id === book)!;
        expect(item.statements.map(({ value }) => value)).toEqual(original ? [original] : []);
      }
      expect((await readLabelChoices(f.pool, [book])).get(book)?.original).toBe(original);
      const shelf = await titles.observe({ subjects: [book], deadline: deadline() });
      if (shelf.status !== 'current') throw new Error('Missing shelf title observation');
      expect(shelf.entries[0]!.originalLanguage?.value ?? null).toBe(original);
    }

    await expectCount(true);
    await expectPresentation('2000', 'fr');
    const receipt = await f.batch(count);
    await expectCount(false);
    expect(await f.batch(count)).toEqual(receipt);
    await f.batch(date);
    await expectPresentation(undefined, 'fr');
    await f.batch(language);
    await expectPresentation(undefined, null);

    // Lose only derived state. The cold fold must replay all three retained adoptions.
    await admin.query(
      `UPDATE semantic.search_selection_state
       SET ready=false, phase=DEFAULT, after_slot=DEFAULT, after_seq=DEFAULT
       WHERE route=$1 AND subject_id=$2`,
      owner,
    );
    await admin.query('DELETE FROM semantic.search_selected WHERE route=$1 AND subject_id=$2', owner);
    await admin.query('DELETE FROM semantic.search_selection_slot WHERE route=$1 AND subject_id=$2', owner);
    await expect(source.read(partition, [book])).rejects.toBeInstanceOf(CommandUnavailableError);
    // One expansion and adoption per slot, plus the phase transition and completion.
    for (let step = 0; step < 3 * 2 + 2; step++) {
      const { rows } = await admin.query('SELECT semantic.search_rebuild_one($1,$2) AS ready', owner);
      if (rows[0]!.ready) break;
    }
    const replayed = await admin.query(
      'SELECT candidate_id FROM semantic.search_selected WHERE route=$1 AND subject_id=$2 AND active',
      owner,
    );
    expect(replayed.rows.map((row) => row.candidate_id).sort()).toEqual(
      [count.candidate, date.candidate, language.candidate].sort(),
    );
    await expectCount(false);
    expect((await source.read(partition, [book])).subjects[0]!.statements).toEqual([]);
    await expectPresentation(undefined, null);
  } finally {
    await f.close();
  }
}, 120_000);
