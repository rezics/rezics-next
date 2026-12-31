import { expect, test } from 'bun:test';
import { bundledDigest } from '@rezics/definitions/bundled';
import { activeRelease, createActiveRelationReleaseObserver } from '../../src/semantic/definition-release-read.ts';
import {
  openingBookTermMembership,
  openingBookTermObservation,
  readBookFilterTermsOnIdentitySnapshot,
} from '../../src/semantic/search-candidate-page.ts';
import permissionTime from '../../src/access/permission-time.sql';
import { subjectDetailEligibilityClockSql } from '../../src/semantic/eligibility.ts';
import anonymousPermission from '../../src/access/permission-check-anonymous.sql';
import { ACCESS_EVIDENCE_TTL_MS } from '../../src/access/evidence-deadline.ts';
import { SESSION_HEADER } from '../../src/http/request.ts';
import { Admission } from '../../src/http/admission.ts';
import { runCommand } from '../../src/command/command.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { LINK_KEYS_CHANGED } from '../../src/semantic/events.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createSemanticCopyWorkEvidencePort } from '../../src/search/composition.ts';
import { beginSemanticErasure, stepSemanticErasure } from '../../src/semantic/account-erasure.ts';
import {
  openPublishedBookCards,
  prepareBookCardMembership,
  prepareBookCardPublication,
} from '../../src/semantic/book-card-publication.ts';
import { readListPresentationFacts } from '../../src/semantic/copy-work-application.ts';
import { readSubjectSummaries } from '../../src/semantic/summaries.ts';
import { publicBookHolders, publicGlobalRelationPreviewSql } from '../../src/semantic/current-relations.ts';
import {
  createBookCardPublicationEffect,
  warmBookCardPublicationPage,
} from '../../src/semantic/book-card-publication-store.ts';
import { readPublishedBookCards } from '../../src/semantic/book-summary-publication-inputs.ts';
import { withBoundedReadOnlyTransaction, withQueryAccounting } from '../../src/database/pool.ts';
import { citedValue, createListPresentationFixture, listRouteKey } from './support/list-presentation-fixture.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import fullSummaries from '../../src/semantic/summaries-read.sql';
import listSecurityFloors from '../../src/semantic/public-filter-identity-floors.sql';
import requestedLanguageSummaries from '../../src/semantic/summaries-requested-language.sql';
import relationPreviews from '../../src/semantic/subject-global-link-previews.sql';
import relationLocators from '../../src/semantic/current-relations-live-candidate.sql';
import relationCompactFacts from '../../src/semantic/current-relations-compact.sql';
import relationProvenance from '../../src/semantic/scope-leaf-selection-provenance.sql';
import slotDisclosure from '../../src/semantic/slots-read-hidden.sql';

test('native Book card delivery warms locale changes and statement visibility before erasure', async () => {
  const fixture = await createListPresentationFixture({ poolMax: 1 });
  try {
    const author = await fixture.create('schema:Person', {}, { en: 'Native author', 'zh-Hant': '繁體作者' });
    const book = await fixture.create(
      'schema:Book',
      { 'schema:author': author, 'schema:inLanguage': 'ja' },
      { en: 'Initial native Book', ja: '日本語の書名' },
    );
    const edition = await fixture.create('bf:Instance');
    const retained = await fixture.create(
      'schema:Book',
      { 'schema:author': author },
      { en: 'Retained native Book', 'zh-Hans': '简体书名', 'zh-Hant': '繁體書名' },
      {},
      { en: 'A mapmaker discovers a forgotten street.', 'zh-Hant': '地圖師發現了一條被遺忘的街道。' },
    );
    const historical = [retained];
    for (let index = 0; index < 4; index++) {
      const statements = { 'schema:author': author, ...(index === 3 && { 'rezics:representativeEdition': edition }) };
      historical.push(await fixture.create('schema:Book', statements, { en: `Historical Book ${index}` }));
    }
    const evidence = createSemanticCopyWorkEvidencePort();
    const deps = { ...(await fixture.deps()), coLocatedHomes: true as const };
    const effect = createBookCardPublicationEffect(deps, evidence);
    const warm = () => warmBookCardPublicationPage(deps, evidence);
    const languages = ['en'];
    const read = (ids: string[]) => readPublishedBookCards(fixture.pool, ids, languages);
    const event = async (subject: string, type: string) => {
      const {
        rows: [native],
      } = await fixture.db.admin.query<CloudEvent>(
        `SELECT '1.0' AS specversion,id::text,
                'urn:rezics:log:'||partition_no||'.'||epoch AS source,type,subject,
                to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time,
                'application/json' AS datacontenttype,position::text AS sequence,data
         FROM core.outbox WHERE subject=$1 AND type=$2
         ORDER BY position DESC,event_seq DESC LIMIT 1`,
        [subject, type],
      );
      expect(native).toBeDefined();
      return native!;
    };
    const created = 'com.rezics.subject.created.v1';
    const original = await event(book, created);
    const coordinates = { source: original.source, sequence: original.sequence, type: original.type };
    await effect.coordinateInput.run(coordinates);
    await expect(effect.coordinateInput.run({ ...coordinates, type: 'com.rezics.subject.visibility_changed.v1' }))
      .rejects.toThrow('Missing Semantic delivery workflow');
    const bilingual = ['zh-Hant', 'en'];
    const detail = async (id = book, languages = bilingual, stockRelations = false) => {
      const trace = observeSql(fixture.pool);
      try {
        const read = () =>
          fixture.call('GET', `/v1/subjects/${id}`, undefined, 'anonymous', {
            'accept-language': languages.join(','),
          });
        const response = stockRelations
          ? await withQueryAccounting(
              {
                connection: (dispatch) => dispatch(),
                query(sql, operands, dispatch) {
                  if (sql === publicGlobalRelationPreviewSql()) {
                    const index = relationPreviews.params.indexOf('prove_native');
                    expect(index).toBeGreaterThanOrEqual(0);
                    // Send the stock native input on this fixture call alone.
                    (operands as unknown[])[index] = false;
                  }
                  return dispatch();
                },
              },
              read,
            )
          : await read();
        const records = trace.records;
        const reads = (query: { sql: string; '~standard': { query: { text: string } } }) =>
          records.filter(({ statement }) => statement === query.sql || statement === query['~standard'].query.text)
            .length;
        const nativeBookRead = records.filter(
          ({ statement, parameters }) =>
            [fullSummaries, requestedLanguageSummaries].some(
              (query) => query.sql === statement || query['~standard'].query.text === statement,
            ) && parameters.some((value) => typeof value === 'string' && value.includes(id)),
        );
        const accessInputs = records.flatMap((record, offset) => {
          if (!record.statement.includes('AS "accessObservation"')) return [];
          const before = records
            .slice(0, offset)
            .findLast(
              (row) => row.connectionId === record.connectionId && /^(BEGIN|COMMIT|ROLLBACK)/.test(row.statement),
            );
          const explicit = before?.statement.startsWith('BEGIN') === true;
          const after = records.slice(offset + 1).filter((next) => next.connectionId === record.connectionId);
          const end = explicit
            ? after.findIndex(({ statement }) => /^COMMIT/.test(statement))
            : after.findIndex(({ statement }) => /^(BEGIN|WITH )/.test(statement));
          if (explicit) expect(end).toBeGreaterThanOrEqual(0);
          const formulas = after
            .slice(0, end === -1 ? after.length : end)
            .filter(({ statement }) => statement === anonymousPermission['~standard'].query.text);
          return [{ packet: record.statement.includes(" - 'result' AS variant"), explicit, formulas: formulas.length }];
        });
        return {
          response,
          statements: records.length,
          singleHolders: records.filter(({ statement }) => statement === publicBookHolders.singleSql).length,
          transactions: records.filter(({ statement }) => /^BEGIN\b/i.test(statement)).length,
          reconstructed: nativeBookRead.length,
          currentLabels: records.filter(({ statement }) => statement.includes('FROM selected WHERE labels IS NOT NULL'))
            .length,
          published: records.filter(({ statement }) => statement.includes(" - 'result' AS variant")).length,
          closingInputs: records.filter(({ statement }) => statement.includes(' AS lookahead_ready')).length,
          relationPreviews:
            reads(relationPreviews) +
            records.filter(({ statement }) => statement === publicGlobalRelationPreviewSql()).length,
          relationLocators: reads(relationLocators),
          relationCompacts: reads(relationCompactFacts),
          relationSources: reads(relationProvenance),
          disclosureOperands: records
            .filter(
              ({ statement }) =>
                statement === slotDisclosure.sql || statement === slotDisclosure['~standard'].query.text,
            )
            .flatMap(({ parameters }) => parameters.filter((value) => typeof value === 'string').map(String)),
          accessInputs,
          standaloneAccessTimes: reads(permissionTime),
          eligibilityTimes: records.filter(({ statement }) => statement === subjectDetailEligibilityClockSql()).length,
        };
      } finally {
        await trace.close();
      }
    };
    const stockDetail = await detail();
    expect(stockDetail.response.status).toBe(200);
    expect(stockDetail.response.body.summary.label).toEqual({ value: 'Initial native Book', language: 'en' });
    const originalLanguage = await detail(book, ['zh-Hant']);
    expect(originalLanguage.response.body.summary.label).toEqual({ value: '日本語の書名', language: 'ja' });
    expect(originalLanguage.reconstructed).toBeGreaterThan(0);
    expect(stockDetail.currentLabels).toBe(1);
    expect(stockDetail.reconstructed).toBe(0);
    expect(stockDetail.published).toBe(0);
    expect((await read([book, retained])).size).toBe(0);
    await effect.run(original);
    const publishedDetail = await detail();
    expect(publishedDetail.response).toEqual(stockDetail.response);
    expect(publishedDetail.published).toBe(1);
    expect(publishedDetail.closingInputs).toBe(1);
    expect(publishedDetail.reconstructed).toBe(0);
    expect(publishedDetail.eligibilityTimes).toBe(1);
    expect(publishedDetail.standaloneAccessTimes).toBe(0);
    expect(publishedDetail.accessInputs.toSorted((a, b) => Number(a.packet) - Number(b.packet))).toEqual([
      { packet: false, explicit: false, formulas: 0 },
      { packet: true, explicit: false, formulas: 0 },
    ]);
    let expiredDatabaseClock = false;
    const expired = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, operands, dispatch) {
          if (sql.includes(" - 'result' AS variant") && sql.includes('AS "accessObservation"')) {
            (operands as unknown[])[3] = '2000-01-01T00:00:00Z';
            expiredDatabaseClock = true;
          }
          return dispatch();
        },
      },
      () =>
        fixture.call('GET', `/v1/subjects/${book}`, undefined, 'anonymous', { 'accept-language': bilingual.join(',') }),
    );
    expect(expiredDatabaseClock).toBe(true);
    expect(expired.status).toBe(503);
    const previousRelations = await detail(book, bilingual, true);
    expect(publishedDetail.response).toEqual(previousRelations.response);
    expect(publishedDetail.response.body.subject.statements['schema:author'][0].value.content).toBe(author);
    expect(publishedDetail.response.body.subject.statements['schema:inLanguage'][0].value.content).toBe('ja');
    expect(publishedDetail.singleHolders).toBe(1);
    expect(publishedDetail.relationPreviews).toBe(0);
    expect(previousRelations.relationPreviews).toBe(1);
    expect(publishedDetail.relationLocators).toBe(0);
    expect(publishedDetail.relationCompacts).toBe(0);
    expect(publishedDetail.relationSources).toBe(0);
    const authorStatement = publishedDetail.response.body.subject.statements['schema:author'][0].id;
    expect(publishedDetail.disclosureOperands.some((value) => value.includes(authorStatement))).toBe(false);
    expect(previousRelations.disclosureOperands.some((value) => value.includes(authorStatement))).toBe(true);
    expect(previousRelations.relationLocators).toBe(1);
    expect(previousRelations.relationCompacts).toBe(1);
    expect(previousRelations.relationSources).toBe(1);
    console.info(
      'Ordinary Book Detail shared summary',
      JSON.stringify({
        stockStatements: stockDetail.statements,
        publishedStatements: publishedDetail.statements,
        stockReconstructed: stockDetail.reconstructed,
        publishedReconstructed: publishedDetail.reconstructed,
        stockRelationStatements: previousRelations.statements,
        stockRelationReads:
          previousRelations.relationLocators + previousRelations.relationCompacts + previousRelations.relationSources,
        nativeRelationReads:
          publishedDetail.relationLocators + publishedDetail.relationCompacts + publishedDetail.relationSources,
      }),
    );
    expect((await read(historical)).size).toBe(0);
    await warm();
    expect((await read(historical)).size).toBe(4);
    await warm();
    expect((await read(historical)).size).toBe(5);
    const editionBook = historical.at(-1)!;
    const withEdition = await detail(editionBook);
    expect(withEdition.response.status).toBe(200);
    expect(withEdition.published).toBe(1);
    expect(withEdition.closingInputs).toBe(1);
    expect(withEdition.reconstructed).toBe(0);
    expect(withEdition.accessInputs.find(({ packet }) => packet)).toEqual({
      packet: true,
      explicit: false,
      formulas: 0,
    });
    expect((await read([editionBook])).get(editionBook)?.summaryInputs.edition).toBe(edition);
    const loaded = await read([retained, book]);
    expect(loaded.get(book)?.summary.label?.value).toBe('Initial native Book');
    expect(loaded.get(retained)?.summary.label?.value).toBe('Retained native Book');
    const ordered = openPublishedBookCards(deps, [retained, book], { languages, workContext: true }, evidence, loaded);
    expect(ordered).toBeDefined();
    expect([...ordered!.facts.keys()]).toEqual([retained, book]);
    const originals = [retained, book, editionBook];
    const membership = (await prepareBookCardMembership(deps, originals))!;
    const foreign = (await prepareBookCardMembership(deps, [retained, book, edition]))!;
    const lookahead = {
      id: editionBook,
      changed(): never {
        throw new Error('Lookahead scope changed');
      },
    };
    const formulas = (records: ReturnType<typeof observeSql>['records']) =>
      records.filter(({ statement }) => statement === anonymousPermission['~standard'].query.text).length;
    const closingTrace = observeSql(fixture.pool);
    let closingFormulas: number;
    try {
      const current = await ordered!.prepare(lookahead);
      expect(
        closingTrace.records.filter(({ statement }) => statement === permissionTime['~standard'].query.text),
      ).toHaveLength(1);
      expect(
        closingTrace.records.filter(({ statement }) => statement === listSecurityFloors['~standard'].query.text),
      ).toHaveLength(0);
      expect(await withBoundedReadOnlyTransaction(fixture.pool, deps.deadline, current)).toBe(true);
      const snapshots = closingTrace.records.filter(
        ({ statement }) => statement.includes(' AS lookahead_ready') && statement.includes('AS "accessObservation"'),
      );
      expect(snapshots).toHaveLength(1);
      expect(snapshots[0]?.parameters[2]).toEqual(originals);
      expect(snapshots[0]?.parameters[3]).toBe(editionBook);
      expect(
        closingTrace.records.filter(({ statement }) => statement.includes('AS observation FROM input')),
      ).toHaveLength(1);
      closingFormulas = formulas(closingTrace.records);
    } finally {
      await closingTrace.close();
    }
    // The same ReadDecisions still authorizes the same inputs through the
    // ordinary formula when its native observation is unavailable.
    const stockAccess = {
      ...deps.access,
      async prepareReadDecisions(input: Parameters<NonNullable<typeof deps.access.prepareReadDecisions>>[0]) {
        return { ...(await deps.access.prepareReadDecisions!(input)) };
      },
    };
    const stock = openPublishedBookCards(
      { ...deps, access: stockAccess },
      [retained, book],
      { languages, workContext: true },
      evidence,
      loaded,
    );
    const stockTrace = observeSql(fixture.pool);
    try {
      const current = await stock!.prepare(lookahead);
      expect(await withBoundedReadOnlyTransaction(fixture.pool, deps.deadline, current)).toBe(true);
      expect(formulas(stockTrace.records)).toBe(closingFormulas + 2);
    } finally {
      await stockTrace.close();
    }
    const closeChangedList = await ordered!.prepare(lookahead);
    let changedListRevision = false;
    const listMatches = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _operands, dispatch) {
          if (!sql.includes('AS observation FROM input')) return dispatch();
          return dispatch().then((result) => {
            const { rows } = result as { rows: { headers: { id: string; security: string }[] }[] };
            const header = rows[0]?.headers.find(({ id }) => id === retained);
            if (!header) throw new Error('Missing original in the closed List packet');
            header.security = (BigInt(header.security) + 1n).toString();
            changedListRevision = true;
            return result;
          });
        },
      },
      () => withBoundedReadOnlyTransaction(fixture.pool, deps.deadline, closeChangedList),
    );
    expect(changedListRevision).toBe(true);
    expect(listMatches).toBe(false);
    const membershipTrace = observeSql(fixture.pool);
    try {
      expect(await withBoundedReadOnlyTransaction(fixture.pool, deps.deadline, membership)).toBe(true);
      expect(await withBoundedReadOnlyTransaction(fixture.pool, deps.deadline, foreign)).toBe(false);
      expect(
        membershipTrace.records
          .filter(({ statement }) => statement.includes('WITH membership AS MATERIALIZED'))
          .map(({ parameters }) => parameters[1]),
      ).toEqual([originals, [retained, book, edition]]);
      expect(formulas(membershipTrace.records)).toBe(0);
    } finally {
      await membershipTrace.close();
    }
    const invalidLookahead = await ordered!.prepare({ ...lookahead, id: edition });
    await expect(withBoundedReadOnlyTransaction(fixture.pool, deps.deadline, invalidLookahead)).rejects.toThrow(
      'Lookahead scope changed',
    );
    expect((await readPublishedBookCards(fixture.pool, [book], ['fr'])).size).toBe(0);
    const localizedOriginals = [retained, book];
    const simplified = ['zh-Hans', 'zh', 'zh-Hant'];
    for (const languages of [['zh-Hant'], ['zh-Hant', 'zh', 'zh-Hans'], simplified, bilingual]) {
      const options = { languages, workContext: true };
      const packets = await readPublishedBookCards(fixture.pool, localizedOriginals, languages);
      expect(packets.size).toBe(2);
      const expectedTitle = languages[0] === 'zh-Hans' ? '简体书名' : '繁體書名';
      expect(packets.get(retained)?.summary.label?.value).toBe(expectedTitle);
      expect(packets.get(retained)?.summary.description).toEqual({
        language: 'zh-Hant',
        value: '地圖師發現了一條被遺忘的街道。',
      });
      const localized = openPublishedBookCards(deps, localizedOriginals, options, evidence, packets);
      expect(await readSubjectSummaries(deps, localizedOriginals, options)).toEqual(localized!.summaries);
      expect(localized?.facts).toEqual(await readListPresentationFacts(deps, localizedOriginals, options));
      const close = await localized!.prepare();
      expect(await withBoundedReadOnlyTransaction(fixture.pool, deps.deadline, close)).toBe(true);
    }

    const publicationVersion = async (id: string) =>
      (
        await fixture.db.admin.query<{ position: string; incarnation: string }>(
          `SELECT source_position::text AS position,incarnation::text
           FROM semantic.book_card_publication WHERE (route,subject_id)=($1,$2)`,
          [routeOf(id), id],
        )
      ).rows[0];
    // Old profiles predate localized summaries. Every language takes the native
    // path until a sweep replaces the packet, even at the same high-water.
    expect(
      (
        await fixture.db.admin.query(
          `UPDATE semantic.book_card_publication c
         SET published=jsonb_set(published,'{profileRevision}','"1"') #- ARRAY['variants',$3],
             source_position=p.position
         FROM core.partition p
         WHERE (c.route,c.subject_id)=($1,$2) AND p.partition_no=c.route/16`,
          [routeOf(retained), retained, bilingual.join(',')],
        )
      ).rowCount,
    ).toBe(1);
    const legacy = await publicationVersion(retained);
    expect((await readPublishedBookCards(fixture.pool, [retained], bilingual)).size).toBe(0);
    expect((await readPublishedBookCards(fixture.pool, [retained], simplified)).size).toBe(0);
    expect((await read([retained])).size).toBe(0);
    const legacyDetail = await detail(retained);
    expect(legacyDetail.response.status).toBe(200);
    expect(legacyDetail.reconstructed).toBeGreaterThan(0);
    await warm();
    await warm();
    const refreshed = await publicationVersion(retained);
    expect(refreshed?.position).toBe(legacy?.position);
    expect(refreshed?.incarnation).not.toBe(legacy?.incarnation);
    expect(
      (await readPublishedBookCards(fixture.pool, [retained], bilingual)).get(retained)?.summary.label?.value,
    ).toBe('繁體書名');
    const refreshedDetail = await detail(retained);
    expect(refreshedDetail.response).toEqual(legacyDetail.response);
    expect(refreshedDetail.published).toBe(1);
    expect(refreshedDetail.closingInputs).toBe(1);
    expect(refreshedDetail.reconstructed).toBe(0);
    await warm();
    await warm();
    expect(await publicationVersion(retained)).toEqual(refreshed);

    const first = await publicationVersion(retained);
    const old = new Map([[retained, (await read([retained])).get(retained)!]]);
    await readPublishedBookCards.discard(fixture.pool, old);
    await effect.run(await event(retained, created));
    expect((await read([retained])).size).toBe(0);
    await warm(); // Reach the end of the native key range.
    await warm(); // Revisit the evicted Book at the same source position.
    const rebuilt = await publicationVersion(retained);
    expect(rebuilt?.position).toBe(first?.position);
    expect(rebuilt?.incarnation).not.toBe(first?.incarnation);
    await readPublishedBookCards.discard(fixture.pool, old);
    expect((await read([retained])).get(retained)?.summary.label?.value).toBe('Retained native Book');

    // An unrelated term changes the home revision without selecting a new Book value.
    await fixture.db.admin.query('SELECT semantic.bump_title_input_home_revision($1)', [partitionOf(routeOf(book)!)]);
    const advanced = await detail();
    expect(advanced.response).toEqual(publishedDetail.response);
    expect(advanced.published).toBe(1);
    expect(advanced.closingInputs).toBe(1);
    expect(advanced.reconstructed).toBe(0);
    expect(advanced.transactions).toBe(publishedDetail.transactions);
    // Edition changes need additional evidence. Discard the implicit read and
    // reopen the complete packet on the reconstruction's RR snapshot.
    await fixture.db.admin.query('SELECT semantic.bump_title_input_home_revision($1)', [
      partitionOf(routeOf(editionBook)!),
    ]);
    const editionAdvanced = await detail(editionBook);
    expect(editionAdvanced.response).toEqual(withEdition.response);
    expect(editionAdvanced.published).toBe(2);
    expect(editionAdvanced.closingInputs).toBe(2);
    expect(editionAdvanced.accessInputs.filter(({ packet }) => packet).map(({ explicit }) => explicit)).toEqual([
      false,
      true,
    ]);
    expect(editionAdvanced.reconstructed).toBe(1);
    expect(editionAdvanced.transactions).toBe(withEdition.transactions + 1);

    const edited = await fixture.call(
      'PATCH',
      `/v1/subjects/${book}/terms`,
      {
        labels: { en: 'Revised native Book' },
        descriptions: { en: 'A sailor returns to the harbour after forty years.' },
      },
      'editor',
      { 'if-match': '"1"' },
    );
    expect(edited.status).toBe(200);
    // The English label edit emits both Link key walks. Require the
    // source checkpoint to cover them before returning the author edge.
    const revision = await event(book, 'com.rezics.subject.revised.v1');
    expect((await event(book, LINK_KEYS_CHANGED)).sequence).toBe(revision.sequence);
    const pendingDetail = await detail();
    expect(pendingDetail.response).toMatchObject({
      status: 503,
      body: { code: 'semantic_not_ready', retryable: true },
    });
    expect(pendingDetail.response.body).not.toHaveProperty('subject');
    const projected = await linkProjection(fixture.pool).run(partitionOf(routeOf(book)!));
    expect(projected).toMatchObject({ status: 'read', position: BigInt(revision.sequence) });
    const changedDetail = await detail();
    expect(changedDetail.response.status).toBe(200);
    expect(changedDetail.response.body.summary.label.value).toBe('Revised native Book');
    expect(changedDetail.reconstructed).toBeGreaterThan(0);
    await effect.run(revision);
    await effect.run(original);
    await readPublishedBookCards.discard(fixture.pool, new Map([[book, loaded.get(book)!]]));
    const revised = await read([book]);
    expect(revised.get(book)?.summary.label?.value).toBe('Revised native Book');
    expect(revised.get(book)?.summary.description).toEqual({
      language: 'en',
      value: 'A sailor returns to the harbour after forty years.',
    });
    const checkDescription = await openPublishedBookCards(
      deps,
      [book],
      { languages, workContext: true },
      evidence,
      revised,
    )!.prepare();
    const removal = await fixture.call(
      'PATCH',
      `/v1/subjects/${book}/terms`,
      { descriptions: { en: null } },
      'editor',
      { 'if-match': '"2"' },
    );
    expect(removal.status).toBe(200);
    await fixture.drain();
    expect(await withBoundedReadOnlyTransaction(fixture.pool, deps.deadline, checkDescription)).toBe(false);
    const afterRemoval = await detail();
    expect(afterRemoval.response.status).toBe(200);
    expect(afterRemoval.response.body.summary).not.toHaveProperty('description');
    await readPublishedBookCards.discard(fixture.pool, revised);
    await effect.run(revision);
    expect((await read([book])).size).toBe(0);

    await fixture.hide(book);
    expect((await detail()).response.status).toBe(404);
    await effect.run(await event(book, 'com.rezics.subject.visibility_changed.v1'));
    await effect.run(original);
    await warm();
    await warm();
    const stored = (
      await fixture.db.admin.query(
        'SELECT published FROM semantic.book_card_publication WHERE (route,subject_id)=($1,$2)',
        [routeOf(book), book],
      )
    ).rows[0];
    expect(stored?.published).toBeNull();
    expect((await read([book])).size).toBe(0);

    const statement = await fixture.propose(retained, 'schema:author', author);
    await fixture.adopt(retained, 'schema:author', [statement]);
    const adoptedDetail = await detail(retained);
    expect(adoptedDetail.response.body.subject.statements['schema:author'][0].id).toBe(statement);
    expect(adoptedDetail.relationLocators).toBeGreaterThan(0);
    await effect.run(await event(retained, 'com.rezics.subject.revised.v1'));
    const moderation = 'com.rezics.subject.statement_visibility_changed.v1';
    expect(effect.types).toContain(moderation);
    const beforeHidden = await read([retained]);
    const beforeClose = await openPublishedBookCards(
      deps,
      [retained],
      { languages, workContext: true },
      evidence,
      beforeHidden,
    )!.prepare();
    const readFacts = async () =>
      openPublishedBookCards(
        deps,
        [retained],
        { languages, workContext: true },
        evidence,
        await read([retained]),
      )!.facts.get(retained)?.facts;
    expect((await readFacts())?.['schema:author']?.length).toBeGreaterThan(0);
    await fixture.checked('POST', `/v1/subjects/${retained}/candidates/${statement}:hide`, {
      reason: 'Card moderation test',
    });
    await fixture.drain();
    expect(await withBoundedReadOnlyTransaction(fixture.pool, deps.deadline, beforeClose)).toBe(false);
    const hidden = await event(retained, moderation);
    await effect.run(hidden);
    expect((await readFacts())?.['schema:author']).toBeUndefined();
    await fixture.checked('POST', `/v1/subjects/${retained}/candidates/${statement}:restore`, {
      reason: 'Card moderation test',
    });
    await fixture.drain();
    await effect.run(await event(retained, moderation));
    const restored = await publicationVersion(retained);
    await effect.run(hidden);
    expect(await publicationVersion(retained)).toEqual(restored);
    expect((await readFacts())?.['schema:author']?.length).toBeGreaterThan(0);

    const compactBook = historical[1]!;
    const compact = await detail(compactBook);
    const compactAuthor = compact.response.body.subject.statements['schema:author'][0].id;
    expect(compact.relationLocators).toBe(0);
    await fixture.checked('POST', `/v1/subjects/${compactBook}/candidates/${compactAuthor}:hide`, {
      reason: 'Withdraw a native compact credit',
    });
    await fixture.drain();
    const hiddenCompact = await detail(compactBook);
    expect(hiddenCompact.response.status).toBe(200);
    expect(hiddenCompact.response.body.subject.statements['schema:author']).toBeUndefined();
    expect(hiddenCompact.response).toEqual((await detail(compactBook, bilingual, true)).response);

    const importedDescription = 'A visiting botanist follows a salt marsh through the seasons.';
    const { id: importedBook, source: provider } = await fixture.imported('schema:author', author, {
      en: importedDescription,
    });
    const imported = await detail(importedBook);
    expect(imported.response.body.subject.statements['schema:author'][0].value.content).toBe(author);
    expect(imported.relationSources).toBeGreaterThan(0);
    expect(imported.response.body.summary.description).toEqual({ language: 'en', value: importedDescription });
    await fixture.checked('POST', '/v1/sourceFences:takedown', {
      source: provider.source,
      externalId: provider.external_id,
      fieldGroup: provider.field_group,
      reason: 'Withdraw the provider credit',
    });
    const fenced = await detail(importedBook);
    expect(fenced.response.status).toBe(200);
    expect(fenced.response.body.subject.statements['schema:author']).toBeUndefined();
    expect(fenced.response.body.summary).not.toHaveProperty('description');
    expect((await readSubjectSummaries(deps, [importedBook], { languages })).get(importedBook)).not.toHaveProperty(
      'description',
    );

    const relatedBook = historical[2]!;
    await fixture.checked('POST', `/v1/subjects/${author}:hide`, { reason: 'Withhold the related author' });
    await fixture.drain();
    const withheldAuthor = await detail(relatedBook);
    expect(withheldAuthor.response.status).toBe(200);
    expect(withheldAuthor.response.body.subject.statements['schema:author']).toBeUndefined();
    expect(withheldAuthor.response.body.related[author]).toBeUndefined();
    await fixture.checked('POST', `/v1/subjects/${author}:restore`, { reason: 'Restore the related author' });
    await fixture.drain();
    const restoredAuthor = await detail(relatedBook);
    expect(restoredAuthor.response.status).toBe(200);
    expect(restoredAuthor.response.body.subject.statements['schema:author'][0].value.content).toBe(author);
    expect(restoredAuthor.response.body.related[author]?.labels.en).toBe('Native author');

    const account = fixture.accounts.editor;
    const owners = (
      await fixture.db.admin.query(
        'SELECT account_id FROM semantic.book_card_publication_account WHERE (route,subject_id)=($1,$2)',
        [routeOf(retained), retained],
      )
    ).rows.map(({ account_id }) => account_id);
    expect(owners).toContain(account);
    await fixture.erase();
    await beginSemanticErasure(fixture.pool, account);
    expect(await stepSemanticErasure(fixture.pool, account, 'workflow')).toMatchObject({
      changed: true,
      localComplete: false,
      rawKeys: 5,
    });
    expect((await read(historical)).size).toBe(0);
    expect(
      (
        await fixture.db.admin.query('SELECT 1 FROM semantic.book_card_publication WHERE (route,subject_id)=($1,$2)', [
          routeOf(retained),
          retained,
        ])
      ).rowCount,
    ).toBe(0);
  } finally {
    await fixture.close();
  }
}, 180_000);

test('native Book candidate content rechecks a discarded scalar even when the opening anchors stay current', async () => {
  const fixture = await createListPresentationFixture({ poolMax: 1 });
  try {
    const original = await fixture.create(
      'schema:Book',
      {
        'schema:wordCount': { amount: '+100000', unit: '1' },
      },
      { en: 'Native candidate with a scalar' },
    );
    const sibling = await fixture.create('schema:Book', {}, { en: 'Independent raw original' });
    const deps = await fixture.deps();
    const observer = createActiveRelationReleaseObserver(fixture.pool, deps.deadline);
    const expectedRelease = await activeRelease(fixture.pool, undefined, deps.deadline);
    expect(expectedRelease?.digest).toBe(bundledDigest);
    const releaseTrace = observeSql(fixture.pool);
    try {
      for (let read = 0; read < 2; read++) {
        expect(await observer()).toMatchObject({ digest: expectedRelease!.digest, head: expectedRelease!.head });
      }
      expect(releaseTrace.records.map(({ statement }) => statement)).toEqual([
        expect.stringContaining('FROM semantic.definition_activation'),
        expect.stringContaining('FROM semantic.definition_activation'),
      ]);
    } finally {
      await releaseTrace.close();
    }
    const clientRead = <T>(work: Parameters<typeof withBoundedReadOnlyTransaction<T>>[2]) =>
      withBoundedReadOnlyTransaction(fixture.pool, deps.deadline, work);
    type Header = Parameters<typeof readBookFilterTermsOnIdentitySnapshot>[1][number];
    const headers = () =>
      fixture.db.admin
        .query<Header>(
          `SELECT s.route,s.subject_id::text AS id,s.type,s.visibility,NULL AS redirect,
              s.security_revision::text AS "securityRevision",s.current_release AS "currentRelease",
              p.position::text AS "sourcePosition",p.epoch,true AS allowed,1 AS current_revision,true AS selection_ready
         FROM semantic.subject s JOIN core.partition p ON p.partition_no=s.route/16
         WHERE s.subject_id=ANY($1::uuid[]) ORDER BY s.subject_id`,
          [[original, sibling]],
        )
        .then(({ rows }) => rows);
    const selected = (active: boolean) =>
      fixture.db.admin.query(
        `UPDATE semantic.search_selected SET active=$3 WHERE (route,subject_id)=($1,$2) AND property='schema:wordCount'`,
        [routeOf(original), original, active],
      );
    const anchored = await headers();
    const initialHeaders = anchored.map((row) => ({ ...row, allowed: row.id === original }));
    expect((await selected(false)).rowCount).toBe(1);
    const open = () =>
      clientRead(async (client) =>
        readBookFilterTermsOnIdentitySnapshot(
          client,
          initialHeaders,
          { meaning: bundledDigest, active: await activeRelease(client) },
          deps.routeKey,
          { pool: fixture.pool, deadline: deps.deadline, access: deps.access },
        ),
      );
    const initial = await open();
    expect(initial).toBeTruthy();
    expect(openingBookTermMembership(initial!, deps, [original])).toBe(true);
    expect(openingBookTermMembership(initial!, deps, [original, sibling])).toBe(false);
    expect(openingBookTermMembership(new Map(initial!), deps, [original])).toBe(false);
    expect(openingBookTermMembership(initial!, { ...deps, deadline: deps.deadline + 1 }, [original])).toBe(false);
    expect(openingBookTermMembership(initial!, { ...deps, access: { ...deps.access } }, [original])).toBe(false);
    const originalInputs = [...initial!.values()].flatMap(({ subjects }) => subjects).find(({ id }) => id === original);
    expect(originalInputs?.statements).toEqual([]);
    const close = openingBookTermObservation(initial!, observer, deps.deadline)?.content;
    expect(close).toBeDefined();
    expect(await clientRead(close!.onSnapshot)).toBe(true);
    expect((await selected(true)).rowCount).toBe(1);
    expect(await headers()).toEqual(anchored);
    expect(await clientRead(close!.onSnapshot)).toBe(false);
    expect(await close!.now()).toBe(false);
    const refreshed = await open();
    const current = openingBookTermObservation(refreshed!, observer, deps.deadline)?.content;
    expect(await clientRead(current!.onSnapshot)).toBe(true);
  } finally {
    await fixture.close();
  }
}, 180_000);

test('native Book Detail closes a single label before independently admitting its changed keyword', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 17 });
  const fixture = await createListPresentationFixture({ poolMax: 1, admission });
  try {
    const tag = await fixture.create('skos:Concept', {}, { en: 'Public topic' });
    const book = await fixture.create(
      'schema:Book',
      {
        'schema:keywords': tag,
        'schema:wordCount': { amount: '+100001', unit: '1' },
      },
      { en: 'One native label' },
    );
    // The classification link doesn't populate the Book's displayed relation
    // slots. Its quantity still needs the live author's exact fence and epoch.
    const deps = { ...(await fixture.deps()), coLocatedHomes: true as const };
    const options = { languages: ['en'], workContext: true };
    const evidence = createSemanticCopyWorkEvidencePort();
    const card = await prepareBookCardPublication(deps, book, options, evidence);
    const opened = openPublishedBookCards(deps, [book], options, evidence, new Map([[book, card!]]))!;
    expect(opened.facts).toEqual(await readListPresentationFacts(deps, [book], options));
    const check = async () => {
      const prepared = await opened.prepare();
      return () => withBoundedReadOnlyTransaction(fixture.pool, deps.deadline, prepared);
    };
    const observed = observeSql(fixture.pool, true);
    try {
      const first = await check();
      expect(await first()).toBe(true);
      const closing = observed.records.filter(({ preparedName }) => preparedName === 'semantic_list_scalar_close_v1');
      expect(closing).toHaveLength(1);
      expect(closing[0]!.parameters[1]).toEqual([fixture.accounts.editor]);
      expect(
        observed.records.filter(({ preparedName }) => preparedName === 'semantic_list_account_observation_v1'),
      ).toHaveLength(0);
      const ordinary = await check();
      expect(
        await withQueryAccounting(
          {
            connection: (dispatch) => dispatch(),
            query: (_sql, _parameters, dispatch) => dispatch(),
          },
          ordinary,
        ),
      ).toBe(true);
      expect(
        observed.records.filter(({ preparedName }) => preparedName === 'semantic_list_account_observation_v1'),
      ).toHaveLength(1);
      expect(
        observed.records.filter(({ preparedName }) => preparedName === 'semantic_list_scalar_close_v1'),
      ).toHaveLength(1);
      const prepared = await check();
      const fence = (enabled: boolean) =>
        fixture.db.admin.query('UPDATE access.account SET authn_fenced=$3 WHERE (route,account_id)=($1,$2)', [
          routeOf(fixture.accounts.editor),
          fixture.accounts.editor,
          enabled,
        ]);
      expect((await fence(true)).rowCount).toBe(1);
      try {
        expect(await prepared()).toBe(false);
      } finally {
        await fence(false);
      }
      const restored = await check();
      expect(await restored()).toBe(true);
    } finally {
      await observed.close();
    }
    const read = (languages = 'zh-Hant,en') =>
      fixture.call('GET', '/v1/subjects/' + book, undefined, 'anonymous', {
        'accept-language': languages,
      });
    const stock = () =>
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          query: (_sql, _parameters, dispatch) => dispatch(),
        },
        () => read(),
      );
    const before = await stock();
    expect(before.status).toBe(200);
    expect(before.body.summary.label).toEqual({ language: 'en', value: 'One native label' });
    expect(before.body.related[tag].labels.en).toBe('Public topic');
    const trace = observeSql(fixture.pool, true);
    try {
      expect(await read()).toEqual(before);
      const checks = trace.records.filter(
        ({ preparedName }) => preparedName === 'semantic_book_detail_display_points_v1',
      );
      expect(checks).toHaveLength(2);
      expect(checks.map((row) => JSON.parse(String(row.parameters[0])).map((key: { id: string }) => key.id))).toEqual([
        [book],
        [tag],
      ]);
      const raw = (id = book, signal?: AbortSignal) =>
        fixture.kernel.handle(
          new Request('http://kernel.test/v1/subjects/' + id, {
            ...(signal && { signal }),
            headers: { 'accept-language': 'zh-Hant,en' },
          }),
        );
      const start = trace.records.length;
      const warmed = await Promise.all(Array.from({ length: 4 }, () => raw()));
      const statements = trace.records.slice(start);
      expect(statements.map(({ preparedName }) => preparedName)).toEqual(['semantic_public_book_detail_v1']);
      for (const response of warmed) {
        expect(response.status).toBe(200);
        expect(response.headers.get('etag')).toBe('"1"');
        expect(response.headers.get('cache-control')).toBe('no-cache');
        expect(response.headers.get(SESSION_HEADER)).toBeTruthy();
        expect(await response.text()).toBe(JSON.stringify(before.body));
      }
      // A harmless, unconsumed position must not make one Book pay for
      // reconstruction on every visit. No worker or checkpoint runs here.
      const maintenance = (id: string) =>
        runCommand(fixture.pool, { maintenance: true, partition: partitionOf(routeOf(id)!) }, async () => ({
          value: null,
          events: [{ type: 'com.rezics.fixture.created.v1', data: {} }],
        }));
      const lag = await maintenance(book);
      const settled = async (languages?: string, delayed = true) => {
        const from = trace.records.length;
        expect(await read(languages)).toEqual(before);
        expect(trace.records.slice(from).map(({ preparedName }) => preparedName)).toEqual([
          'semantic_public_book_detail_v1',
          ...(delayed ? ['semantic_public_book_detail_delayed_v1'] : []),
        ]);
      };
      await settled();
      // A cold visitor can publish from the same fully checked interval.
      expect(await read('ja,en')).toEqual(before);
      await settled('ja,en');
      const home = partitionOf(routeOf(book)!);
      const alter = (count: number) =>
        fixture.db.admin.query(
          'UPDATE core.outbox SET event_count=$3 WHERE partition_no=$1 AND position=$2 AND event_seq=0',
          [home, lag.position.toString(), count],
        );
      expect((await alter(2)).rowCount).toBe(1);
      try {
        const blocked = await raw();
        expect(blocked.status).toBe(503);
        const refusal = await blocked.json();
        expect(refusal).toMatchObject({ code: 'semantic_not_ready', retryable: true });
        expect(refusal).not.toHaveProperty('subject');
      } finally {
        await alter(1);
      }
      expect(await linkProjection(fixture.pool).run(home)).toMatchObject({ status: 'read', position: lag.position });
      expect(await read()).toEqual(before);
      await settled(undefined, false);

      // A second original can share the home and the keyword without touching
      // this holder. A cold visit and every subsequent disclosure owe the same
      // interval proof. None of them can release the actual Links checkpoint.
      const siblingKey = () => {
        for (let n = 1; n <= 65_536; n++) {
          const key = '7a000000-0000-4000-8000-' + String(n).padStart(12, '0');
          if (partitionOf(subjectTarget(listRouteKey, fixture.accounts.editor, key).route) === home) return key;
        }
        throw new Error('Missing same-home Subject key');
      };
      const sibling = await fixture.call(
        'POST',
        '/v1/subjects',
        {
          type: 'schema:Book',
          labels: { en: 'Independent title' },
          statements: {
            'schema:keywords': [citedValue('schema:keywords', tag)],
            'schema:wordCount': [citedValue('schema:wordCount', { amount: '+100002', unit: '1' })],
          },
        },
        'editor',
        { 'idempotency-key': `"${siblingKey()}"` },
      );
      expect(sibling.status).toBe(201);
      expect(sibling.body.subject.id).not.toBe(book);
      expect(partitionOf(routeOf(sibling.body.subject.id)!)).toBe(home);
      expect(await read()).toEqual(before);
      await settled();
      await settled();
      expect(await linkProjection(fixture.pool).run(home)).toMatchObject({ status: 'read', envelopes: 1 });
      await settled(undefined, false);

      // Even with one Normal permit, each waiting original costs a queue
      // position. The first cancellation cannot revoke the other callers.
      const gate = Promise.withResolvers<void>();
      const held = admission.run('normal', { deadline: Date.now() + 12_000 }, () => gate.promise);
      const queued = async (expected: number) => {
        const end = performance.now() + 2_000;
        while (admission.waitingNormal !== expected && performance.now() < end) await Bun.sleep(1);
        expect(admission.waitingNormal).toBe(expected);
      };
      const heldAt = trace.records.length;
      const cancelled = new AbortController();
      const leader = raw(book, cancelled.signal).then(
        (response) => response.text(),
        () => '',
      );
      const peers: Promise<Response>[] = [];
      try {
        await queued(1);
        peers.push(...Array.from({ length: 16 }, () => raw()));
        await queued(17);
        expect((await raw()).status).toBe(503);
        cancelled.abort();
        expect(await leader).not.toContain(book);
        await queued(16);
        // The first roster remains sealed at sixteen, even after withdrawal.
        expect(trace.records).toHaveLength(heldAt);
      } finally {
        gate.resolve();
        await held;
      }
      for (const peer of await Promise.all(peers)) {
        expect(peer.status).toBe(200);
        expect(await peer.text()).toBe(JSON.stringify(before.body));
      }
      expect(trace.records.slice(heldAt).map(({ preparedName }) => preparedName)).toEqual([
        'semantic_public_book_detail_v1',
        'semantic_public_book_detail_v1',
      ]);
      expect(admission.waitingNormal).toBe(0);
      const ordinary = trace.records.length;
      const signed = await fixture.call('GET', '/v1/subjects/' + book, undefined, 'editor', {
        'accept-language': 'zh-Hant,en',
      });
      expect(signed.status).toBe(200);
      expect(signed.body.subject.id).toBe(book);
      expect(await stock()).toEqual(before);
      expect(
        trace.records.slice(ordinary).some(({ preparedName }) => preparedName === 'semantic_public_book_detail_v1'),
      ).toBe(false);
      const expires = trace.hold({ statement: statements[0]!.statement }, 'after');
      const delayed = raw();
      try {
        await Promise.race([
          expires.entered,
          delayed.then(() => {
            throw new Error('No fresh public observation');
          }),
        ]);
        await Bun.sleep(ACCESS_EVIDENCE_TTL_MS + 50);
        expires.release();
        const unavailable = await delayed;
        expect(unavailable.status).toBe(503);
        expect(await unavailable.text()).not.toContain('One native label');
      } finally {
        expires.release();
        await delayed.catch(() => {});
      }
      // A distinct language profile must collect its own complete inputs.
      expect(await read('fr')).toEqual(before);
      const paused = trace.hold({ statement: checks[0]!.statement }, 'after');
      const pending = read('de,en');
      try {
        await Promise.race([
          paused.entered,
          pending.then(() => {
            throw new Error('Detail omitted independent Summary');
          }),
        ]);
        const hidden = await fixture.db.admin.query(
          "UPDATE semantic.subject SET visibility='hidden',security_revision=security_revision+1 WHERE (route,subject_id)=($1,$2)",
          [routeOf(tag), tag],
        );
        expect(hidden.rowCount).toBe(1);
      } finally {
        paused.release();
        await pending.catch(() => {});
      }
      const withdrawn = await pending;
      expect(withdrawn.status).toBe(200);
      expect(withdrawn).toEqual(await stock());
      expect(withdrawn.body.subject.statements['schema:keywords']).toBeUndefined();
      expect(withdrawn.body.related[tag]).toBeUndefined();
      expect(await read()).toEqual(withdrawn);
      expect(await read('fr')).toEqual(withdrawn);
      await fixture.hide(book);
      await fixture.drain();
      expect((await read()).status).toBe(404);

      // A normal term edit changes the best language while the original
      // still has a live public floor. A hide invalidates a separate warm copy.
      for (const change of ['edit', 'hide'] as const) {
        const id = await fixture.create(
          'schema:Book',
          { 'schema:wordCount': { amount: '+120', unit: '1' } },
          { en: 'Original public label' },
        );
        const original = await raw(id);
        expect(original.status).toBe(200);
        const body = await original.text();
        const opened = trace.records.length;
        expect(await (await raw(id)).text()).toBe(body);
        expect(trace.records.slice(opened).map(({ preparedName }) => preparedName)).toEqual([
          'semantic_public_book_detail_v1',
        ]);
        if (change === 'hide') await fixture.hide(id);
        else {
          const edited = await fixture.call(
            'PATCH',
            `/v1/subjects/${id}/terms`,
            { labels: { 'zh-Hant': '修訂書名' } },
            'editor',
            { 'if-match': '"1"' },
          );
          expect(edited.status).toBe(200);
        }
        await fixture.drain();
        if (change === 'edit') await maintenance(id);
        const response = await raw(id);
        if (change === 'hide') {
          expect(response.status).toBe(404);
          expect(await response.text()).not.toContain('Original public label');
        } else {
          expect(response.status).toBe(200);
          expect(response.headers.get('etag')).toBe('"2"');
          expect(await response.json()).toMatchObject({
            subject: { id, revision: 2 },
            summary: { label: { language: 'zh-Hant', value: '修訂書名' } },
          });
        }
      }
    } finally {
      await trace.close();
    }
  } finally {
    await fixture.close();
  }
}, 180_000);
