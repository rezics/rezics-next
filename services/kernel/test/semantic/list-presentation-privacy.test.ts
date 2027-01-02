import { expect, test } from 'bun:test';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { deriveAccess } from '../../src/access/derived-access.ts';
import anonymousPermission from '../../src/access/permission-check-anonymous.sql';
import { classifyUnavailability } from '../../src/access/unavailable.ts';
import { withBoundedReadOnlyTransaction } from '../../src/database/pool.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import {
  bookCardPublicationVariant,
  encodeBookCardPublicationBundle,
  openPublishedBookCards,
  prepareBookCardPublication,
  prepareBookCardPublicationBundle,
  type BookCardPublication,
} from '../../src/semantic/book-card-publication.ts';
import { warmBookCardPublicationPage } from '../../src/semantic/book-card-publication-store.ts';
import { readPublishedBookCards } from '../../src/semantic/book-summary-publication-inputs.ts';
import { tupleRoute } from '../../src/content/imported-contract.ts';
import { verifiedBaseRelease } from '../../src/semantic/definition-release-read.ts';
import headers from '../../src/semantic/list-presentation-subjects.sql';
import openingFloors from '../../src/semantic/list-presentation-opening-floors.sql';
import identityConfirmation from '../../src/semantic/list-identity-confirmation.sql';
import mappingPage from '../../src/semantic/identity-epoch-page-mappings.sql';
import floors from '../../src/semantic/public-filter-identity-floors.sql';
import listPacket from '../../src/semantic/list-public-page-packet.sql';
import globalHeads from '../../src/semantic/slots-read-global-heads.sql';
import compactHistories from '../../src/semantic/slots-read-global-compact.sql';
import selectedCandidates from '../../src/semantic/slots-read-global-candidates.sql';
import hiddenCandidates from '../../src/semantic/slots-read-hidden.sql';
import provenance from '../../src/semantic/list-presentation-provenance.sql';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { createSemanticCopyWorkEvidencePort } from '../../src/search/composition.ts';
import { bookCardOptions } from '../../src/search/discovery-request.ts';
import { composeSearchNativePorts } from '../../src/composition/search-native.ts';
import { openPreparedBookCardPage } from '../../src/search/book-card-opening.ts';
import type { DiscoveryPage } from '../../src/search/discovery.ts';
import { BookCardPresentationStale } from '../../src/search/public-filter-coverage-page.ts';
import { activeRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { itemFacts, relationSlotForApi } from '../../src/semantic/item.ts';
import { writeFacts } from '../../src/semantic/subject.ts';
import { latestAdoption } from '../../src/semantic/slots.ts';
import { stepIdentityEpochAdmission } from '../../src/semantic/identity-epoch-admission.ts';
import selectJobById from '../../src/semantic/identity-epoch-store-select-job-by-id.sql';
import { ensureAccountAgent, accountAgentId } from '../../src/semantic/index.ts';
import {
  openBookListPresentationOnSummary,
  prepareListPresentationFacts,
  readListPresentationFacts,
} from '../../src/semantic/copy-work-application.ts';
import type { CopyWorkListNativeClose, CopyWorkListOpening } from '../../src/semantic/copy-work-reader-port.ts';
import { readBookPageSummaries, readSubjectSummaries } from '../../src/semantic/summaries.ts';
import summaryBasis from '../../src/semantic/book-summary-publication-basis.sql';
import summaryRepresentatives from '../../src/semantic/summaries-representative-editions.sql';
import relatedStates from '../../src/semantic/read-subject-related-states.sql';
import guardedListInput from '../../src/semantic/list-input-guarded.sql';
import fullSummaries from '../../src/semantic/summaries-read.sql';
import requestedLanguageSummaries from '../../src/semantic/summaries-requested-language.sql';
import {
  openPublishedBookList,
  openPublishedBookListPage,
  prepareBookListPublication,
  serializedBookListBasis,
} from '../../src/semantic/list-presentation.ts';
import {
  observeListIdentityMappingGroupsInSnapshot,
  observeListIdentityMappingsInSnapshot,
} from '../../src/semantic/identity-adapters/identity-epoch-read.ts';
import { citedValue, createListPresentationFixture } from './support/list-presentation-fixture.ts';

const quantity = (amount: string) => ({ amount, unit: '1' });
const date = { time: '+2024-01-01T00:00:00Z', precision: 11, calendarmodel: 'http://www.wikidata.org/entity/Q1985727' };

test('100 raw inputs mix current Types, duplicates, sparse and unknown subjects without empty readiness substitutes', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const author = await f.create('schema:Person', {}, { en: 'Public author' });
    const fiction = await f.create('skos:Concept', {}, { en: 'Fiction' });
    const book = await f.create('schema:Book', {
      'schema:author': author,
      'schema:genre': fiction,
      'schema:wordCount': quantity('+123'),
      'rezics:characterCount': quantity('+1400000'),
      'rezics:chapterCount': quantity('+120'),
      'schema:datePublished': date,
    });
    const film = await f.create('schema:Movie', {
      'schema:duration': { amount: '+5400', unit: 'http://www.wikidata.org/entity/Q11574' },
    });
    const recipe = await f.create('schema:Recipe', {
      'schema:cookTime': { amount: '+25', unit: 'http://www.wikidata.org/entity/Q7727' },
    });
    const sparse = await f.create('schema:Book');
    const unknown = newId(routeOf(book)!);
    const originals = Array.from({ length: 100 }, (_, index) => [book, film, recipe, sparse, unknown][index % 5]!);
    const values = await readListPresentationFacts(await f.deps(), originals, { languages: ['en'] });
    expect(values.size).toBe(5);
    expect(values.get(book)).toEqual({
      id: book,
      facts: {
        'schema:author': [{ kind: 'item', id: author, labels: { en: 'Public author' } }],
        'schema:datePublished': [{ kind: 'time', year: 2024, month: 1, day: 1 }],
        'schema:wordCount': [{ kind: 'quantity', amount: '123', unit: '1' }],
      },
    });
    expect(values.get(film)?.facts['schema:duration']).toHaveLength(1);
    expect(values.get(recipe)?.facts['schema:cookTime']).toHaveLength(1);
    expect(values.get(sparse)).toEqual({ id: sparse, facts: {} });
    expect(values.get(unknown)).toBeNull();
    // The Search projection has the same four-property budget. Keep the date and author
    // when both active ranges fit, and never borrow the parent Book's amounts.
    const paperback = await f.create('skos:Concept', {}, { en: 'Paperback' });
    const publisher = await f.create('schema:Organization', {}, { en: 'Public press' });
    const edition = await f.create(
      'bf:Instance',
      {
        'schema:exampleOfWork': book,
        'schema:inLanguage': 'fr',
        // The publisher falls beyond the first four creator locators.
        'schema:author': author,
        'schema:contributor': author,
        'schema:editor': author,
        'schema:illustrator': author,
        'schema:translator': author,
        'wdt:P437': paperback,
        'schema:datePublished': date,
        'rezics:characterCount': quantity('+1250000'),
        'rezics:chapterCount': quantity('+0'),
      },
      { en: 'Native list edition' },
      {
        'schema:publisher': [
          { ...citedValue('schema:publisher', publisher), qualifiers: [citedValue('wdt:P1932', 'Press', false)] },
          {
            ...citedValue('schema:publisher', author),
            qualifiers: [citedValue('rezics:spoilerLevel', quantity('+1'), false)],
          },
        ],
      },
    );
    const cards = await readListPresentationFacts(await f.deps(), [book, edition], {
      languages: ['en'],
      workContext: true,
      bookCounts: ['rezics:characterCount', 'rezics:chapterCount'],
    });
    const identity = {
      'schema:author': values.get(book)!.facts['schema:author'],
      'schema:datePublished': values.get(book)!.facts['schema:datePublished'],
    };
    expect(cards.get(book)?.facts).toEqual({
      ...identity,
      'rezics:characterCount': [{ kind: 'quantity', amount: '1400000', unit: '1' }],
      'rezics:chapterCount': [{ kind: 'quantity', amount: '120', unit: '1' }],
    });
    expect(cards.get(edition)?.facts['rezics:characterCount']).toEqual([
      { kind: 'quantity', amount: '1250000', unit: '1' },
    ]);
    const chapterCards = await readListPresentationFacts(await f.deps(), [edition], {
      bookCounts: ['rezics:chapterCount'],
    });
    expect(chapterCards.get(edition)?.facts).toEqual({
      ...identity,
      'schema:exampleOfWork': [{ kind: 'item', id: book, labels: { en: 'Native list subject' } }],
      'rezics:chapterCount': [{ kind: 'quantity', amount: '0', unit: '1' }],
    });
    const choices = await readListPresentationFacts(await f.deps(), [book, edition], {
      languages: ['en'],
      bookChoices: 'catalogue',
      bookCounts: [],
    });
    expect(choices.get(book)?.facts).toEqual({
      ...identity,
      'rezics:characterCount': [{ kind: 'quantity', amount: '1400000', unit: '1' }],
      'schema:genre': [{ kind: 'item', id: fiction, labels: { en: 'Fiction' } }],
    });
    expect(choices.get(edition)?.facts).toEqual({
      ...identity,
      'schema:exampleOfWork': [{ kind: 'item', id: book, labels: { en: 'Native list subject' } }],
      'schema:inLanguage': [{ kind: 'code', value: 'fr' }],
    });
    // An exact match can fall beyond the three raw locators. A requested genre or spoiler
    // must never supply that tag, even when the Concept itself is visible.
    const topics = new Map<string, string>();
    for (const [en, fr] of [
      ['Sea', 'Mer'],
      ['Wind', 'Vent'],
      ['Sky', 'Ciel'],
      ['Island', 'Île'],
    ] as const)
      topics.set(await f.create('skos:Concept', {}, { en, fr }), fr);
    const spoiler = await f.create('skos:Concept', {}, { en: 'Ending' });
    const tagged = await f.create(
      'schema:Book',
      { 'schema:genre': fiction },
      { en: 'A journey' },
      {
        'schema:keywords': [
          ...Array.from(topics.keys(), (id) => citedValue('schema:keywords', id)),
          {
            ...citedValue('schema:keywords', spoiler),
            qualifiers: [citedValue('rezics:spoilerLevel', quantity('+1'), false)],
          },
        ],
      },
    );
    const { digest, head } = (await activeRelease(f.pool))!;
    const tagOptions = (preferred: string[]) => ({
      languages: ['fr'],
      bookCardDetails: { kind: 'results' as const, digest, head, preferred },
    });
    const prefix = await readListPresentationFacts(
      { ...(await f.deps()), coLocatedHomes: true },
      [tagged],
      tagOptions([]),
    );
    const firstTags = prefix.get(tagged)!.facts['schema:keywords']!;
    // The same batch can identify a printing. A qualified credit needs its full context.
    const details = await readListPresentationFacts({ ...(await f.deps()), coLocatedHomes: true }, [edition, tagged], {
      ...tagOptions([]),
      languages: ['en'],
    });
    expect(details.get(edition)?.facts).toEqual({
      'schema:translator': [{ kind: 'item', id: author, labels: { en: 'Public author' } }],
      'wdt:P437': [{ kind: 'item', id: paperback, labels: { en: 'Paperback' } }],
    });
    expect(details.get(tagged)?.facts['schema:translator']).toBeUndefined();
    const outside = [...topics.keys()].find((id) => !firstTags.some((tag) => tag.kind === 'item' && tag.id === id))!;
    const selectedTags = await prepareListPresentationFacts(
      { ...(await f.deps('reader')), coLocatedHomes: true },
      [tagged],
      tagOptions([fiction, spoiler, outside]),
    );
    expect((await selectedTags.finish())!.get(tagged)?.facts).toEqual({
      'schema:keywords': [
        { kind: 'item', id: outside, labels: { fr: topics.get(outside) } },
        firstTags[0],
        firstTags[1],
      ],
    });
    await f.hide(outside);
    expect(await selectedTags.finish()).toBeNull();
    const options = bookCardOptions(
      {
        representation: 'discovery-v1',
        descriptions: true,
        filter: {
          and: [
            { type: { in: ['bf:Instance'] } },
            { statement: { property: 'schema:exampleOfWork', in: [book] } },
            { statement: { property: 'schema:inLanguage', in: ['fr'] } },
          ],
        },
      },
      {},
    );
    const printings = await prepareListPresentationFacts(await f.deps(), [edition], {
      languages: ['en'],
      workContext: true,
      ...options,
    });
    const visible = (await printings.finish())!.get(edition)!;
    expect(visible.facts).toEqual({
      'schema:inLanguage': [{ kind: 'code', value: 'fr' }],
      'wdt:P437': [{ kind: 'item', id: paperback, labels: { en: 'Paperback' } }],
      'schema:datePublished': [{ kind: 'time', year: 2024, month: 1, day: 1 }],
      'schema:publisher': [{ kind: 'item', id: publisher, labels: { en: 'Public press' } }],
    });
    await f.hide(paperback);
    expect(await printings.finish()).toBeNull();
    const redacted = await readListPresentationFacts(await f.deps(), [edition], { workContext: true, ...options });
    expect(redacted.get(edition)?.facts['wdt:P437']).toBeUndefined();
    expect(redacted.get(edition)?.facts['schema:publisher']).toEqual(visible.facts['schema:publisher']);
    expect(f.maximumHeldBackends()).toBeLessThanOrEqual(1);

    const visit = await prepareListPresentationFacts(await f.deps(), [sparse]);
    const lag = await f.db.admin.query(
      "UPDATE core.consumer_checkpoint SET epoch = NULL, position = 0 WHERE consumer = 'semantic_links' AND partition_no = $1 AND position > 0",
      [partitionOf(routeOf(sparse)!)],
    );
    expect(lag.rowCount).toBe(1);
    await expect(visit.finish()).rejects.toMatchObject({ code: 'semantic_not_ready' });
  } finally {
    await f.close();
  }
}, 180_000);

test('an initial Book without an editorial position proves link absence again at disclosure', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const plain = await f.create('schema:Book');
    const selected = await f.create('schema:Book', { 'schema:wordCount': quantity('+123') });
    const route = routeOf(plain)!;
    const removed = await f.db.admin.query(
      `DELETE FROM editorial.write_basis b USING semantic.subject s
       WHERE s.subject_id=ANY($1::uuid[])
         AND (b.partition_no,b.transaction_id)=(s.route/16,s.recorded_transaction_id)`,
      [[plain, selected]],
    );
    expect(removed.rowCount).toBe(2);
    const deps = await f.deps();
    const visit = await prepareListPresentationFacts(deps, [plain], { workContext: true });
    const first = (await visit.finish())?.get(plain);
    expect(first?.facts).toEqual({});
    expect(first?.workContext).toMatchObject({ state: 'current', relations: { state: 'empty' } });
    await expect(readListPresentationFacts(deps, [plain, selected], { workContext: true })).rejects.toMatchObject({
      code: 'semantic_not_ready',
    });

    // A different command on the very same owner advances the head without
    // changing the Book. No editorial position exists to bound that suffix.
    await ensureAccountAgent(f.pool, { account: newId(route), kind: 'person', name: null });
    await expect(visit.finish()).rejects.toMatchObject({ code: 'semantic_not_ready' });
    await f.drain();
    expect((await visit.finish())?.get(plain)).toEqual(first);
    await f.hide(plain);
    expect((await readListPresentationFacts(deps, [plain])).get(plain)).toBeNull();
  } finally {
    await f.close();
  }
}, 180_000);

test('the native list final snapshot rechecks overlapping original, terminal and related roles with their own disclosure', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const author = await f.create('schema:Person', {}, { en: 'Public author' });
    const book = await f.create('schema:Book', {
      'schema:author': author,
      'schema:wordCount': quantity('+123'),
    });
    const unknown = newId(routeOf(book)!);
    const ids = [author, book, unknown, author];
    const deps = { ...(await f.deps()), coLocatedHomes: true as const };
    const visit = await prepareListPresentationFacts(deps, ids, { languages: ['en'], workContext: true });
    const trace = observeSql(f.pool);
    try {
      const factReads = (offset = 0) =>
        trace.records
          .slice(offset)
          .filter(({ statement }) =>
            [compactHistories, selectedCandidates, hiddenCandidates].some(
              (query) => statement === query.sql || statement === query['~standard'].query.text,
            ),
          );
      const result = await visit.finish();
      const finalHeaders = trace.records.filter(({ statement }) => statement === headers.sql);
      const finalMappings = trace.records.filter(({ statement }) => statement === mappingPage.sql);
      expect(finalHeaders).toHaveLength(1);
      expect(finalMappings).toHaveLength(1);
      expect(trace.records.filter((row) => row.statement === identityConfirmation.sql)).toHaveLength(1);
      const first = trace.records.indexOf(finalMappings[0]!);
      const last = trace.records.indexOf(finalHeaders[0]!);
      expect(last).toBeGreaterThan(first);
      expect(trace.records.slice(first, last).some(({ statement }) => statement === 'COMMIT')).toBe(false);
      expect(result?.get(author)).toEqual({ id: author, facts: {} });
      expect(result?.get(book)?.facts['schema:author']).toEqual([
        { kind: 'item', id: author, labels: { en: 'Public author' } },
      ]);
      expect(result?.get(book)?.facts['schema:wordCount']).toEqual([{ kind: 'quantity', amount: '123', unit: '1' }]);
      expect(result?.get(unknown)).toBeNull();
      expect(factReads()).toHaveLength(0);
      expect(trace.records.filter(({ statement }) => statement === provenance.sql)).toHaveLength(1);

      const setAuthorLocator = (present: boolean) =>
        f.db.admin.query(
          `UPDATE semantic.outbound_link SET present=$3
           WHERE (route,subject_id)=($1,$2) AND property='schema:author'
             AND filter_value='00000000-0000-0000-0000-000000000000'
             AND present<>$3`,
          [routeOf(book)!, book, present],
        );
      expect((await setAuthorLocator(false)).rowCount).toBe(1);
      expect(await visit.finish()).toBeNull();
      expect((await setAuthorLocator(true)).rowCount).toBe(1);

      await f.db.admin.query(
        'UPDATE dbos.workflow_writer_fence_domain SET revision=revision+1, restore_generation=gen_random_uuid() WHERE singleton',
      );
      const acrossRestore = trace.records.length;
      expect(await visit.finish()).toEqual(result);
      expect(factReads(acrossRestore).length).toBeGreaterThan(0);

      const nextVisit = await prepareListPresentationFacts(deps, ids, { languages: ['en'], workContext: true });
      await f.db.admin.query('SELECT semantic.bump_title_input_home_revision($1)', [partitionOf(routeOf(book)!)]);
      const changedHome = trace.records.length;
      expect(await nextVisit.finish()).toEqual(result);
      expect(factReads(changedHome).length).toBeGreaterThan(0);
      await f.hide(author);
      expect(await nextVisit.finish()).toBeNull();
      const redacted = await readListPresentationFacts({ ...(await f.deps()), coLocatedHomes: true }, ids);
      expect(redacted.get(author)).toBeNull();
      expect(redacted.get(book)?.facts['schema:author']).toBeUndefined();
    } finally {
      await trace.close();
    }
  } finally {
    await f.close();
  }
}, 180_000);

test('ordinary Book list facts close contributor and release evidence in one native statement', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const author = await f.create('schema:Person', {}, { en: 'Public author' });
    const book = await f.create('schema:Book', {
      'schema:author': author,
      'schema:wordCount': quantity('+123'),
    });
    const deps = { ...(await f.deps()), coLocatedHomes: true as const };
    const trace = observeSql(f.pool);
    try {
      const visit = await prepareListPresentationFacts(deps, [book], { languages: ['en'], workContext: true });
      const beginning = trace.records.length;
      const result = await visit.finish();
      expect(result?.get(book)?.facts).toEqual({
        'schema:author': [{ kind: 'item', id: author, labels: { en: 'Public author' } }],
        'schema:wordCount': [{ kind: 'quantity', amount: '123', unit: '1' }],
      });
      const closing = trace.records.slice(beginning);
      const accountRead = closing.find(({ statement }) => statement.includes('a.minimum_authn_epoch::text AS epoch'));
      expect(accountRead?.parameters[1]).toContain(f.accounts.editor);
      expect(accountRead?.statement).toContain('semantic.definition_activation');
      expect(closing.filter(({ statement }) => statement.includes('semantic.definition_activation'))).toHaveLength(1);
      expect(closing.filter(({ statement }) => statement === 'COMMIT')).toHaveLength(1);

      const onOwnerSnapshot = async (close: CopyWorkListNativeClose) => {
        const current = await close.prepare();
        return withBoundedReadOnlyTransaction(f.pool, deps.deadline, async (client) => {
          await client.query('SELECT 1 AS ranked_page_final');
          return current(client);
        });
      };
      const close = visit.nativeClose!();
      expect(close.provisional).toEqual(result!);
      const sharedStart = trace.records.length;
      expect(await onOwnerSnapshot(close)).toBe(true);
      const shared = trace.records.slice(sharedStart);
      expect(shared.filter(({ statement }) => statement === 'COMMIT')).toHaveLength(1);
      expect(new Set(shared.map(({ connectionId }) => connectionId)).size).toBe(1);
      expect(shared.find(({ statement }) => statement.includes('a.minimum_authn_epoch::text AS epoch'))).toBeDefined();

      const release = structuredClone(bundledRelease);
      release.types['schema:Book']!.labels!.en = 'Book card contributor test';
      await f.publish(release);
      await f.publish(bundledRelease);
      expect(await visit.finish()).toBeNull();
      expect(await onOwnerSnapshot(close)).toBe(false);
      const nextVisit = await prepareListPresentationFacts(deps, [book], { languages: ['en'], workContext: true });
      await f.hide(author);
      expect(await nextVisit.finish()).toBeNull();
      expect(await onOwnerSnapshot(nextVisit.nativeClose!())).toBe(false);
    } finally {
      await trace.close();
    }
  } finally {
    await f.close();
  }
}, 180_000);

test('published scalar Book facts reuse current identity and recheck it after a home change', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const book = await f.create('schema:Book', {
      'schema:wordCount': quantity('+123'),
      'schema:datePublished': date,
    });
    const noAccount = await f.create('schema:Book');
    const deps = { ...(await f.deps()), coLocatedHomes: true as const };
    const options = { languages: ['en'], workContext: true };
    const evidence = createSemanticCopyWorkEvidencePort();
    const payload = await prepareBookListPublication(deps, [book], options, evidence);
    expect(payload).toBeDefined();
    const stock = await readListPresentationFacts(deps, [book], options);
    const trace = observeSql(f.pool);
    try {
      const check = async (stored: string, expectedMappings: number, includeScalarHeads = false) => {
        const list = openPublishedBookList(deps, [book], options, evidence, stored);
        expect(list?.provisional).toEqual(stock);
        const close = await list!.prepare();
        const start = trace.records.length;
        expect(await withBoundedReadOnlyTransaction(f.pool, deps.deadline, close)).toBe(true);
        const records = trace.records.slice(start);
        expect(records.filter(({ statement }) => statement === mappingPage.sql)).toHaveLength(expectedMappings);
        const packets = records.filter(({ statement }) => statement === listPacket.sql);
        expect(packets).toHaveLength(1);
        expect(packets[0]!.parameters[4] !== null).toBe(includeScalarHeads);
        return records.filter(
          ({ statement }) => statement === globalHeads.sql || statement === globalHeads['~standard'].query.text,
        );
      };
      expect(await check(payload!, 0)).toHaveLength(0);
      const stale = JSON.parse(payload!);
      expect(stale.observation.factProof.selected.length).toBeGreaterThan(0);
      stale.observation.factProof.inputs = '0'.repeat(64);
      expect(await check(JSON.stringify(stale), 0)).toHaveLength(1);
      delete stale.observation.originalMappingGuard;
      expect(await check(JSON.stringify(stale), 1)).toHaveLength(1);
      await f.db.admin.query('SELECT semantic.bump_title_input_home_revision($1)', [partitionOf(routeOf(book)!)]);
      await check(payload!, 1, true);

      const card = (await prepareBookCardPublication(deps, noAccount, options, evidence))!;
      const stored = JSON.parse(card.list);
      expect(stored.observation.accountIds).toEqual([]);
      const checkList = await openPublishedBookList(deps, [noAccount], options, evidence, card.list)!.prepare();
      const listStart = trace.records.length;
      expect(await withBoundedReadOnlyTransaction(f.pool, deps.deadline, checkList)).toBe(true);
      const standaloneActivation = trace.records
        .slice(listStart)
        .find(({ statement }) => statement.startsWith('SELECT a.digest, a.head FROM core.partition'));
      expect(standaloneActivation).toBeDefined();

      const openCard = (packet: BookCardPublication) =>
        openPublishedBookCards(deps, [noAccount], options, evidence, new Map([[noAccount, packet]]))!.prepare();
      const combined = await openCard(card);
      const combinedStart = trace.records.length;
      expect(await withBoundedReadOnlyTransaction(f.pool, deps.deadline, combined)).toBe(true);
      const combinedReads = trace.records.slice(combinedStart);
      expect(combinedReads.some(({ statement }) => statement === standaloneActivation!.statement)).toBe(false);
      expect(
        combinedReads.filter(({ statement }) => statement.includes('semantic.definition_activation')),
      ).toHaveLength(1);
      const staleList = await openCard({ ...card, list: JSON.stringify({ ...stored, head: stored.head + 1 }) });
      expect(await withBoundedReadOnlyTransaction(f.pool, deps.deadline, staleList)).toBe(false);
    } finally {
      await trace.close();
    }
  } finally {
    await f.close();
  }
}, 60_000);

test('a Book list opens on the successful summary snapshot and independently closes author visibility', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const author = await f.create('schema:Person', {}, { en: 'Public author' });
    const edition = await f.create('bf:Instance');
    const book = await f.create('schema:Book', {
      'schema:author': author,
      'schema:wordCount': quantity('+123'),
      'rezics:representativeEdition': edition,
    });
    const lookahead = await f.create('schema:Book', { 'schema:author': author });
    async function seedCover(subject: string, type: string, rank: 'normal' | 'preferred' = 'normal') {
      const route = routeOf(subject)!;
      const media = newId(route);
      const url = 'https://images.example.test/book-cover';
      const credit = {
        rightsHolder: 'Cover Artist',
        via: { name: 'Catalogue', url },
        license: 'LicenseRef-unknown',
        obligations: [],
      };
      const source = {
        source: 'catalogue',
        external_id: subject,
        record_revision: '1',
        digest: 'b'.repeat(64),
        converter_revision: '1',
        field_group: 'cover',
        references: [{ parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: url } }] }],
      };
      await f.db.admin.query(
        `INSERT INTO content.media
           (route,media_id,container_id,uploader_id,reservation_request_id,purpose,media_type,byte_count,
            actual_byte_count,sha256,state,key,transaction_id,source_url,credit,provenance,width,height,thumbhash,average_color)
         VALUES ($1,$2,$3,$4,$2::uuid::text,'cover','image/jpeg',256,256,$5,'available',
                 'm/'||$2::uuid::text||'/original',$6,$7,$8,$9,1200,1800,decode('AQID','base64'),'#5a4632')`,
        [route, media, subject, f.accounts.editor, 'a'.repeat(64), newId(route), url, credit, source],
      );
      await f.db.admin.query(
        `INSERT INTO content.media_variant
           (route,media_id,format,width,height,media_type,byte_count,sha256,key,transaction_id)
         VALUES ($1,$2,'webp',320,480,'image/webp',1,$3,$4,$5)`,
        [route, media, 'c'.repeat(64), `m/${media}/webp-320`, newId(route)],
      );
      const { rows } = await f.db.admin.query(
        'SELECT recorded_transaction_id FROM semantic.revision WHERE (route,subject_id,revision)=($1,$2,1)',
        [route, subject],
      );
      const facts = itemFacts(
        subject,
        {
          statements: {
            'schema:image': [{ property: { id: 'schema:image' }, value: { type: 'value', content: media }, rank }],
          },
        },
        type,
        bundledRelease,
      ).filter((fact) => fact.kind === 'statement');
      const {
        rows: [currentImage],
      } = await f.db.admin.query<{ last: number }>(
        'SELECT coalesce(max(log_seq),0) AS last FROM semantic.fact WHERE (route,subject_id,slot_id)=($1,$2,$3)',
        [route, subject, facts[0]!.slot_id],
      );
      await writeFacts(f.db.admin, {
        route,
        subject_id: subject,
        transaction_id: rows[0].recorded_transaction_id,
        facts: facts.map((fact) => ({ ...fact, log_seq: fact.log_seq + currentImage!.last, release: bundledDigest })),
      });
      return media;
    }
    const editionCover = await seedCover(edition, 'bf:Instance');
    const directCover = await seedCover(lookahead, 'schema:Book');
    const frenchEdition = await f.create('bf:Instance');
    const frenchCover = await seedCover(frenchEdition, 'bf:Instance');
    const localized = await f.create(
      'schema:Book',
      { 'schema:author': author, 'schema:inLanguage': 'fr' },
      { en: 'English Book', fr: 'Livre français', 'zh-Hans': '简体书名' },
      {
        'rezics:representativeEdition': [
          citedValue('rezics:representativeEdition', edition),
          {
            ...citedValue('rezics:representativeEdition', frenchEdition),
            qualifiers: [{ property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'fr' } }],
          },
        ],
      },
    );
    const deps = { ...(await f.deps()), coLocatedHomes: true as const };
    const options = { languages: ['en'], workContext: true };
    const trace = observeSql(f.pool);
    try {
      const stockSummaries = await readSubjectSummaries(deps, [book, lookahead], options);
      expect(stockSummaries.get(book)?.cover?.media).toBe(editionCover);
      expect(stockSummaries.get(lookahead)?.cover?.media).toBe(directCover);
      const stock = await prepareListPresentationFacts(deps, [book], options);
      const stockReads = trace.records.length;
      const captured: { opening?: CopyWorkListOpening; observations: number } = { observations: 0 };
      const summaries = await readSubjectSummaries(deps, [book, lookahead], {
        ...options,
        async observeBookSummaries() {
          captured.observations++;
          expect(
            await openBookListPresentationOnSummary({ ...deps, deadline: deps.deadline + 1 }, [book], options),
          ).toBeUndefined();
          const opening = await openBookListPresentationOnSummary(deps, [book], options);
          if (opening) captured.opening = opening;
        },
      });
      expect(summaries).toEqual(stockSummaries);
      expect(captured.observations).toBe(1);
      expect(await openBookListPresentationOnSummary(deps, [book], options)).toBeUndefined();
      expect(captured.opening).toBeDefined();
      const summaryEnd = trace.records.length;
      const shared = await captured.opening!();
      const sharedReads = trace.records.slice(stockReads);
      const accountOpening = sharedReads.filter(({ statement }) => statement.includes('AS release_matches'));
      expect(accountOpening).toHaveLength(1);
      expect(accountOpening[0]?.parameters[1]).toEqual([f.accounts.editor]);
      expect(trace.records.indexOf(accountOpening[0]!)).toBeLessThan(summaryEnd);
      expect(
        trace.records
          .slice(trace.records.indexOf(accountOpening[0]!) + 1, summaryEnd)
          .some(
            ({ statement, connectionId }) => statement === 'COMMIT' && connectionId === accountOpening[0]!.connectionId,
          ),
      ).toBe(true);
      expect(sharedReads.filter(({ statement }) => statement === 'COMMIT')).toHaveLength(
        trace.records.slice(0, stockReads).filter(({ statement }) => statement === 'COMMIT').length - 1,
      );
      expect(sharedReads.some(({ statement }) => statement === openingFloors.sql)).toBe(false);
      expect(shared.nativeClose!().provisional).toEqual(stock.nativeClose!().provisional);
      expect(await shared.finish()).toEqual(await stock.finish());
      const originals = [book, lookahead];
      const evidence = createSemanticCopyWorkEvidencePort();
      const ordinaryList = await prepareListPresentationFacts(deps, originals, options);
      await f.pool.query(
        'CREATE TEMP TABLE prepared_book_card_fixture (original uuid PRIMARY KEY, payload text NOT NULL)',
      );
      for (const original of originals) {
        const card = await prepareBookCardPublication(deps, original, options, evidence);
        expect(card).toBeDefined();
        await f.pool.query('INSERT INTO prepared_book_card_fixture VALUES ($1,$2)', [original, JSON.stringify(card)]);
      }
      const { rows: stored } = await f.pool.query<{ original: string; payload: string }>(
        'SELECT original, payload FROM prepared_book_card_fixture WHERE original=ANY($1::uuid[])',
        [originals],
      );
      const storedByOriginal = new Map(
        stored.map(({ original, payload }) => [original, JSON.parse(payload) as BookCardPublication]),
      );
      const beforeOpenPublication = trace.records.length;
      for (const [index, original] of originals.entries()) {
        const card = storedByOriginal.get(original)!;
        expect(card.original).toBe(original);
        expect(card.coverState).toBe('available');
        expect(card.summary).toEqual(stockSummaries.get(original)!);
        expect(openPublishedBookList(deps, [originals[1 - index]!], options, evidence, card.list)).toBeUndefined();
        expect(
          openPublishedBookList(deps, [original], { ...options, languages: ['fr'] }, evidence, card.list),
        ).toBeUndefined();
      }
      const publication = openPublishedBookCards(deps, [lookahead, book], options, evidence, storedByOriginal);
      expect(publication).toBeDefined();
      expect(trace.records).toHaveLength(beforeOpenPublication);
      expect([...publication!.summaries.keys()]).toEqual([lookahead, book]);
      expect(stockSummaries).toEqual(publication!.summaries);
      expect(publication!.facts).toEqual((await ordinaryList.finish())!);
      const validateCards = async () => {
        const check = await publication!.prepare();
        return withBoundedReadOnlyTransaction(f.pool, deps.deadline, check);
      };
      const closeStart = trace.records.length;
      expect(await validateCards()).toBe(true);
      const statements = trace.records.slice(closeStart).map(({ statement }) => statement);
      const closingBasis = (statement: string) =>
        statement.startsWith(`WITH basis AS (${summaryBasis.sql.trim().replace(/;$/, '')})`);
      expect(statements.filter(closingBasis)).toHaveLength(1);
      expect(statements.find(closingBasis)).toContain('AS representatives');
      expect(statements).not.toContain(summaryRepresentatives.sql);
      expect(statements).not.toContain(summaryRepresentatives['~standard'].query.text);
      expect(statements).not.toContain(relatedStates['~standard'].query.text);
      expect(statements).not.toContain(relatedStates.sql);
      expect(statements.filter((statement) => statement === guardedListInput.sql)).toHaveLength(1);
      expect(statements.filter((statement) => statement === floors.sql)).toHaveLength(1);
      const closedMapping = trace.records.slice(closeStart).filter(({ statement }) => statement === mappingPage.sql);
      expect(closedMapping).toHaveLength(1);
      const relatedMappings = new Set<string>(
        [lookahead, book].flatMap((id) => JSON.parse(storedByOriginal.get(id)!.list as string).observation.itemIds),
      );
      expect(relatedMappings.has(author)).toBe(true);
      expect(closedMapping[0]!.parameters[0]).toEqual([...relatedMappings]);
      expect(statements.filter((statement) => statement === provenance.sql)).toHaveLength(1);
      const pairedAccountRead = trace.records
        .slice(closeStart)
        .filter(({ statement }) => statement.includes('AS release_matches'));
      expect(pairedAccountRead).toHaveLength(1);
      expect(pairedAccountRead[0]!.parameters[1]).toEqual([f.accounts.editor]);
      expect(pairedAccountRead[0]!.parameters.slice(3)).toEqual([null, null]);
      const rereadSelectedFacts = (statements: readonly string[]) =>
        statements.some((statement) =>
          [compactHistories, selectedCandidates, hiddenCandidates].some(
            (query) => statement === query.sql || statement === query['~standard'].query.text,
          ),
        );
      expect(rereadSelectedFacts(statements)).toBe(false);
      const earlierCards = new Map(storedByOriginal);
      const originalCard = earlierCards.get(book)!;
      const earlierList = JSON.parse(originalCard.list as string);
      expect(earlierList.observation.factProof).toBeDefined();
      delete earlierList.observation.factProof;
      earlierCards.set(book, { ...originalCard, list: JSON.stringify(earlierList) });
      const earlier = openPublishedBookCards(deps, [lookahead, book], options, evidence, earlierCards)!;
      expect(earlier.facts).toEqual(publication!.facts);
      const checkEarlier = await earlier.prepare();
      const earlierStart = trace.records.length;
      expect(await withBoundedReadOnlyTransaction(f.pool, deps.deadline, checkEarlier)).toBe(true);
      const reconstructedSubjects = (start: number) => {
        const subjects = new Set<string>();
        for (const { statement, parameters } of trace.records.slice(start)) {
          if (
            ![compactHistories, selectedCandidates].some(
              (query) => statement === query.sql || statement === query['~standard'].query.text,
            )
          )
            continue;
          for (const { subject_id } of JSON.parse(String(parameters[0])) as { subject_id: string }[]) {
            subjects.add(subject_id);
          }
        }
        return subjects;
      };
      expect(reconstructedSubjects(earlierStart)).toEqual(new Set([book]));
      const otherCard = earlierCards.get(lookahead)!;
      const otherList = JSON.parse(otherCard.list as string);
      delete otherList.observation.factProof;
      earlierCards.set(lookahead, { ...otherCard, list: JSON.stringify(otherList) });
      const noProofs = openPublishedBookCards(deps, [lookahead, book], options, evidence, earlierCards)!;
      expect(noProofs.facts).toEqual(publication!.facts);
      const noProofsClose = await noProofs.prepare();
      const noProofsStart = trace.records.length;
      expect(await withBoundedReadOnlyTransaction(f.pool, deps.deadline, noProofsClose)).toBe(true);
      expect(reconstructedSubjects(noProofsStart)).toEqual(new Set([book, lookahead]));
      expect(statements).not.toContain(fullSummaries['~standard'].query.text);
      expect(statements).not.toContain(requestedLanguageSummaries['~standard'].query.text);
      const profiles = [['en'], ['zh-Hant'], ['zh-Hant', 'zh', 'zh-Hans']];
      const bundleOpeningStart = trace.records.length;
      const bundle = await prepareBookCardPublicationBundle(deps, localized, profiles, evidence);
      expect(bundle).toBeDefined();
      const { originalMappingGuard, ...previousList } = bundle!.listBasis.observation;
      expect(originalMappingGuard).toBeDefined();
      const previousBasis = { ...bundle!.listBasis, observation: previousList };
      const previousListPayload = serializedBookListBasis(previousBasis);
      const previousBundle = JSON.stringify({ ...bundle!.bundle, list: previousListPayload });
      expect(Buffer.byteLength(JSON.stringify(bundle!.bundle))).toBeGreaterThan(Buffer.byteLength(previousBundle));
      expect(
        encodeBookCardPublicationBundle(bundle!.bundle, bundle!.listBasis, Buffer.byteLength(previousBundle)),
      ).toBe(previousBundle);
      expect(trace.records.slice(bundleOpeningStart).map(({ statement }) => statement)).not.toContain(
        identityConfirmation.sql,
      );
      const validateBundle = await bundle!.prepare();
      const localizedCloseStart = trace.records.length;
      expect(await withBoundedReadOnlyTransaction(f.pool, deps.deadline, validateBundle)).toBe(true);
      const localizedClose = trace.records.slice(localizedCloseStart).map(({ statement }) => statement);
      expect(localizedClose.filter(closingBasis)).toHaveLength(1);
      expect(localizedClose.filter((statement) => statement === guardedListInput.sql)).toHaveLength(1);
      for (const [index, languages] of profiles.entries()) {
        const card = bookCardPublicationVariant(
          localized,
          bundle!.listBasis,
          bundle!.bundle.variants[languages.join(',')]!,
        );
        const options = { languages, workContext: true };
        const expected = (await readSubjectSummaries(deps, [localized], options)).get(localized);
        expect(card.summary).toEqual(expected!);
        expect(card.summary.label?.language).toBe(['en', 'fr', 'zh-Hans'][index]);
        expect(card.summary.cover?.media).toBe([editionCover, frenchCover, editionCover][index]);
      }
      await f.db.admin.query('SELECT semantic.bump_title_input_home_revision($1)', [partitionOf(routeOf(book)!)]);
      const recheckStart = trace.records.length;
      expect(await validateCards()).toBe(true);
      const rechecked = trace.records.slice(recheckStart);
      const sameHome = partitionOf(routeOf(book)!) === partitionOf(routeOf(lookahead)!);
      expect(reconstructedSubjects(recheckStart)).toEqual(new Set(sameHome ? [book, lookahead] : [book]));
      expect(rechecked.filter(({ statement }) => statement.startsWith('BEGIN'))).toHaveLength(1);
      expect(
        rechecked.filter(({ statement }) => statement === requestedLanguageSummaries['~standard'].query.text),
      ).toHaveLength(1);
      const groups = [[book, author], [author, lookahead, author], [], [newId(routeOf(author)!)]];
      await withBoundedReadOnlyTransaction(f.pool, deps.deadline, async (client) => {
        const grouped = await observeListIdentityMappingGroupsInSnapshot(client, groups);
        for (const [index, ids] of groups.entries())
          expect(grouped?.[index]).toEqual(await observeListIdentityMappingsInSnapshot(client, ids));
      });

      const representative = (present: boolean) =>
        f.db.admin.query(
          `UPDATE semantic.outbound_link SET present=$4
         WHERE route=$1 AND subject_id=$2 AND target_subject_id=$3 AND property='rezics:representativeEdition'`,
          [routeOf(book), book, edition, present],
        );
      expect((await representative(false)).rowCount).toBe(1);
      expect(await validateCards()).toBe(false);
      expect((await readSubjectSummaries(deps, [book], options)).get(book)?.cover).toBeNull();
      expect((await representative(true)).rowCount).toBe(1);
      expect(await validateCards()).toBe(true);

      const variantSize = (width: number, height: number) =>
        f.db.admin.query(
          "UPDATE content.media_variant SET width=$3,height=$4,key=$5 WHERE (route,media_id)=($1,$2) AND format='webp'",
          [routeOf(directCover), directCover, width, height, `m/${directCover}/webp-${width}`],
        );
      composeSearchNativePorts();
      const ranked: DiscoveryPage = {
        hits: [
          {
            key: { owner: 'semantic', kind: 'schema:Book', route: routeOf(lookahead)!, id: lookahead },
            summary: { kind: 'subject', value: stockSummaries.get(lookahead)! },
            labels: { en: 'Native list subject' },
          },
        ],
        kinds: { values: [], next: null },
        next: 'retained-ranked-boundary',
        as_of: '2026-12-04T00:00:00Z',
      };
      let stockRecovery = 0;
      let allowNativeListClose = true;
      let separateListReads = 0;
      const readStock = async (limit: number) => {
        stockRecovery++;
        return {
          selection: await readBookPageSummaries(deps, [lookahead, book], {
            ...options,
            limit,
            retainClose: true,
          }),
          async list(ids: readonly string[]) {
            const visit = await prepareListPresentationFacts(deps, ids, options);
            return allowNativeListClose
              ? visit
              : {
                  async finish() {
                    separateListReads++;
                    return visit.finish();
                  },
                };
          },
        };
      };
      const openStart = trace.records.length;
      const mounted = await openPreparedBookCardPage({
        deps,
        originals: [lookahead, book],
        limit: 1,
        languages: options.languages,
        async read(client, ids) {
          expect(ids).toEqual([lookahead]);
          const { rows } = await client.query<{ original: string; payload: string }>(
            'SELECT original,payload FROM prepared_book_card_fixture WHERE original=ANY($1::uuid[])',
            [ids],
          );
          return new Map(rows.map(({ original, payload }) => [original, JSON.parse(payload) as BookCardPublication]));
        },
        readStock: () => readStock(1),
      });
      expect(mounted?.selection.lookahead).toBe(book);
      expect(mounted?.selection.summaries.get(book)).toBeNull();
      expect(trace.records.slice(openStart).filter(({ statement }) => statement.startsWith('BEGIN'))).toHaveLength(0);
      const stage = mounted!.stage(ranked);
      expect(() => stage.afterFinish(ranked)).toThrow(expect.objectContaining({ code: 'search_restart_required' }));
      const currentCard = await stage.close();
      const currentCardCloseStart = trace.records.length;
      await withBoundedReadOnlyTransaction(f.pool, deps.deadline, currentCard);
      const currentCardStatements = trace.records.slice(currentCardCloseStart).map(({ statement }) => statement);
      expect(
        currentCardStatements.filter((statement) => statement === anonymousPermission['~standard'].query.text),
      ).toHaveLength(2);
      expect(currentCardStatements.filter(closingBasis)).toHaveLength(1);
      expect(
        currentCardStatements.filter(
          (statement) =>
            statement.includes('CROSS JOIN LATERAL') && statement.includes('FROM content.media AS candidate'),
        ),
      ).toHaveLength(1);
      expect(currentCardStatements).not.toContain(relatedStates['~standard'].query.text);
      expect(currentCardStatements).not.toContain(relatedStates.sql);
      expect(
        currentCardStatements.some((statement) =>
          statement.includes("type='schema:Book' AND visibility='visible' LIMIT 1"),
        ),
      ).toBe(false);
      expect(stage.afterFinish(ranked).next).toBe(ranked.next);
      expect((await variantSize(640, 960)).rowCount).toBe(1);
      expect(await validateCards()).toBe(false);
      const rejected = await stage.close();
      await expect(withBoundedReadOnlyTransaction(f.pool, deps.deadline, rejected)).rejects.toBeInstanceOf(
        BookCardPresentationStale,
      );
      await stage.close.recover!();
      const recovered = await stage.close();
      const recoveryCloseStart = trace.records.length;
      await withBoundedReadOnlyTransaction(f.pool, deps.deadline, recovered);
      const recoveryClose = trace.records.slice(recoveryCloseStart).map(({ statement }) => statement);
      expect(recoveryClose.filter((statement) => statement.startsWith('BEGIN'))).toHaveLength(1);
      expect(
        recoveryClose.filter((statement) => statement === requestedLanguageSummaries['~standard'].query.text),
      ).toHaveLength(1);
      expect(recoveryClose).not.toContain(relatedStates['~standard'].query.text);
      expect(recoveryClose).not.toContain(relatedStates.sql);
      expect(recoveryClose).toContain(anonymousPermission['~standard'].query.text);
      const accepted = stage.afterFinish(ranked);
      expect(stockRecovery).toBe(1);
      expect(accepted.next).toBe(ranked.next);
      expect(accepted.hits[0]).toMatchObject({
        key: ranked.hits[0]!.key,
        summary: { value: { cover: { media: directCover, variants: [{ format: 'webp', width: 640 }] } } },
        facts: ordinaryList.nativeClose!().provisional.get(lookahead)?.facts,
      });
      expect((await readSubjectSummaries(deps, [lookahead], options)).get(lookahead)?.cover?.variants).toEqual([
        { format: 'webp', width: 640 },
      ]);

      const warm = () => warmBookCardPublicationPage(deps, evidence);
      const both = [lookahead, book];
      const readStored = () => readPublishedBookCards(f.pool, both, options.languages);
      const incarnations = async () =>
        (
          await f.db.admin.query<{ id: string; incarnation: string }>(
            `SELECT subject_id::text AS id, incarnation::text FROM semantic.book_card_publication
             WHERE subject_id=ANY($1::uuid[]) AND published IS NOT NULL`,
            [both],
          )
        ).rows.map(({ id, incarnation }) => [id, incarnation] as const);
      await warm();
      const beforeEdit = new Map(await incarnations());
      expect(beforeEdit.size).toBe(2);
      const fullRanked = {
        ...ranked,
        hits: [
          ...ranked.hits,
          {
            key: { owner: 'semantic', kind: 'schema:Book', route: routeOf(book)!, id: book },
            summary: { kind: 'subject', value: stockSummaries.get(book)! },
            labels: { en: 'Native list subject' },
          },
        ],
      } satisfies DiscoveryPage;
      const mountedBoth = await openPreparedBookCardPage({
        deps,
        originals: both,
        limit: 2,
        languages: options.languages,
        read: readPublishedBookCards,
        readStock: () => readStock(2),
      });
      expect(mountedBoth).toBeDefined();
      const bothStage = mountedBoth!.stage(fullRanked);
      expect((await variantSize(960, 1440)).rowCount).toBe(1);
      const staleCover = await bothStage.close();
      await expect(withBoundedReadOnlyTransaction(f.pool, deps.deadline, staleCover)).rejects.toBeInstanceOf(
        BookCardPresentationStale,
      );
      await bothStage.close.recover!();
      const repaired = await bothStage.close();
      await withBoundedReadOnlyTransaction(f.pool, deps.deadline, repaired);
      const repairedPage = bothStage.afterFinish(fullRanked);
      expect(repairedPage.next).toBe(fullRanked.next);
      expect(repairedPage.hits.map(({ key }) => key.id)).toEqual(both);
      expect(repairedPage.hits[0]).toMatchObject({
        summary: { value: { cover: { media: directCover, variants: [{ format: 'webp', width: 960 }] } } },
      });
      expect([...(await readStored()).keys()]).toEqual([book]);
      expect(await incarnations()).toEqual([[book, beforeEdit.get(book)!]]);
      await warm(); // Wrap the sweep cursor.
      await warm();
      const afterRepair = new Map(await incarnations());
      expect(afterRepair.size).toBe(2);
      expect(afterRepair.get(book)).toBe(beforeEdit.get(book));
      expect(afterRepair.get(lookahead)).not.toBe(beforeEdit.get(lookahead));
      expect((await readStored()).get(lookahead)?.summary.cover?.variants).toEqual([{ format: 'webp', width: 960 }]);
      expect((await variantSize(640, 960)).rowCount).toBe(1);

      const changedDuringRecovery = mounted!.stage(ranked);
      const beforeRecovery = await changedDuringRecovery.close();
      await expect(withBoundedReadOnlyTransaction(f.pool, deps.deadline, beforeRecovery)).rejects.toBeInstanceOf(
        BookCardPresentationStale,
      );
      await changedDuringRecovery.close.recover!();
      const beforeSecondVariant = await changedDuringRecovery.close();
      expect((await variantSize(960, 1440)).rowCount).toBe(1);
      await expect(withBoundedReadOnlyTransaction(f.pool, deps.deadline, beforeSecondVariant)).rejects.toMatchObject({
        code: 'search_restart_required',
      });
      expect(() => changedDuringRecovery.afterFinish(ranked)).toThrow(
        expect.objectContaining({ code: 'search_restart_required' }),
      );
      expect((await variantSize(640, 960)).rowCount).toBe(1);

      allowNativeListClose = false;
      const withoutNativeClose = mounted!.stage(ranked);
      await expect(withoutNativeClose.close.recover!()).rejects.toMatchObject({ code: 'search_restart_required' });
      expect(separateListReads).toBe(0);
      allowNativeListClose = true;

      const beforeSourceFence = await changedDuringRecovery.close();
      const fence = [tupleRoute(deps.routeKey, 'catalogue', lookahead), lookahead];
      await f.db.admin.query(
        `INSERT INTO content.source_fences(route,source,external_id,field_group,taken_down,security_revision,taken_down_at,takedown_id)
         VALUES($1,'catalogue',$2,'cover',true,1,now(),gen_random_uuid())`,
        fence,
      );
      await expect(withBoundedReadOnlyTransaction(f.pool, deps.deadline, beforeSourceFence)).rejects.toMatchObject({
        code: 'search_restart_required',
      });
      expect((await variantSize(320, 480)).rowCount).toBe(1);
      expect(await validateCards()).toBe(false);
      expect((await readSubjectSummaries(deps, [lookahead], options)).get(lookahead)?.cover).toBeNull();
      await f.db.admin.query(
        `UPDATE content.source_fences SET taken_down=false,security_revision=2,taken_down_at=NULL,takedown_id=NULL
         WHERE route=$1 AND source='catalogue' AND external_id=$2 AND field_group='cover'`,
        fence,
      );
      expect(await validateCards()).toBe(true);
      const stockPrefixStart = trace.records.length;
      await readSubjectSummaries(deps, [lookahead, book], options);
      const leanStart = trace.records.length;
      const prefix = await readBookPageSummaries(deps, [lookahead, book], { ...options, limit: 1 });
      expect(prefix.lookahead).toBe(book);
      expect(prefix.summaries.get(lookahead)).toEqual(stockSummaries.get(lookahead));
      expect(prefix.summaries.get(book)).toBeNull();
      const leanStatements = trace.records.slice(leanStart).map(({ statement }) => statement);
      expect(leanStatements).not.toContain(relatedStates['~standard'].query.text);
      expect(leanStatements).not.toContain(relatedStates.sql);
      expect(leanStatements).toContain(anonymousPermission['~standard'].query.text);
      expect(trace.records.slice(leanStart).filter(({ statement }) => statement.startsWith('BEGIN'))).toHaveLength(
        trace.records.slice(stockPrefixStart, leanStart).filter(({ statement }) => statement.startsWith('BEGIN'))
          .length - 1,
      );
      const editor = [routeOf(f.accounts.editor)!, f.accounts.editor];
      const fenceEditor = (fenced: boolean) =>
        f.db.admin.query('UPDATE access.account SET authn_fenced=$3 WHERE (route,account_id)=($1,$2)', [
          ...editor,
          fenced,
        ]);
      expect((await fenceEditor(true)).rowCount).toBe(1);
      expect(await shared.finish()).toBeNull();
      expect(await stock.finish()).toBeNull();
      expect(await validateCards()).toBe(false);
      await fenceEditor(false);
      expect(await shared.finish()).toEqual(await stock.finish());

      const rename = await f.call(
        'PATCH',
        `/v1/subjects/${author}/terms`,
        { labels: { en: 'Renamed public author' } },
        'editor',
        { 'if-match': '"1"' },
      );
      expect(rename.status).toBe(200);
      expect((await readSubjectSummaries(deps, [localized], options)).get(localized)).toEqual(
        bundle!.bundle.variants.en!.summary,
      );
      expect(await withBoundedReadOnlyTransaction(f.pool, deps.deadline, validateBundle)).toBe(false);
      const oldBook = { originals: [book], payload: storedByOriginal.get(book)!.list };
      const updatedLookahead = await prepareBookListPublication(deps, [lookahead], options, evidence);
      expect(updatedLookahead).toBeDefined();
      const currentLookahead = { originals: [lookahead], payload: updatedLookahead! };
      const checkList = async (...entries: [typeof oldBook, ...(typeof oldBook)[]]) => {
        const list = openPublishedBookListPage(deps, entries, options, evidence);
        expect(list).toBeDefined();
        expect([...list!.provisional.keys()]).toEqual(entries.flatMap((entry) => entry.originals));
        const close = await list!.prepare();
        return withBoundedReadOnlyTransaction(f.pool, deps.deadline, close);
      };
      expect(await checkList(currentLookahead)).toBe(true);
      expect(await checkList(oldBook)).toBe(false);
      expect(await checkList(currentLookahead, oldBook)).toBe(false);
      expect(await checkList(oldBook, currentLookahead)).toBe(false);
      const updatedBook = await prepareBookListPublication(deps, [book], options, evidence);
      expect(updatedBook).toBeDefined();
      const currentBook = { originals: [book], payload: updatedBook! };
      expect(await checkList(currentLookahead, currentBook)).toBe(true);

      await f.hide(author);
      expect(await shared.finish()).toBeNull();
      expect(await stock.finish()).toBeNull();
      expect(await validateCards()).toBe(false);
      expect(await checkList(currentLookahead, currentBook)).toBe(false);
      await f.hide(lookahead);
      const promoted = await readBookPageSummaries(deps, [lookahead, book], { ...options, limit: 1 });
      expect(promoted.lookahead).toBeUndefined();
      expect(promoted.summaries.get(lookahead)).toBeNull();
      expect(promoted.summaries.get(book)?.cover?.media).toBe(editionCover);

      const previousCover = await prepareBookCardPublication(deps, book, options, evidence);
      expect(previousCover?.summary.cover?.media).toBe(editionCover);
      const retained = openPublishedBookCards(deps, [book], options, evidence, new Map([[book, previousCover!]]));
      expect(retained).toBeDefined();
      const editionRevision = () =>
        f.db.admin.query(
          `SELECT r.revision, s.security_revision FROM semantic.subject s
         JOIN semantic.revision r USING (route, subject_id)
         WHERE (s.route,s.subject_id)=($1,$2) ORDER BY r.revision DESC LIMIT 1`,
          [routeOf(edition), edition],
        );
      const previousRevision = (await editionRevision()).rows;
      const replacement = await seedCover(edition, 'bf:Instance', 'preferred');
      expect((await editionRevision()).rows).toEqual(previousRevision);
      const currentCover = await retained!.prepare();
      expect(await withBoundedReadOnlyTransaction(f.pool, deps.deadline, currentCover)).toBe(false);
      expect((await readSubjectSummaries(deps, [book], options)).get(book)?.cover?.media).toBe(replacement);
      const stockEdition = await readBookPageSummaries(deps, [book], { ...options, limit: 1, retainClose: true });
      expect(stockEdition.summaries.get(book)?.cover?.media).toBe(replacement);
      const closeStockEdition = await stockEdition.prepareClose!();
      expect(await withBoundedReadOnlyTransaction(f.pool, deps.deadline, closeStockEdition)).toBe(true);
      await f.hide(edition);
      expect(await withBoundedReadOnlyTransaction(f.pool, deps.deadline, closeStockEdition)).toBe(false);
      const hiddenEdition = await readBookPageSummaries(deps, [book], { ...options, limit: 1 });
      expect(hiddenEdition.summaries.get(book)?.cover).toBeNull();
      const withdrawnLookahead = await mounted!.stage(ranked).close();
      await f.hide(book);
      await expect(withBoundedReadOnlyTransaction(f.pool, deps.deadline, withdrawnLookahead)).rejects.toMatchObject({
        code: 'search_restart_required',
      });
    } finally {
      await trace.close();
    }
  } finally {
    await f.close();
  }
}, 180_000);

test('native list header and Access observations stay page-bounded across 1, 8 and 100 homes', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const id = await f.create('schema:Book');
    const route = routeOf(id)!;
    const ids = [id, ...Array.from({ length: 99 }, (_, index) => newId((route + (index + 1) * 16) % 65536))];
    const trace = observeSql(f.pool);
    try {
      for (const width of [1, 8, 100]) {
        const start = trace.records.length;
        const page = await readListPresentationFacts(await f.deps(), ids.slice(0, width));
        expect(page.get(id)).toEqual({ id, facts: {} });
        expect([...page.values()].filter((value) => value === null)).toHaveLength(width - 1);
        const records = trace.records.slice(start);
        // Initially admit originals and collect terminal facts. Recheck both in a single final native page.
        expect(records.filter((row) => row.statement === headers.sql)).toHaveLength(3);
        expect(records.filter((row) => row.statement === floors.sql)).toHaveLength(3);
      }
      const deps = { ...(await f.deps()), coLocatedHomes: true as const };
      for (const width of [1, 8, 100]) {
        const openingStart = trace.records.length;
        const visit = await prepareListPresentationFacts(deps, ids.slice(0, width));
        const opening = trace.records.slice(openingStart);
        expect(opening.filter(({ statement }) => statement === openingFloors.sql)).toHaveLength(1);
        expect(opening.filter(({ statement }) => statement === floors.sql)).toHaveLength(0);
        const closingStart = trace.records.length;
        const page = await visit.finish();
        expect(page?.get(id)).toEqual({ id, facts: {} });
        expect([...page!.values()].filter((value) => value === null)).toHaveLength(width - 1);
        const closing = trace.records.slice(closingStart);
        expect(closing.filter(({ statement }) => statement === floors.sql)).toHaveLength(1);
        expect(closing.filter(({ statement }) => statement === openingFloors.sql)).toHaveLength(0);
      }
      const missingStart = trace.records.length;
      const missing = await prepareListPresentationFacts(deps, [ids[1]!]);
      expect(trace.records.slice(missingStart).filter(({ statement }) => statement === floors.sql)).toHaveLength(0);
      expect((await missing.finish())?.get(ids[1]!)).toBeNull();

      const visit = await prepareListPresentationFacts(deps, [id]);
      const first = await visit.finish();
      expect(first?.get(id)).toEqual({ id, facts: {} });
      first!.get(id)!.facts['test:caller'] = [];
      expect((await visit.finish())?.get(id)).toEqual({ id, facts: {} });
      const baseline = trace.hold({ statement: openingFloors.sql }, 'after');
      const read = readListPresentationFacts(deps, [id]);
      try {
        await Promise.race([
          baseline.entered,
          read.then(() => {
            throw new Error('Missing native revision baseline');
          }),
        ]);
        await f.db.admin.query(
          'UPDATE semantic.subject SET security_revision = security_revision + 1 WHERE route = $1 AND subject_id = $2',
          [route, id],
        );
      } finally {
        baseline.release();
      }
      await expect(read).rejects.toMatchObject({ code: 'semantic_not_ready' });
      expect(await visit.finish()).toBeNull();
    } finally {
      await trace.close();
    }
  } finally {
    await f.close();
  }
}, 180_000);

test('a cold list opening reads fresh floors and refuses reuse after a Definitions ABA', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const id = await f.create('schema:Book', { 'schema:wordCount': quantity('+123') });
    const release = structuredClone(bundledRelease);
    release.types['schema:Book']!.listPresentation = { imageAspect: 'portrait', keyFacts: ['schema:wordCount'] };
    const digest = await f.publish(release);
    expect(verifiedBaseRelease(digest)).toBeUndefined();
    const trace = observeSql(f.pool);
    try {
      const deps = { ...(await f.deps()), coLocatedHomes: true as const };
      const visit = await prepareListPresentationFacts(deps, [id]);
      expect(trace.records.filter(({ statement }) => statement === openingFloors.sql)).toHaveLength(1);
      expect(trace.records.filter(({ statement }) => statement === floors.sql)).toHaveLength(1);
      expect((await visit.finish())?.get(id)?.facts['schema:wordCount']).toEqual([
        { kind: 'quantity', amount: '123', unit: '1' },
      ]);
      await f.publish(bundledRelease);
      expect(await f.publish(release)).toBe(digest);
      expect(await visit.finish()).toBeNull();
    } finally {
      await trace.close();
    }
  } finally {
    await f.close();
  }
}, 180_000);

test('only current Type hints and the first three actual values are projected; old releases have no vertical fallback', async () => {
  const f = await createListPresentationFixture();
  try {
    const release = structuredClone(bundledRelease);
    release.types['schema:Book']!.listPresentation = {
      imageAspect: 'portrait',
      keyFacts: ['schema:author', 'schema:datePublished', 'schema:wordCount', 'schema:inLanguage'],
    };
    await f.publish(release);
    const authors = [];
    for (let i = 0; i < 4; i++) authors.push(await f.create('schema:Person', {}, { en: `Author ${i}` }));
    const id = await f.create('schema:Book', {
      'schema:author': authors,
      'schema:datePublished': date,
      'schema:wordCount': quantity('+123'),
      'schema:inLanguage': 'en',
    });
    const value = (await readListPresentationFacts(await f.deps(), [id])).get(id)!;
    expect(Object.keys(value.facts)).toEqual(release.types['schema:Book']!.listPresentation!.keyFacts);
    expect(value.facts['schema:author']).toHaveLength(3);
    expect(value.facts['schema:inLanguage']).toEqual([{ kind: 'code', value: 'en' }]);
    const old = structuredClone(release);
    for (const type of Object.values(old.types)) delete type.listPresentation;
    await f.publish(old);
    expect((await readListPresentationFacts(await f.deps(), [id])).get(id)).toEqual({ id, facts: {} });
  } finally {
    await f.close();
  }
}, 180_000);

test('native selected Global values replace creation facts while pending, private and retracted values stay absent', async () => {
  const f = await createListPresentationFixture();
  try {
    const id = await f.create('schema:Book', { 'schema:wordCount': quantity('+1') });
    const pending = await f.propose(id, 'schema:wordCount', quantity('+2'));
    expect((await readListPresentationFacts(await f.deps('editor'), [id])).get(id)?.facts['schema:wordCount']).toEqual([
      { kind: 'quantity', amount: '1', unit: '1' },
    ]);
    await f.adopt(id, 'schema:wordCount', [pending], 1);
    expect((await readListPresentationFacts(await f.deps(), [id])).get(id)?.facts['schema:wordCount']).toEqual([
      { kind: 'quantity', amount: '2', unit: '1' },
    ]);

    const release = structuredClone(bundledRelease);
    release.types['schema:Person']!.listPresentation = { imageAspect: 'portrait', keyFacts: ['rezics:penNameOf'] };
    await f.publish(release);
    await ensureAccountAgent(f.pool, { account: f.accounts.editor, kind: 'person', name: 'Private account name' });
    const holder = await f.create('schema:Person');
    const consent = await f.propose(holder, 'rezics:penNameOf', accountAgentId(f.accounts.editor), false);
    await f.drain();
    for (const persona of ['anonymous', 'editor'] as const)
      expect((await readListPresentationFacts(await f.deps(persona), [holder])).get(holder)).toEqual({
        id: holder,
        facts: {},
      });
    await f.checked('POST', `/v1/statements/${consent}/disclose`, {});
    await f.drain();
    expect(
      (await readListPresentationFacts(await f.deps(), [holder])).get(holder)?.facts['rezics:penNameOf'],
    ).toHaveLength(1);
    await f.checked('POST', `/v1/statements/${consent}/retract`, {});
    await f.drain();
    expect((await readListPresentationFacts(await f.deps(), [holder])).get(holder)).toEqual({ id: holder, facts: {} });
  } finally {
    await f.close();
  }
}, 180_000);

test('native related-item and exact source-tuple fences are reread without leaking IDs, labels or sibling values', async () => {
  const f = await createListPresentationFixture();
  try {
    const target = await f.create('schema:Person', {}, { en: 'Secret author' });
    const id = await f.create('schema:Book', { 'schema:author': target, 'schema:wordCount': quantity('+5') });
    expect((await readListPresentationFacts(await f.deps(), [id])).get(id)?.facts['schema:author']).toHaveLength(1);
    await f.hide(target);
    const concealed = (await readListPresentationFacts(await f.deps(), [id])).get(id)!;
    expect(concealed.facts['schema:author']).toBeUndefined();
    expect(JSON.stringify(concealed)).not.toContain(target);
    expect(JSON.stringify(concealed)).not.toContain('Secret author');
    expect(concealed.facts['schema:wordCount']).toHaveLength(1);
    const imported = await f.imported('schema:wordCount', quantity('+99'));
    expect(
      (await readListPresentationFacts(await f.deps(), [imported.id])).get(imported.id)?.facts['schema:wordCount'],
    ).toHaveLength(1);
    const visit = await prepareListPresentationFacts({ ...(await f.deps()), coLocatedHomes: true }, [imported.id]);
    expect((await visit.finish())?.get(imported.id)?.facts['schema:wordCount']).toHaveLength(1);
    await f.checked('POST', '/v1/sourceFences:takedown', {
      source: imported.source.source,
      externalId: imported.source.external_id,
      fieldGroup: 'facts',
      reason: 'Exact tuple withheld',
    });
    expect(await visit.finish()).toBeNull();
    const after = (await readListPresentationFacts(await f.deps(), [imported.id])).get(imported.id);
    expect(after).toEqual({ id: imported.id, facts: {} });
  } finally {
    await f.close();
  }
}, 180_000);

test('current account T removes consent disclosures but retains deidentified public contributions', async () => {
  const f = await createListPresentationFixture();
  try {
    const id = await f.create('schema:Book', { 'schema:wordCount': quantity('+7') });
    await ensureAccountAgent(f.pool, { account: f.accounts.editor, kind: 'person', name: 'Erased name' });
    const release = structuredClone(bundledRelease);
    release.types['schema:Person']!.listPresentation = { imageAspect: 'portrait', keyFacts: ['rezics:penNameOf'] };
    await f.publish(release);
    const holder = await f.create('schema:Person');
    const consent = await f.propose(holder, 'rezics:penNameOf', accountAgentId(f.accounts.editor), false);
    await f.checked('POST', `/v1/statements/${consent}/disclose`, {});
    await f.drain();
    expect(
      (await readListPresentationFacts(await f.deps(), [holder])).get(holder)?.facts['rezics:penNameOf'],
    ).toHaveLength(1);
    await f.erase();
    const values = await readListPresentationFacts(await f.deps(), [id, holder]);
    expect(values.get(id)?.facts['schema:wordCount']).toEqual([{ kind: 'quantity', amount: '7', unit: '1' }]);
    expect(values.get(holder)).toEqual({ id: holder, facts: {} });
    expect(JSON.stringify([...values])).not.toContain('Erased name');
  } finally {
    await f.close();
  }
}, 180_000);

test('native stale identity proof never becomes positive reuse and a hidden original remains concealed during admission', async () => {
  const f = await createListPresentationFixture();
  try {
    const first = await f.create('schema:Book', { 'schema:wordCount': quantity('+10') });
    const second = await f.create('schema:Book', { 'schema:wordCount': quantity('+20') });
    const [terminal, original] = [first, second].sort() as [string, string];
    const initial = await readListPresentationFacts(await f.deps(), [original, terminal]);
    expect(initial.get(original)?.id).toBe(original);
    expect(initial.get(terminal)?.id).toBe(terminal);
    const deps = await f.deps();
    const visit = await prepareListPresentationFacts({ ...deps, coLocatedHomes: true }, [original, terminal]);
    expect((await visit.finish())?.get(original)?.id).toBe(original);
    let preparations = 0;
    const access = deriveAccess(deps.access, {
      async prepare(actor, action, resource, context) {
        if (resource.id === original && ++preparations === 2) {
          const admitted = await f.checked('POST', '/v1/subjects:merge', { subjects: [original, terminal] });
          const jobId = admitted.operation.id as string;
          const row = (await f.pool.query(selectJobById.sql, [partitionOf(routeOf(jobId)!), jobId])).rows[0]!;
          const job = { jobId, epoch: BigInt(row.epoch) };
          let progress = await stepIdentityEpochAdmission(f.pool, job);
          for (let page = 1; page < 16 && progress.state === 'preparing'; page++)
            progress = await stepIdentityEpochAdmission(f.pool, job);
          expect(progress.state).toBe('pending');
        }
        return deps.access.prepare!(actor, action, resource, context);
      },
    });
    await expect(readListPresentationFacts({ ...deps, access }, [original])).rejects.toMatchObject({
      code: 'semantic_not_ready',
    });
    // The actual current store refuses an unpublished native mapping; no fixture manufactures its publication.
    await expect(readListPresentationFacts(await f.deps(), [original])).rejects.toMatchObject({
      code: 'semantic_not_ready',
    });
    expect(await visit.finish()).toBeNull();
    await f.hide(original);
    expect((await readListPresentationFacts(await f.deps(), [original])).get(original)).toBeNull();
    await expect(readListPresentationFacts(await f.deps(), [terminal])).rejects.toMatchObject({
      code: 'semantic_not_ready',
    });
  } finally {
    await f.close();
  }
}, 180_000);

test('overflow including duplicates, invalid controls and expired deadlines perform no native work', async () => {
  const f = await createListPresentationFixture();
  try {
    const id = await f.create('schema:Book');
    const deps = await f.deps();
    let native = 0;
    const acquire = () => {
      native++;
    };
    f.pool.on('acquire', acquire);
    try {
      await expect(readListPresentationFacts(deps, Array(101).fill(id))).rejects.toBeInstanceOf(RangeError);
      await expect(readListPresentationFacts({ ...deps, deadline: NaN }, [id])).rejects.toBeInstanceOf(TypeError);
      await expect(readListPresentationFacts({ ...deps, routeKey: new Uint8Array() }, [id])).rejects.toBeInstanceOf(
        TypeError,
      );
      await expect(readListPresentationFacts(deps, [id], { languages: [] })).rejects.toMatchObject({
        code: 'invalid_request',
      });
      let failure: unknown;
      try {
        await readListPresentationFacts({ ...deps, deadline: Date.now() - 1 }, [id]);
      } catch (error) {
        failure = error;
      }
      expect(classifyUnavailability(failure)).toBe('deadline');
      expect(native).toBe(0);
    } finally {
      f.pool.off('acquire', acquire);
    }
  } finally {
    await f.close();
  }
}, 180_000);

test('quantity cards preserve exact points and their native units', async () => {
  const f = await createListPresentationFixture();
  try {
    const release = structuredClone(bundledRelease);
    release.types['wd:Q95074']!.listPresentation = { imageAspect: 'portrait', keyFacts: ['schema:height'] };
    await f.publish(release);
    const unsafe = await f.create('schema:Book', { 'schema:wordCount': quantity('+9007199254740993') });
    const unit = 'http://www.wikidata.org/entity/Q11573';
    const rounded = await f.create('wd:Q95074', { 'schema:height': { amount: '+1.0000000000000001', unit } });
    const tiny = await f.create('wd:Q95074', { 'schema:height': { amount: '+0.0000001', unit } });
    const values = await readListPresentationFacts(await f.deps(), [unsafe, rounded, tiny]);
    expect(values.get(unsafe)).toEqual({
      id: unsafe,
      facts: { 'schema:wordCount': [{ kind: 'quantity', amount: '9007199254740993', unit: '1' }] },
    });
    expect(values.get(rounded)).toEqual({
      id: rounded,
      facts: { 'schema:height': [{ kind: 'quantity', amount: '1.0000000000000001', unit }] },
    });
    expect(values.get(tiny)).toEqual({
      id: tiny,
      facts: {
        'schema:height': [{ kind: 'quantity', amount: '0.0000001', unit }],
      },
    });
  } finally {
    await f.close();
  }
}, 180_000);

test('suspended and revoked native bearers fail authentication while a finite anonymous read completes', async () => {
  const f = await createListPresentationFixture();
  try {
    const id = await f.create('schema:Book', { 'schema:wordCount': quantity('+31') });
    for (const persona of ['suspended', 'revoked'] as const) {
      await expect(f.deps(persona)).rejects.toThrow();
      expect((await f.call('GET', `/v1/subjects/${id}`, undefined, persona)).status).toBe(401);
    }
    expect((await readListPresentationFacts(await f.deps(), [id])).get(id)?.facts['schema:wordCount']).toEqual([
      { kind: 'quantity', amount: '31', unit: '1' },
    ]);
  } finally {
    await f.close();
  }
}, 180_000);

test('a blocked native point read keeps deadline classification and releases its home for a finite retry', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const id = await f.create('schema:Book', { 'schema:wordCount': quantity('+19') });
    const deps = await f.deps();
    const locker = await f.db.admin.connect();
    let failure: unknown;
    try {
      await locker.query('BEGIN');
      await locker.query('LOCK TABLE semantic.subject IN ACCESS EXCLUSIVE MODE');
      try {
        await readListPresentationFacts({ ...deps, deadline: Date.now() + 100 }, [id]);
      } catch (error) {
        failure = error;
      }
    } finally {
      await locker.query('ROLLBACK');
      locker.release();
    }
    expect(classifyUnavailability(failure)).toBe('deadline');
    expect((await readListPresentationFacts(await f.deps(), [id])).get(id)?.facts['schema:wordCount']).toEqual([
      { kind: 'quantity', amount: '19', unit: '1' },
    ]);
    expect(f.maximumHeldBackends()).toBeLessThanOrEqual(1);
  } finally {
    await f.close();
  }
}, 180_000);

test('unchanged released mappings avoid a second mapping page and a changed home with equal evidence still succeeds', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const id = await f.create('schema:Book');
    const deps = { ...(await f.deps()), coLocatedHomes: true as const };
    const visit = await prepareListPresentationFacts(deps, [id]);
    const trace = observeSql(f.pool);
    try {
      expect((await visit.finish())?.get(id)?.id).toBe(id);
      expect(trace.records.filter((r) => r.statement === mappingPage.sql)).toHaveLength(0);
      const home = partitionOf(routeOf(id)!);
      await f.db.admin.query('SELECT semantic.bump_title_input_home_revision($1)', [home]);
      expect((await visit.finish())?.get(id)?.id).toBe(id);
      expect(trace.records.filter((r) => r.statement === mappingPage.sql)).toHaveLength(1);
      const updated = await f.db.admin.query(
        'UPDATE semantic.identity_epoch_group SET published_epoch=published_epoch+1 WHERE partition_no=$1 AND terminal=$2',
        [home, id],
      );
      expect(updated.rowCount).toBe(1);
      expect(await visit.finish()).toBeNull();
      expect(trace.records.filter((r) => r.statement === mappingPage.sql)).toHaveLength(2);
    } finally {
      await trace.close();
    }
  } finally {
    await f.close();
  }
}, 180_000);

test('label-only writes retain current relation prefixes while an outstanding relation edit requires the worker', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const author = await f.create('schema:Person', {}, { en: 'Actual author' });
    const populated = await f.create('schema:Book', { 'schema:author': author });
    const empty = await f.create('schema:Book');
    const ids = [populated, empty];
    const homes = ids.map((id) => partitionOf(routeOf(id)!));
    const checkpoint = async () =>
      (
        await f.db.admin.query(
          "SELECT partition_no, epoch, position FROM core.consumer_checkpoint WHERE consumer='semantic_links' AND partition_no=ANY($1::integer[]) ORDER BY partition_no",
          [homes],
        )
      ).rows;
    const current = async () => readListPresentationFacts({ ...(await f.deps()), coLocatedHomes: true }, ids);
    const before = await current();
    const original = await checkpoint();
    const expectedAuthor = [{ kind: 'item' as const, id: author, labels: { en: 'Actual author' } }];
    expect(before.get(populated)?.facts['schema:author']).toEqual(expectedAuthor);
    expect(before.get(empty)?.facts).toEqual({});
    for (const id of ids) {
      const response = await f.call(
        'PATCH',
        '/v1/subjects/' + id + '/terms',
        { labels: { en: 'Updated ' + id } },
        'editor',
        { 'if-match': '"1"' },
      );
      expect(response.status).toBe(200);
    }
    expect(await current()).toEqual(before);
    expect(await checkpoint()).toEqual(original);

    const candidate = await f.propose(empty, 'schema:author', author);
    await f.checked('POST', `/v1/subjects/${empty}/candidates/${candidate}:accept`, {
      context: GLOBAL_CONTEXT,
      expected_head: null,
    });
    const slot = relationSlotForApi(empty, 'schema:author', bundledRelease.properties['schema:author']?.relation, {
      target: author,
    });
    const prior = await latestAdoption(f.pool, empty, 'schema:author', GLOBAL_CONTEXT, slot);
    await f.checked('POST', '/v1/subjects/' + empty + ':adopt', {
      context: GLOBAL_CONTEXT,
      property: 'schema:author',
      target: author,
      expected_head: prior?.head ?? null,
      mode: 'replace',
      selection: [{ candidate, rank: 'normal' }],
    });
    await expect(current()).rejects.toMatchObject({ code: 'semantic_not_ready' });
    await f.drain();
    expect((await current()).get(empty)?.facts['schema:author']).toEqual(expectedAuthor);
  } finally {
    await f.close();
  }
}, 180_000);
