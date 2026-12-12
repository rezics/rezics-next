import { afterAll, expect, test } from 'bun:test';
import type { Account } from '../../../../specs/community-driver.ts';
import readPending from '../../src/semantic/merge-read-projection-pending.sql';
import readIdentities from '../../src/semantic/read-related-identities.sql';
import readLabels from '../../src/semantic/read-related.sql';
import readRelated from '../../src/semantic/read-subject-related-states.sql';
import { bootstrapProfile } from '../../src/presentation/profiles.ts';
import { platformProfile } from '../../src/presentation/setup.ts';
import { settleJourneyEffects } from '../performance/support/settle-journey-effects.ts';
import { closeCommunityDrivers, communityFixtureRuntime, createCommunityDriver, worker } from './community-driver.ts';
import { characterRequest, createCharacterWork } from './character-journey.ts';

afterAll(closeCommunityDrivers);

type Credits = {
  links: { subject: string; label: string; assertion: { value: { content: string } } }[];
  next: string | null;
};

test('readers browse a Character’s linked works in both directions and immediately lose a withdrawn credit', async () => {
  const driver = await createCommunityDriver();
  const { system, observer } = communityFixtureRuntime();
  const { subjectOwner, outsider } = await driver.provision();
  await bootstrapProfile(system.database.pool, platformProfile());
  const { characterId, workId } = await createCharacterWork(driver, subjectOwner);
  const path = (id: string) => `/v1/subjects/${id}`;
  const ids = [workId];
  const title = (n: number, language: string) => (language === 'en' ? `Commentary ${n}` : `評點本 ${n}`);
  const browse = async (actor: Account | null, language: string, expected: string[], withdrawn?: string) => {
    const credits = await characterRequest<Credits>(driver, {
      actor,
      method: 'GET',
      path: `${path(characterId)}/links?property=schema%3Acharacter&language=${language}&limit=20`,
    });
    expect(credits.next).toBeNull();
    expect(credits.links.map(({ subject }) => subject).sort()).toEqual([...expected].sort());
    for (const link of credits.links) {
      expect(link.assertion.value.content).toBe(characterId);
      if (link.subject !== workId) expect(link.label).toBe(title(ids.indexOf(link.subject), language));
    }
    if (withdrawn) {
      expect(JSON.stringify(credits)).not.toContain(withdrawn);
      expect(JSON.stringify(credits)).not.toContain(title(ids.indexOf(withdrawn), language));
    }
    return credits;
  };
  const open = async (actor: Account | null, language: string) => {
    const page = await characterRequest<{
      reads: Record<string, { status: number; body?: { subject?: { id: string }; links?: Credits['links'] } }>;
    }>(driver, {
      actor,
      method: 'POST',
      path: '/v1/pages:read',
      body: { target: { subject: characterId }, languages: [language] },
    });
    expect(
      Object.values(page.reads).some(({ status, body }) => status === 200 && body?.subject?.id === characterId),
    ).toBeTrue();
    return page;
  };
  const compareAppearances = (page: Awaited<ReturnType<typeof open>>, direct: Credits) => {
    // A missing or withheld descriptor must not satisfy the withdrawal assertions by omission.
    const appearances = Object.values(page.reads).find(
      ({ status, body }) => status === 200 && body?.links?.some((link) => link.subject === workId),
    );
    const selection = ({ subject, label, assertion }: Credits['links'][number]) => ({ subject, label, assertion });
    expect(appearances?.body?.links?.map(selection)).toEqual(direct.links.map(selection));
  };
  const visit = async () => {
    await settleJourneyEffects();
    for (const [actor, language] of [
      [null, 'zh-Hant'],
      [outsider, 'en'],
    ] as const) {
      const offered = 12;
      let started = 0;
      const samples: number[][] = [];
      try {
        while (started < offered) {
          started++;
          const offset = observer.records.length;
          const start = performance.now();
          const credits = await browse(actor, language, ids);
          const linked = performance.now(),
            pageOffset = observer.records.length;
          const overview = await open(actor, language);
          const end = performance.now();
          compareAppearances(overview, credits);
          const statements = observer.records.slice(offset, pageOffset);
          samples.push([
            linked - start,
            pageOffset - offset,
            end - linked,
            observer.records.length - pageOffset,
            statements.filter(({ statement }) => statement === readRelated.sql).length,
            statements.filter(({ statement }) => statement === readPending['~standard'].query.text).length,
            statements.filter(({ statement }) => statement === readIdentities.sql).length,
            statements.filter(({ statement }) => statement === readLabels.sql).length,
          ]);
        }
      } finally {
        console.info(
          'character-credits',
          JSON.stringify({
            count: ids.length,
            reader: actor ? 'account' : 'guest',
            language,
            offered,
            started,
            failed: started - samples.length,
            unissued: offered - started,
            samples,
          }),
        );
      }
      // One related visibility batch and one pending-merge probe even
      // when each work belongs to a different partition.
      for (const sample of samples) expect(sample.slice(4)).toEqual([1, 1, 1, 0]);
    }
  };
  await visit();
  for (let n = 1; n < 8; n++) {
    const { subject } = await characterRequest<{ subject: { id: string } }>(
      driver,
      {
        actor: subjectOwner,
        method: 'POST',
        path: '/v1/subjects',
        body: {
          type: 'schema:Book',
          labels: { en: title(n, 'en'), 'zh-Hant': title(n, 'zh-Hant') },
          statements: {
            'schema:character': [
              { property: { id: 'schema:character' }, value: { type: 'value', content: characterId } },
            ],
          },
        },
      },
      201,
    );
    ids.push(subject.id);
  }
  await visit();
  const withdrawn = ids[3]!;
  for (const actor of [null, outsider]) {
    const { relations } = await characterRequest<{ relations: { target: string }[] }>(driver, {
      actor,
      method: 'GET',
      path: `${path(withdrawn)}/relations?property=schema%3Acharacter`,
    });
    expect(relations.map(({ target }) => target)).toEqual([characterId]);
  }
  // Keep the link projection stale throughout the removal and the next visit.
  await worker.stop();
  await characterRequest(driver, {
    actor: subjectOwner,
    method: 'POST',
    path: `${path(withdrawn)}:takedown`,
    body: { notice: { complaint: 'Withdrawn Character credit', received_at: new Date().toISOString() } },
  });
  for (const [actor, language] of [
    [null, 'zh-Hant'],
    [outsider, 'en'],
  ] as const) {
    const overview = await open(actor, language);
    const wire = JSON.stringify(overview);
    expect(wire).not.toContain(withdrawn);
    expect(wire).not.toContain(title(3, language));
    const credits = await browse(
      actor,
      language,
      ids.filter((id) => id !== withdrawn),
      withdrawn,
    );
    compareAppearances(overview, credits);
    await characterRequest(driver, { actor, method: 'GET', path: path(withdrawn) }, 404);
  }
}, 180_000);
