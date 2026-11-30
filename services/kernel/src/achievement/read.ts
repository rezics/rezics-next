import type { Pool } from 'pg';
import {
  ACHIEVEMENT_PAGE_SIZE,
  ACHIEVEMENT_SOURCES,
  MAX_ACHIEVEMENT_REQUIREMENT,
  AchievementConflict,
  requiredContributions,
  type AchievementAuthorization,
  type AchievementRequirement,
  type AchievementSource,
} from './contract.ts';
import { achievementTransaction, readAchievementSnapshot } from './transaction.ts';
import accountLock from './account-lock.sql';
import evidencePrefix from './evidence-prefix.sql';
import memberPage from './member-page.sql';
import memberProof from './member-proof.sql';
import memberCorrections from './member-corrections.sql';
import profilePage from './profile-page.sql';
import noticePage from './notice-page.sql';
import visibilitySet from './visibility-set.sql';
import awardRead from './award-read.sql';

export type AchievementBadge = { key: string; title: string; description: string; earnedAt: string };
export type AchievementNotice = AchievementBadge & { id: string };
export type AchievementMemberRow = Omit<AchievementBadge, 'earnedAt'> & {
  version: number;
  hidden: boolean;
  requirements: AchievementRequirement[];
  canShowProfile: boolean;
  canShowInbox: boolean;
  profile: boolean;
  inbox: boolean;
} & (
    | { state: 'in-progress' }
    | {
        state: 'earned' | 'revoked';
        earnedAt: string;
        evidence: { source: AchievementSource; reference: string; occurredAt: string }[];
        corrections: { status: 'revoked' | 'restored'; reason: string; occurredAt: string }[];
      }
  );

export async function readMemberAchievements(pool: Pool, accountId: string, after?: string, deadline?: number) {
  if (after !== undefined && !/^[a-z][a-z0-9-]{0,47}$/.test(after)) {
    throw new AchievementConflict('Invalid achievement cursor');
  }
  return readAchievementSnapshot(
    pool,
    async (client) => {
      const listed = await memberPage.run(client, {
        account_id: accountId,
        after_key: after ?? '',
        items: ACHIEVEMENT_PAGE_SIZE + 1,
      });
      const page = listed.slice(0, ACHIEVEMENT_PAGE_SIZE);
      const counts = new Map<AchievementSource, number>();
      if (page.some((row) => !row.earnedAt)) {
        for (const source of ACHIEVEMENT_SOURCES) {
          const evidence = await evidencePrefix.run(client, {
            account_id: accountId,
            source,
            items: MAX_ACHIEVEMENT_REQUIREMENT,
          });
          counts.set(source, evidence.length);
        }
      }
      const rows: AchievementMemberRow[] = [];
      for (const row of page) {
        const { key, version, title, description, hidden, profile, inbox, earnedAt, revoked } = row;
        const requirements = ACHIEVEMENT_SOURCES.flatMap((source) => {
          const required = requiredContributions(row, source);
          return required === 0
            ? []
            : [{ source, required, count: earnedAt ? required : Math.min(required, counts.get(source) ?? 0) }];
        });
        const base = {
          key,
          version,
          title,
          description,
          hidden,
          profile,
          inbox,
          requirements,
          canShowProfile: Boolean(earnedAt && !revoked && !hidden && row.profileSafe && row.profileEligible),
          canShowInbox: Boolean(earnedAt && !revoked && !hidden && row.inboxEligible),
        };
        if (!earnedAt) {
          rows.push({ ...base, state: 'in-progress' });
          continue;
        }
        const keyInput = { account_id: accountId, key };
        const evidence = await memberProof.run(client, keyInput);
        const corrections = await memberCorrections.run(client, { ...keyInput, items: ACHIEVEMENT_PAGE_SIZE });
        rows.push({
          ...base,
          state: revoked ? 'revoked' : 'earned',
          earnedAt,
          evidence: evidence.map((item) => ({ ...item, source: item.source as AchievementSource })),
          corrections: corrections.map((item) => ({
            status: item.revoked ? 'revoked' : 'restored',
            reason: item.reason,
            occurredAt: item.occurredAt,
          })),
        });
      }
      return { rows, next: listed.length > ACHIEVEMENT_PAGE_SIZE ? page[page.length - 1].key : null };
    },
    deadline,
  );
}

export function readAchievementProfile(pool: Pool, accountId: string): Promise<AchievementBadge[]> {
  return profilePage.run(pool, { account_id: accountId, items: ACHIEVEMENT_PAGE_SIZE });
}

export function readAchievementNotices(pool: Pool, accountId: string): Promise<AchievementNotice[]> {
  return noticePage.run(pool, { account_id: accountId, items: ACHIEVEMENT_PAGE_SIZE });
}

/** Exact self-read for callers that already checked current private trial admission. */
export async function readAchievementAward(pool: Pool, accountId: string, key: string) {
  const award = await awardRead.run(pool, { account_id: accountId, key });
  if (!award) return null;
  return {
    key: award.key,
    version: award.version,
    earnedAt: award.earnedAt,
    state: award.revoked ? ('revoked' as const) : ('earned' as const),
  };
}

export async function setAchievementVisibility(
  pool: Pool,
  accountId: string,
  input: { key: string; profile: boolean; inbox: boolean },
  authorize?: AchievementAuthorization,
  deadline?: number,
): Promise<void> {
  await achievementTransaction(
    pool,
    async (client) => {
      await accountLock.run(client, { account_id: accountId });
      await authorize?.(client);
      const row = await visibilitySet.run(client, { ...input, account_id: accountId });
      if (!row) throw new AchievementConflict('This award cannot be shown there');
    },
    deadline,
  );
}
