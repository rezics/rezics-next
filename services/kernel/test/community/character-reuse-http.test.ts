import { afterAll, expect, test } from 'bun:test';
import { settleJourneyEffects } from '../performance/support/settle-journey-effects.ts';
import { slug } from '@rezics/definitions/slug';
import type { Account, Realm, ThreadPage } from '../../../../specs/community-driver.ts';
import type { Candidate, Subject } from '../../../../specs/semantic-driver.ts';
import readPublication from '../../src/community/publication-read.sql';
import readRealm from '../../src/community/realm-read.sql';
import { bootstrapProfile } from '../../src/presentation/profiles.ts';
import { platformProfile } from '../../src/presentation/setup.ts';
import { adoptCharacter, discussCharacter } from './character-realm.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import {
  closeCommunityDrivers,
  communityFixtureRuntime,
  createCommunityDriver,
  queryCommunityDatabase,
} from './community-driver.ts';
import {
  aliasProperty,
  characterRequest,
  proposeAlias,
  selectStatement,
  createCharacterWork,
  grantCharacterContribution,
  readCharacter,
} from './character-journey.ts';

afterAll(closeCommunityDrivers);

test('a visitor can read a cited Character before two independent Realms adopt it and after one withdraws', async () => {
  const driver = await createCommunityDriver();
  const { owner, subjectOwner, outsider } = await driver.provision();
  const { observer, system } = communityFixtureRuntime();
  await bootstrapProfile(system.database.pool, platformProfile());
  const { characterId, workId, statementId } = await createCharacterWork(driver, subjectOwner);
  const subjectPath = `/v1/subjects/${characterId}`;
  const directoryPath = `${subjectPath}/community-realms`;
  const readDirectory = (query = '', actor: Account | null = null) =>
    characterRequest<{
      realms: {
        id: string;
        title: string;
        visibility: Realm['visibility'];
        official: boolean;
        includeInFeed: boolean;
      }[];
      next: string | null;
    }>(driver, { method: 'GET', path: directoryPath + query, actor });
  await settleJourneyEffects();
  expect(await queryCommunityDatabase('SELECT realm_id FROM community.realm LIMIT 1')).toEqual([]);
  const original = await readCharacter(driver, characterId);
  expect(original).toMatchObject({
    id: characterId,
    type: 'wd:Q95074',
    context: GLOBAL_CONTEXT,
    labels: { en: 'Jia Baoyu', 'zh-Hant': '賈寶玉' },
  });
  const url = `/zh-Hant/subjects/${characterId}/${slug(original.labels['zh-Hant']!)}`;
  const citation = original.statements[aliasProperty]![0]!.references[0]!;
  expect(citation.parts[0]!.value.content).toContain('https://zh.wikisource.org/');
  console.info(
    'character-reuse',
    JSON.stringify({
      characterId,
      workId,
      url,
      statementId,
      citation,
      labels: original.labels,
      selected: original.statements[aliasProperty],
    }),
  );
  const verifyWork = async () => {
    const start = performance.now(),
      before = observer.records.length;
    const links = await characterRequest<{ links: { subject: string }[] }>(driver, {
      actor: null,
      method: 'GET',
      path: `${subjectPath}/links?property=schema%3Acharacter&limit=2`,
    });
    const found = performance.now(),
      middle = observer.records.length;
    expect(links.links.map((link) => link.subject)).toEqual([workId]);
    const work = await readCharacter(driver, links.links[0]!.subject);
    const opened = performance.now();
    expect(work.statements['schema:character']?.map(({ value }) => value.content)).toEqual([characterId]);
    console.info(
      'character-link',
      JSON.stringify({
        lookupMs: found - start,
        lookupSql: middle - before,
        openMs: opened - found,
        openSql: observer.records.length - middle,
      }),
    );
  };
  await verifyWork();
  const openPage = async () => {
    const page = await characterRequest<{ reads: Record<string, { body?: { subject?: Subject } }> }>(driver, {
      method: 'POST',
      actor: null,
      path: '/v1/pages:read',
      body: { target: { subject: characterId }, languages: ['zh-Hant'] },
    });
    const entry = Object.values(page.reads).find(({ body }) => body?.subject?.id === characterId);
    expect(entry?.body?.subject?.statements[aliasProperty]).toEqual(original.statements[aliasProperty]);
  };
  const realms: Realm[] = [];
  const sample = async () => {
    const expected = [...realms]
      .sort((a, b) => a.realmId.localeCompare(b.realmId))
      .map(({ realmId, title }) => ({
        id: realmId,
        title,
        visibility: 'public',
        official: false,
        includeInFeed: false,
      }));
    const samples: number[][] = [];
    const pageStatements: Record<string, number> = {};

    const offered = 12;
    let started = 0;
    try {
      while (started < offered) {
        started++;
        const offset = observer.records.length;
        const start = performance.now();
        const entry = await readCharacter(driver, characterId);
        const middle = performance.now();
        const boundary = observer.records.length;
        const directory = await readDirectory();
        const end = performance.now();
        expect(entry).toEqual(original);
        expect(directory).toEqual({ realms: expected, next: null });
        const directorySql = observer.records.slice(boundary);
        const headReads = directorySql.filter(({ statement }) => statement === readPublication['~standard'].query.text);
        const realmReads = directorySql.filter(({ statement }) => statement === readRealm['~standard'].query.text);
        expect(headReads).toHaveLength(realms.length);
        expect(realmReads).toHaveLength(2 * realms.length);
        const pageStart = performance.now();
        const pageOffset = observer.records.length;
        await openPage();
        samples.push([
          middle - start,
          boundary - offset,
          end - middle,
          directorySql.length,
          performance.now() - pageStart,
          observer.records.length - pageOffset,
        ]);
        // Keep source names only. Never record a statement's parameters, viewer or cursor.
        for (const { statement } of observer.records.slice(pageOffset)) {
          const source = /\/\*file='([^']+)'\*\//.exec(statement)?.[1];
          const name = source
            ? decodeURIComponent(source)
            : (/^\s*(begin|commit|rollback|set)\b/i.exec(statement)?.[1]?.toUpperCase() ?? 'inline');
          pageStatements[name] = (pageStatements[name] ?? 0) + 1;
        }
      }
    } finally {
      console.info(
        'character-reuse',
        JSON.stringify({
          adoptionCount: realms.length,
          offered,
          started,
          failed: started - samples.length,
          unissued: offered - started,
          samples,
          pageStatements,
        }),
      );
    }
  };
  await sample();
  const adopt = async (title: string) => {
    const { realm, publication } = await adoptCharacter(driver, owner, characterId, title);
    expect(publication).toMatchObject({ verdict: 'adopt', subjectId: characterId, realmId: realm.realmId });
    realms.push(realm);
    await settleJourneyEffects();
    await sample();
    await verifyWork();
    return { realm, publication };
  };
  const first = await adopt('Reading club');
  const second = await adopt('Character archive');
  // Pause the first visible publication inside the directory snapshot to test both final checks.
  const [one, two] = first.realm.realmId < second.realm.realmId ? [first, second] : [second, first];
  const firstPage = await readDirectory('?limit=1');
  expect(firstPage.realms.map(({ id }) => id)).toEqual([one.realm.realmId]);
  expect(firstPage.next).toBeString();
  const continuation = `?limit=1&cursor=${encodeURIComponent(firstPage.next!)}`;
  const lastPage = await readDirectory(continuation);
  expect(lastPage.realms.map(({ id }) => id)).toEqual([two.realm.realmId]);
  expect(lastPage.next).toBeNull();
  await characterRequest(driver, { method: 'GET', actor: outsider, path: directoryPath + continuation }, 400);

  const changeDuringAdmission = async (mutation: () => Promise<void>) => {
    const hold = observer.hold({ statement: readPublication['~standard'].query.text }, 'after');
    const inFlight = readDirectory('?limit=1');
    try {
      await Promise.race([
        hold.entered,
        inFlight.then(() => {
          throw new Error('Directory released before checking publication');
        }),
      ]);
      await mutation();
    } finally {
      hold.release();
    }
    expect((await inFlight).realms.map(({ id }) => id)).toEqual([two.realm.realmId]);
  };
  const patch = async (visibility: Realm['visibility'], title: string) => {
    const { realm } = await characterRequest<{ realm: Realm }>(driver, {
      actor: owner,
      method: 'PATCH',
      path: `/v1/realms/${one.realm.realmId}`,
      body: { visibility, title },
      ifMatch: JSON.stringify(one.realm.headRevisionId),
    });
    one.realm = realm;
  };
  const publicTitle = one.realm.title;
  await changeDuringAdmission(() => patch('protected', 'Members only'));
  expect((await readDirectory('', outsider)).realms.map(({ id }) => id)).toEqual([two.realm.realmId]);
  expect((await readDirectory('', owner)).realms[0]).toMatchObject({
    id: one.realm.realmId,
    title: 'Members only',
    visibility: 'protected',
  });
  await patch('public', publicTitle);
  expect((await readDirectory()).realms[0]).toMatchObject({ id: one.realm.realmId, title: publicTitle });
  const { discussion, privateDiscussion } = await discussCharacter(driver, owner, characterId, one.realm);
  const publicDiscussions = async () => {
    for (const actor of [null, outsider]) {
      const page = await characterRequest<ThreadPage>(driver, {
        actor,
        method: 'GET',
        path: `${subjectPath}/threads?place=${one.realm.realmId}&kind=discussion`,
      });
      expect(page.threads.map(({ id }) => id)).toEqual([discussion.id]);
      expect(JSON.stringify(page)).not.toContain(privateDiscussion.title);
      await characterRequest(driver, { actor, method: 'GET', path: `/v1/threads/${privateDiscussion.id}` }, 404);
    }
  };
  await publicDiscussions();
  const visibleAlias = async (context: string, expected: string) => {
    for (const [actor, language] of [
      [null, 'zh-Hant'],
      [owner, 'en'],
    ] as const) {
      const current = await readCharacter(driver, characterId, actor, context, language);
      const assertions = current.statements[aliasProperty]!;
      expect(assertions.map(({ id }) => id)).toEqual([expected]);
      expect(assertions[0]!.references).toEqual([citation]);
      expect(current.id).toBe(characterId);
      expect(JSON.stringify(current)).not.toContain(privateDiscussion.title);
    }
  };
  await visibleAlias(one.realm.contextId, statementId);
  await visibleAlias(two.realm.contextId, statementId);
  await selectStatement(driver, characterId, owner, two.realm.contextId, statementId);
  await settleJourneyEffects();
  const footprint = async () =>
    (
      await queryCommunityDatabase<{
        character: number;
        work: number;
        publications: number;
        events: number;
      }>(
        `SELECT (SELECT count(*)::int FROM semantic.revision WHERE subject_id=$1::uuid) AS character,
             (SELECT count(*)::int FROM semantic.revision WHERE subject_id=$2::uuid) AS work,
             (SELECT count(*)::int FROM community.publication WHERE subject_id=$1::uuid) AS publications,
             (SELECT count(*)::int FROM core.outbox WHERE subject=$1::text) AS events`,
        [characterId, workId],
      )
    )[0]!;
  await grantCharacterContribution(driver, subjectOwner, owner);
  await settleJourneyEffects();
  const before = await footprint();
  const measured = async <T>(operation: () => Promise<T>) => {
    const offset = observer.records.length;
    const start = performance.now();
    const result = await operation();
    return { result, ms: performance.now() - start, sql: observer.records.length - offset };
  };
  const proposal = await measured(() => proposeAlias(driver, characterId, owner));
  const { candidate, revision } = proposal.result;
  const explain = () =>
    characterRequest(driver, {
      actor: owner,
      method: 'GET',
      path: `${subjectPath}/revisions/${revision}`,
    });
  const proposedReading = await measured(explain);
  expect(proposedReading.result).toMatchObject({
    revision: { kind: 'propose', revision },
    change: { candidate, reading: { selected: false, decision: null, rank: null } },
  });
  await visibleAlias(GLOBAL_CONTEXT, statementId);
  await characterRequest(
    driver,
    {
      actor: owner,
      method: 'POST',
      path: `${subjectPath}/candidates/${candidate}:accept`,
      body: { context: GLOBAL_CONTEXT, expected_head: null },
    },
    403,
  );
  const correction = await measured(() =>
    selectStatement(driver, characterId, subjectOwner, GLOBAL_CONTEXT, candidate),
  );
  const acceptedAt = performance.now();
  const [globalRead, inherited, local] = await Promise.all(
    [GLOBAL_CONTEXT, one.realm.contextId, two.realm.contextId].map(async (context) => {
      const page = await readCharacter(driver, characterId, null, context);
      expect(page.statements[aliasProperty]!.map(({ id }) => id)).toEqual([
        context === two.realm.contextId ? statementId : candidate,
      ]);
      return performance.now() - acceptedAt;
    }),
  );
  const drain = await measured(() => settleJourneyEffects());
  const after = await footprint();
  expect(after).toMatchObject({
    character: before.character + 3,
    work: before.work,
    publications: before.publications,
  });
  console.info(
    'character-correction',
    JSON.stringify({
      proposal,
      correction,
      firstReadAfterAckMs: { globalRead, inherited, local },
      drain,
      before,
      after,
    }),
  );
  const currentReading = await measured(explain);
  console.info(
    'character-history',
    JSON.stringify({
      before: { ms: proposedReading.ms, sql: proposedReading.sql },
      after: { ms: currentReading.ms, sql: currentReading.sql },
    }),
  );
  expect(currentReading.result).toMatchObject({
    change: { candidate, reading: { selected: true, decision: { verdict: 'accept' }, rank: 'preferred' } },
  });
  const history = await characterRequest<{ candidates: Candidate[] }>(driver, {
    actor: null,
    method: 'GET',
    path: `${subjectPath}/candidates?context=${GLOBAL_CONTEXT}&property=${encodeURIComponent(aliasProperty)}`,
  });
  expect(history.candidates.find(({ id }) => id === statementId)?.statement.references).toEqual([citation]);
  const stale = await characterRequest<{ code: string }>(
    driver,
    {
      actor: subjectOwner,
      method: 'POST',
      path: `${subjectPath}:adopt`,
      body: {
        context: GLOBAL_CONTEXT,
        property: aliasProperty,
        mode: 'replace',
        selection: [{ candidate: statementId, rank: 'preferred' }],
        expected_head: null,
      },
    },
    409,
  );
  expect(stale.code).toBe('stale_editorial_head');
  await visibleAlias(GLOBAL_CONTEXT, candidate);
  await visibleAlias(one.realm.contextId, candidate);
  await visibleAlias(two.realm.contextId, statementId);
  const selectedPage = async (realm: Realm, expected: string, adopted: boolean, actor: Account | null = null) => {
    const offset = observer.records.length;
    const { result, ms, sql } = await measured(() =>
      characterRequest<{
        context: unknown;
        reads: Record<string, { status: number; body?: { subject?: Subject } }>;
      }>(driver, {
        method: 'POST',
        actor,
        path: '/v1/pages:read',
        body: { target: { subject: characterId, realm: realm.realmId }, languages: ['zh-Hant'] },
      }),
    );
    // Selection and closing authority must each observe a fresh Context home.
    // The scoped Subject GETs have separate observations of their current custodian.
    const points = observer.records
      .slice(offset)
      .filter(
        ({ statement }) => statement.includes('home."partitionNo"') && statement.includes('FROM semantic.context'),
      );
    expect(points).toHaveLength(adopted ? 4 : 2);
    expect(points.filter(({ statement }) => statement.includes('access.resource_role_grant'))).toHaveLength(
      adopted ? 2 : 0,
    );
    const context = adopted ? realm.contextId : GLOBAL_CONTEXT;
    const population = adopted ? { kind: 'realm', id: realm.realmId, title: realm.title } : { kind: 'global' };
    expect(result.context).toEqual({ id: context, population });
    const entry = Object.values(result.reads).find(
      ({ status, body }) => status === 200 && body?.subject?.id === characterId,
    )?.body?.subject;
    expect(entry?.context).toBe(context);
    expect(entry?.statements[aliasProperty]?.map(({ id }) => id)).toEqual([expected]);
    expect(entry?.statements[aliasProperty]?.[0]?.references).toEqual([citation]);
    const wire = JSON.stringify(result);
    expect(wire).not.toContain(privateDiscussion.title);
    if (!adopted)
      for (const hidden of [realm.realmId, realm.title, realm.contextId]) expect(wire).not.toContain(hidden);
    console.info('character-selected', JSON.stringify({ adopted, pinned: expected === statementId, ms, sql }));
  };
  await selectedPage(one.realm, candidate, true);
  await selectedPage(two.realm, statementId, true);
  await selectedPage(one.realm, candidate, true, outsider);
  await selectedPage(two.realm, statementId, true, outsider);
  const shelf = async (realm: Realm) => {
    const { items } = await characterRequest<{ items: { summary: { id: string } }[] }>(driver, {
      actor: null,
      method: 'GET',
      path: `/v1/realms/${realm.realmId}/publicationShelf?languages=en&category=characters`,
    });
    return items.map(({ summary }) => summary.id);
  };
  expect(await shelf(one.realm)).toEqual([characterId]);
  expect(await shelf(two.realm)).toEqual([characterId]);
  await changeDuringAdmission(async () => {
    await characterRequest(driver, {
      method: 'POST',
      actor: owner,
      path: `/v1/realms/${one.realm.realmId}/publications/${characterId}:withdraw`,
      ifMatch: JSON.stringify(one.publication.publicationId),
    });
  });
  expect((await readDirectory()).realms.map(({ id }) => id)).toEqual([two.realm.realmId]);
  await characterRequest(
    driver,
    { actor: null, method: 'GET', path: `/v1/realms/${one.realm.realmId}/publications/${characterId}` },
    404,
  );
  expect(await shelf(one.realm)).toEqual([]);
  await selectedPage(one.realm, candidate, false);
  await selectedPage(two.realm, statementId, true);
  expect(await shelf(two.realm)).toEqual([characterId]);
  await visibleAlias(GLOBAL_CONTEXT, candidate);
  await visibleAlias(two.realm.contextId, statementId);
  await verifyWork();
}, 180_000);
