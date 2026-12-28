import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { readNativeAccountStates } from '../access/account-authority.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import {
  ACHIEVEMENT_PAGE_SIZE,
  ACHIEVEMENT_SOURCES,
  MAX_ACHIEVEMENT_REQUIREMENT,
  AchievementConflict,
  AchievementNotFound,
  requiredContributions,
  type AchievementActiveWindow,
  type AchievementAuthorization,
  type AchievementRequirement,
  type AchievementSource,
} from './contract.ts';
import { achievementTransaction, readAchievementSnapshot } from './transaction.ts';
import { admitAchievementAccountWrites, defaultAchievementNode } from './account-admission.ts';
import { removedCorrectionReason } from './correction.ts';
import type { AchievementPostPublication, AchievementPostPublicationLocator } from './post-observation.ts';
import accountLock from './account-lock.sql';
import { achievementActiveWindow, readAchievementEvidencePrefix } from './evidence-window.ts';
import memberPage from './member-page.sql';
import memberProof from './member-proof.sql';
import memberCorrections from './member-corrections.sql';
import profilePage from './profile-page.sql';
import profilePublicationProof from './profile-publication-proof.sql';
import noticePage from './notice-page.sql';
import noticeProofAward from './notice-proof-award.sql';
import visibilitySet from './visibility-set.sql';
import awardRead from './award-read.sql';

export type AchievementBadge = { key: string; title: string; description: string; earnedAt: string };
type AchievementNoticeTarget = { key: string; version: number; proofId: string };
export type AchievementNotice = AchievementBadge & AchievementNoticeTarget & { id: string };
type AchievementEvidenceReference = { source: AchievementSource; reference: string; occurredAt: string };
export type AchievementProfilePublicationReader = (
  locator: AchievementPostPublicationLocator,
  context: Readonly<{ deadline: number }>,
) => Promise<AchievementPostPublication | null>;
type AchievementProfileReadOptions = Readonly<{
  deadline: number;
  readProfilePublication?: AchievementProfilePublicationReader | undefined;
}>;
type ProfilePublicationProof = Awaited<ReturnType<typeof profilePublicationProof.run>>[number];
function achievementTimestamp(value: string | null): string {
  if (value === null) throw new Error('Stored achievement timestamp is missing');
  return value;
}
export type AchievementMemberRow = Omit<AchievementBadge, 'earnedAt'> & {
  version: number;
  hidden: boolean;
  activeWindow?: AchievementActiveWindow;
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
        evidence: AchievementEvidenceReference[];
        corrections: { status: 'revoked' | 'restored'; reason: string; occurredAt: string }[];
      }
  );

function evidenceReferences(rows: Awaited<ReturnType<typeof memberProof.run>>): AchievementEvidenceReference[] {
  return rows.map((item) => ({
    ...item,
    source: item.source as AchievementSource,
    occurredAt: achievementTimestamp(item.occurredAt),
  }));
}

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
      const counts = new Map<string, number>();
      const rows: AchievementMemberRow[] = [];
      for (const row of page) {
        const { key, version, title, description, hidden, profile, inbox, earnedAt, revoked } = row;
        const activeWindow = achievementActiveWindow(row);
        const requirements: AchievementRequirement[] = [];
        for (const source of ACHIEVEMENT_SOURCES) {
          const required = requiredContributions(row, source);
          if (required === 0) continue;
          let count = required;
          if (!earnedAt) {
            const scope = `${row.startsOn ?? ''}/${row.endsOn ?? ''}/${source}`;
            let observed = counts.get(scope);
            if (observed === undefined) {
              const prefix = await readAchievementEvidencePrefix(
                client,
                accountId,
                source,
                MAX_ACHIEVEMENT_REQUIREMENT,
                row,
              );
              observed = prefix.length;
              counts.set(scope, observed);
            }
            count = Math.min(required, observed);
          }
          requirements.push({ source, required, count });
        }
        const base = {
          key,
          version,
          title,
          description,
          hidden,
          ...(activeWindow ? { activeWindow } : {}),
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
        const operators = [...new Set(corrections.flatMap(({ operatorId }) => (operatorId ? [operatorId] : [])))];
        const currentOperators = new Set(
          operators.length === 0
            ? []
            : (await readNativeAccountStates(client, operators))
                .filter(({ state }) => state !== 'deleted')
                .map(({ id }) => id),
        );
        rows.push({
          ...base,
          state: revoked ? 'revoked' : 'earned',
          earnedAt,
          evidence: evidenceReferences(evidence),
          corrections: corrections.map((item) => ({
            status: item.revoked ? 'revoked' : 'restored',
            reason: item.operatorId && currentOperators.has(item.operatorId) ? item.reason : removedCorrectionReason,
            occurredAt: achievementTimestamp(item.occurredAt),
          })),
        });
      }
      const last = page.at(-1);
      return { rows, next: last && listed.length > ACHIEVEMENT_PAGE_SIZE ? last.key : null };
    },
    deadline,
  );
}

async function profilePublicationMatches(
  read: AchievementProfilePublicationReader,
  deadline: number,
  accountId: string,
  { postId, eventId, epoch, position, occurredAt }: ProfilePublicationProof,
): Promise<boolean> {
  const route = routeOf(postId);
  if (route === null || epoch === null || position === null || Date.now() >= deadline) return false;
  try {
    const witness = await read({ partition: partitionOf(route), epoch, position, eventId }, { deadline });
    return (
      witness?.accountId === accountId &&
      witness.postId === postId &&
      witness.sourceEventId === eventId &&
      witness.occurredAt === occurredAt
    );
  } catch {
    return false;
  }
}

export async function readAchievementProfile(
  pool: Pool,
  accountId: string,
  options?: AchievementProfileReadOptions,
): Promise<AchievementBadge[]> {
  const maxProfilePublicationProofs = ACHIEVEMENT_PAGE_SIZE * MAX_ACHIEVEMENT_REQUIREMENT;
  const maxProfilePublicationReads = MAX_ACHIEVEMENT_REQUIREMENT;

  const input = { account_id: accountId, items: ACHIEVEMENT_PAGE_SIZE };
  const { candidates, proofs } = await readAchievementSnapshot(
    pool,
    async (client) => {
      const candidates = await profilePage.run(client, input);
      const proofs = candidates.length
        ? await profilePublicationProof.run(client, {
            account_id: accountId,
            award_keys: candidates.map(({ key }) => key),
            items: maxProfilePublicationProofs + 1,
          })
        : [];
      return { candidates, proofs };
    },
    options?.deadline,
  );
  if (proofs.length > maxProfilePublicationProofs) return [];

  // Content opens its own bounded transactions. Share each source result across this page.
  const readPublication = options?.readProfilePublication;
  // Keep part of the remaining request budget for the final selection and Access checks.
  const now = Date.now();
  const sourceDeadline = options ? now + Math.floor((options.deadline - now) * 0.75) : now;
  const verified = new Map<string, boolean>();
  const withheld = new Set<string>();
  for (const proof of proofs) {
    if (withheld.has(proof.key)) continue;
    let visible = verified.get(proof.postId);
    if (visible === undefined && readPublication && verified.size < maxProfilePublicationReads) {
      visible = await profilePublicationMatches(readPublication, sourceDeadline, accountId, proof);
      verified.set(proof.postId, visible);
    }
    if (visible !== true) withheld.add(proof.key);
  }
  const allowed = new Set(candidates.filter(({ key }) => !withheld.has(key)).map(({ key }) => key));
  if (allowed.size === 0) return [];

  // Recheck member selection and correction status after calls to Content.
  const current =
    verified.size > 0
      ? await readAchievementSnapshot(pool, (client) => profilePage.run(client, input), options?.deadline)
      : candidates;
  return current
    .filter(({ key }) => allowed.has(key))
    .map((row) => ({ ...row, earnedAt: achievementTimestamp(row.earnedAt) }));
}

function noticeProofId(accountId: string, key: string, version: number, triggerId: string): string {
  return createHash('sha256').update(`achievement-inbox/v1:${accountId}:${key}:${version}:${triggerId}`).digest('hex');
}

export async function readAchievementNotices(pool: Pool, accountId: string): Promise<AchievementNotice[]> {
  const rows = await noticePage.run(pool, { account_id: accountId, items: ACHIEVEMENT_PAGE_SIZE });
  return rows.map(({ triggerId, ...row }) => ({
    ...row,
    earnedAt: achievementTimestamp(row.earnedAt),
    proofId: noticeProofId(accountId, row.key, row.version, triggerId),
  }));
}

export async function readAchievementNoticeProof(
  pool: Pool,
  accountId: string,
  { key, version, proofId }: AchievementNoticeTarget,
  deadline?: number,
) {
  return readAchievementSnapshot(
    pool,
    async (client) => {
      const address = { account_id: accountId, key };
      const award = await noticeProofAward.run(client, { ...address, version });
      if (!award || noticeProofId(accountId, key, version, award.triggerId) !== proofId) return null;
      const { title, description, earnedAt } = award;
      const evidence = await memberProof.run(client, address);
      return {
        key,
        version,
        title,
        description,
        earnedAt: achievementTimestamp(earnedAt),
        evidence: evidenceReferences(evidence),
      };
    },
    deadline,
  );
}

/** Exact self-read for callers that already checked current private trial admission. */
export async function readAchievementAward(pool: Pool, accountId: string, key: string) {
  const award = await awardRead.run(pool, { account_id: accountId, key });
  if (!award) return null;
  return {
    key: award.key,
    version: award.version,
    earnedAt: achievementTimestamp(award.earnedAt),
    state: award.revoked ? ('revoked' as const) : ('earned' as const),
  };
}

export async function setAchievementVisibility(
  pool: Pool,
  accountId: string,
  input: { key: string; profile: boolean; inbox: boolean },
  authorize?: AchievementAuthorization,
  deadline?: number,
  node = defaultAchievementNode,
): Promise<void> {
  await achievementTransaction(
    pool,
    async (client) => {
      if (!(await admitAchievementAccountWrites(client, [accountId], node)))
        throw new AchievementNotFound('Award owner not available');
      await accountLock.run(client, { account_id: accountId });
      await authorize?.(client);
      const row = await visibilitySet.run(client, { ...input, account_id: accountId });
      if (!row) throw new AchievementConflict('This award cannot be shown there');
    },
    deadline,
  );
}
