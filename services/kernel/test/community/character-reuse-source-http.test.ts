import { afterAll, expect, test } from 'bun:test';
import type { Command, Realm } from '../../../../specs/community-driver.ts';
import type { Subject } from '../../../../specs/semantic-driver.ts';
import { settleJourneyEffects } from '../performance/support/settle-journey-effects.ts';
import { bootstrapProfile } from '../../src/presentation/profiles.ts';
import { platformProfile } from '../../src/presentation/setup.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { cited, metadataPath, source } from '../semantic/support/source-record-attribution.ts';
import {
  aliasProperty,
  characterRequest,
  createCharacterWork,
  readCharacter,
  selectStatement,
} from './character-journey.ts';
import { adoptCharacter, publishCharacter } from './character-realm.ts';
import { closeCommunityDrivers, communityFixtureRuntime, createCommunityDriver, worker } from './community-driver.ts';

afterAll(closeCommunityDrivers);

test('withdrawing cited support hides that evidence in all readings without changing either Realm adoption', async () => {
  const driver = await createCommunityDriver();
  const { owner, subjectOwner, outsider } = await driver.provision();
  const { system } = communityFixtureRuntime();
  await bootstrapProfile(system.database.pool, platformProfile());
  const { characterId, statementId } = await createCharacterWork(driver, subjectOwner);
  const subjectPath = `/v1/subjects/${characterId}`;
  const origin = source();
  const metadata = {
    name: 'Reading club concordance',
    url: 'https://example.test/concordance',
    attribution: 'Concordance editors',
  };
  const property = 'schema:url';
  const evidence = 'https://example.test/baoyu';
  await characterRequest(
    driver,
    {
      actor: subjectOwner,
      method: 'POST',
      path: metadataPath,
      body: { source: origin.source, external_id: origin.external_id, metadata, expected_metadata_revision: null },
    },
    201,
  );
  const { results } = await characterRequest<{
    results: { status: number; value: { candidate: string; revision: number } }[];
  }>(driver, {
    actor: subjectOwner,
    method: 'POST',
    path: '/v1/subjects:batchWrite',
    body: {
      commands: [
        {
          op: 'propose',
          key: crypto.randomUUID(),
          subject: characterId,
          source: origin,
          statement: cited(property, evidence),
        },
      ],
    },
  });
  expect(results).toMatchObject([{ status: 201 }]);
  const { candidate, revision } = results[0]!.value;
  expect(await readCharacter(driver, characterId)).toMatchObject({ sourceRecords: [] });
  await selectStatement(driver, characterId, subjectOwner, GLOBAL_CONTEXT, candidate, property);
  // The encyclopedia entry is already usable when the organizer founds a community without a catalogue.
  const { realm: club } = await characterRequest<{ realm: Omit<Realm, 'contextId'> & { contextId: null } }>(
    driver,
    { actor: owner, method: 'POST', path: '/v1/realms', body: { title: 'Reading club', visibility: 'public' } },
    201,
  );
  expect(club.contextId).toBeNull();
  const path = `/v1/realms/${club.realmId}`;
  await characterRequest(
    driver,
    { actor: owner, method: 'POST', path: path + '/publications', body: { subjectId: characterId } },
    403,
  );
  const { context } = await characterRequest<{ context: { id: string } }>(
    driver,
    { actor: owner, method: 'POST', path: '/v1/contexts', body: { labels: { en: club.title } } },
    201,
  );
  const configure: Command = {
    actor: owner,
    method: 'PATCH',
    path,
    body: { contextId: context.id },
    key: JSON.stringify(crypto.randomUUID()),
    ifMatch: JSON.stringify(club.headRevisionId),
  };
  const configured = await characterRequest<{ realm: Realm }>(driver, configure);
  expect(configured.realm).toMatchObject({
    realmId: club.realmId,
    contextId: context.id,
    predecessor: club.headRevisionId,
  });
  expect(await characterRequest(driver, configure)).toEqual(configured);
  const first = await publishCharacter(driver, owner, characterId, configured.realm);
  const second = await adoptCharacter(driver, owner, characterId, 'Character archive');
  await selectStatement(driver, characterId, owner, second.realm.contextId, candidate, property);
  await settleJourneyEffects();
  const read = async (withdrawn: boolean) => {
    const checkEvidence = (dto: unknown) => {
      const wire = JSON.stringify(dto);
      if (!withdrawn) {
        expect(wire).toContain(evidence);
        return;
      }
      for (const secret of [evidence, metadata.attribution, metadata.url, 'https://example.test/evidence']) {
        expect(wire).not.toContain(secret);
      }
    };
    for (const actor of [null, outsider]) {
      const explanation = await characterRequest(
        driver,
        {
          actor,
          method: 'GET',
          path: `${subjectPath}/revisions/${revision}`,
        },
        withdrawn ? 404 : 200,
      );
      if (!withdrawn) expect(explanation).toMatchObject({ change: { candidate, reading: { selected: true } } });
      else checkEvidence(explanation);
      for (const realm of [undefined, first.realm, second.realm]) {
        const page = await characterRequest<{
          context?: { id: string };
          reads: Record<string, { status: number; body?: { subject?: Subject } }>;
        }>(driver, {
          actor,
          method: 'POST',
          path: '/v1/pages:read',
          body: { target: { subject: characterId, ...(realm && { realm: realm.realmId }) }, languages: ['zh-Hant'] },
        });
        if (realm) expect(page.context?.id).toBe(realm.contextId);
        const entry = Object.values(page.reads).find(
          ({ status, body }) => status === 200 && body?.subject?.id === characterId,
        )?.body?.subject;
        expect(entry?.context).toBe(realm?.contextId ?? GLOBAL_CONTEXT);
        expect(entry?.statements[aliasProperty]?.map(({ id }) => id)).toEqual([statementId]);
        checkEvidence(page);
      }
      for (const context of [GLOBAL_CONTEXT, first.realm.contextId, second.realm.contextId]) {
        const current = await readCharacter(driver, characterId, actor, context);
        expect(current.statements[aliasProperty]![0]!.id).toBe(statementId);
        expect(current).toMatchObject({ sourceRecords: withdrawn ? [] : [metadata] });
        const candidates = await characterRequest(driver, {
          actor,
          method: 'GET',
          path: `${subjectPath}/candidates?context=${context}&property=${encodeURIComponent(property)}`,
        });
        checkEvidence(current);
        checkEvidence(candidates);
      }
    }
    const { realms } = await characterRequest<{ realms: { id: string }[] }>(driver, {
      actor: null,
      method: 'GET',
      path: `${subjectPath}/community-realms`,
    });
    expect(realms.map(({ id }) => id).sort()).toEqual([first.realm.realmId, second.realm.realmId].sort());
  };
  await read(false);
  const credential = await system.auth.issue({
    accountId: subjectOwner.id,
    clientId: system.auth.websiteClient.id,
    scopes: ['source_fence:takedown'],
  });
  // The first reads after durable acknowledgment must not require a projection refresh.
  await worker.stop();
  await characterRequest(driver, {
    actor: { id: subjectOwner.id, bearer: credential.bearer },
    method: 'POST',
    path: '/v1/sourceFences:takedown',
    body: {
      source: origin.source,
      externalId: origin.external_id,
      fieldGroup: origin.field_group,
      reason: 'Withdraw exact imported support',
    },
  });
  await read(true);
}, 180_000);
