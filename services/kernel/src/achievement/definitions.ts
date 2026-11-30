import type { Pool } from 'pg';
import {
  ACHIEVEMENT_PAGE_SIZE,
  ACHIEVEMENT_SOURCES,
  AchievementConflict,
  AchievementNotFound,
  MAX_ACTIVE_ACHIEVEMENTS,
  requiredContributions,
  type AchievementAuthorization,
  type AchievementDefinition,
  type AchievementRequirement,
  type AchievementUnlock,
} from './contract.ts';
import { achievementTransaction, readAchievementSnapshot } from './transaction.ts';
import writeLock from './program-write-lock.sql';
import definitionRead from './definition-read.sql';
import draft from './definition-draft.sql';
import active from './definition-active.sql';
import latestEffective from './definition-latest-effective.sql';
import setState from './definition-set-state.sql';
import page from './definition-page.sql';
import evidencePrefix from './evidence-prefix.sql';

export async function createAchievementDraft(
  pool: Pool,
  definition: AchievementDefinition,
  authorize?: AchievementAuthorization,
  deadline?: number,
): Promise<void> {
  await achievementTransaction(
    pool,
    async (client) => {
      await draft.run(client, {
        key: definition.key,
        version: definition.version,
        title: definition.title,
        description: definition.description,
        hidden: definition.hidden,
        profile_eligible: definition.profileEligible,
        inbox_eligible: definition.inboxEligible,
        approved_posts: definition.approvedPosts,
        adopted_corrections: definition.adoptedCorrections,
      });
      const stored = await definitionRead.run(client, { key: definition.key, version: definition.version });
      await authorize?.(client);
      const fields = Object.keys(definition) as (keyof AchievementDefinition)[];
      if (!stored || fields.some((field) => stored[field] !== definition[field])) {
        throw new AchievementConflict('This definition version is immutable');
      }
    },
    deadline,
  );
}

export async function publishAchievementDefinition(
  pool: Pool,
  version: AchievementUnlock,
  authorize?: AchievementAuthorization,
  deadline?: number,
): Promise<void> {
  await achievementTransaction(
    pool,
    async (client) => {
      await writeLock.run(client, {});
      await authorize?.(client);
      const target = await definitionRead.run(client, version);
      if (!target) throw new AchievementNotFound('Definition version not found');
      if (target.state === 'published') return;
      const latest = await latestEffective.run(client, { key: version.key });
      if (target.state !== 'draft' || (latest && latest.version >= version.version)) {
        throw new AchievementConflict('Publish a new definition version');
      }
      const published = await active.run(client, {});
      const previous = published.find((definition) => definition.key === version.key);
      if (previous) await setState.run(client, { ...previous, state: 'retired' });
      else if (published.length >= MAX_ACTIVE_ACHIEVEMENTS)
        throw new AchievementConflict('Published definition limit reached');
      await setState.run(client, { ...version, state: 'published' });
    },
    deadline,
  );
}

export async function retireAchievementDefinition(
  pool: Pool,
  version: AchievementUnlock,
  authorize?: AchievementAuthorization,
  deadline?: number,
): Promise<void> {
  await achievementTransaction(
    pool,
    async (client) => {
      await writeLock.run(client, {});
      await authorize?.(client);
      const target = await definitionRead.run(client, version);
      if (!target) throw new AchievementNotFound('Definition version not found');
      if (target.state === 'retired') return;
      if (target.state !== 'published') throw new AchievementConflict('Publish the definition before retiring it');
      await setState.run(client, { ...version, state: 'retired' });
    },
    deadline,
  );
}

export async function compareAchievementDefinitions(
  pool: Pool,
  { key, fromVersion, toVersion }: { key: string; fromVersion: number; toVersion: number },
  deadline?: number,
) {
  return readAchievementSnapshot(
    pool,
    async (client) => {
      const from = await definitionRead.run(client, { key, version: fromVersion });
      const to = await definitionRead.run(client, { key, version: toVersion });
      return from && to ? { from, to } : null;
    },
    deadline,
  );
}

export async function previewAchievementDefinition(
  pool: Pool,
  { accountId, ...version }: AchievementUnlock & { accountId: string },
  deadline?: number,
): Promise<AchievementRequirement[]> {
  return readAchievementSnapshot(
    pool,
    async (client) => {
      const target = await definitionRead.run(client, version);
      if (!target) throw new AchievementNotFound('Definition version not found');
      const requirements: AchievementRequirement[] = [];
      for (const source of ACHIEVEMENT_SOURCES) {
        const required = requiredContributions(target, source);
        if (required === 0) continue;
        const evidence = await evidencePrefix.run(client, { account_id: accountId, source, items: required });
        requirements.push({ source, required, count: evidence.length });
      }
      return requirements;
    },
    deadline,
  );
}

export async function listAchievementDefinitions(pool: Pool, after?: string) {
  const [key = '', rawVersion = '0'] = after?.split(':') ?? [];
  const version = Number(rawVersion);
  if (
    !Number.isInteger(version) ||
    version < 0 ||
    version > 2147483647 ||
    (after !== undefined && !/^[a-z][a-z0-9-]{0,47}:[1-9][0-9]{0,9}$/.test(after))
  ) {
    throw new AchievementConflict('Invalid definition cursor');
  }
  const listed = await page.run(pool, { after_key: key, after_version: version, items: ACHIEVEMENT_PAGE_SIZE + 1 });
  const last = listed[ACHIEVEMENT_PAGE_SIZE - 1];
  return {
    rows: listed.slice(0, ACHIEVEMENT_PAGE_SIZE),
    next: last && listed.length > ACHIEVEMENT_PAGE_SIZE ? `${last.key}:${last.version}` : null,
  };
}
