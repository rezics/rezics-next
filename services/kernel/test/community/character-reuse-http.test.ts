import { afterAll, expect, test } from 'bun:test';
import { slug } from '@rezics/definitions/slug';
import type { Publication, Realm } from '../../../../specs/community-driver.ts';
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
  correctCharacter,
  createCharacterWork,
  readCharacter,
} from './character-journey.ts';

afterAll(closeCommunityDrivers);

test('a visitor can read a cited Character before two independent Realms adopt it and after one withdraws', async () => {
  const driver = await createCommunityDriver();
  const { owner, subjectOwner } = await driver.provision();
  const { observer } = communityFixtureRuntime();
  const { characterId, workId, statementId } = await createCharacterWork(driver, subjectOwner);
  const subjectPath = `/v1/subjects/${characterId}`;
  const directoryPath = `${subjectPath}/community-realms`;
  const readDirectory = () =>
    characterRequest<{
      realms: { id: string; title: string; official: boolean; includeInFeed: boolean }[];
      next: string | null;
    }>(driver, { method: 'GET', path: directoryPath, actor: null });
  await driver.settle();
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
  console.info('character-reuse', JSON.stringify({ characterId, workId, url, statementId, citation }));
  const verifyWork = async () => {
    const links = await characterRequest<{ links: { subject: string }[] }>(driver, {
      actor: null,
      method: 'GET',
      path: `${subjectPath}/links?property=schema%3Acharacter&limit=2`,
    });
    expect(links.links.map((link) => link.subject)).toEqual([workId]);
  };
  await verifyWork();
  const realms: Realm[] = [];
  const sample = async () => {
    const expected = [...realms]
      .sort((a, b) => a.realmId.localeCompare(b.realmId))
      .map(({ realmId, title }) => ({
        id: realmId,
        title,
        official: false,
        includeInFeed: false,
      }));
    const samples: number[][] = [];
    for (let i = 0; i < 12; i++) {
      const offset = observer.records.length;
      const start = performance.now();
      const entry = await readCharacter(driver, characterId);
      const middle = performance.now();
      const boundary = observer.records.length;
      const directory = await readDirectory();
      const end = performance.now();
      samples.push([middle - start, boundary - offset, end - middle, observer.records.length - boundary]);
      expect(entry).toEqual(original);
      expect(directory).toEqual({ realms: expected, next: null });
    }
    console.info('character-reuse', JSON.stringify({ adoptionCount: realms.length, samples }));
  };
  await sample();
  const adopt = async (title: string) => {
    const { context } = await characterRequest<{ context: { id: string } }>(
      driver,
      {
        method: 'POST',
        actor: owner,
        path: '/v1/contexts',
        body: { labels: { en: title } },
      },
      201,
    );
    const { realm } = await characterRequest<{ realm: Realm }>(
      driver,
      {
        method: 'POST',
        actor: owner,
        path: '/v1/realms',
        body: { title, visibility: 'public', contextId: context.id },
      },
      201,
    );
    const { publication } = await characterRequest<{ publication: Publication }>(
      driver,
      {
        method: 'POST',
        actor: owner,
        path: `/v1/realms/${realm.realmId}/publications`,
        body: { subjectId: characterId },
      },
      201,
    );
    expect(publication).toMatchObject({ verdict: 'adopt', subjectId: characterId, realmId: realm.realmId });
    realms.push(realm);
    await driver.settle();
    await sample();
    await verifyWork();
    return { realm, publication };
  };
  const one = await adopt('Reading club');
  const two = await adopt('Character archive');
  const correction = await correctCharacter(driver, characterId, subjectOwner, subjectOwner);
  for (const context of [GLOBAL_CONTEXT, one.realm.contextId, two.realm.contextId]) {
    const after = await readCharacter(driver, characterId, null, context);
    expect(after.statements[aliasProperty]?.map(({ id }) => id)).toEqual([correction]);
  }
  await characterRequest(driver, {
    method: 'POST',
    actor: owner,
    path: `/v1/realms/${one.realm.realmId}/publications/${characterId}:withdraw`,
    ifMatch: JSON.stringify(one.publication.publicationId),
  });
  expect((await readDirectory()).realms.map(({ id }) => id)).toEqual([two.realm.realmId]);
  await verifyWork();
}, 180_000);
