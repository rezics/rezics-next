import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import {
  applyAchievementEvidence,
  findAchievementEvidenceResult,
  recordAchievementEvidence,
} from '../../src/achievement/award.ts';
import { AchievementNotFound, type AchievementEvidence } from '../../src/achievement/contract.ts';
import { correctAchievementAward, removedCorrectionReason } from '../../src/achievement/correction.ts';
import { createAchievementDraft, publishAchievementDefinition } from '../../src/achievement/definitions.ts';
import { purgeAchievementAccountPage, type AchievementErasurePage } from '../../src/achievement/erasure.ts';
import { readAchievementAward, readMemberAchievements } from '../../src/achievement/read.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { nativeOperator } from '../content/support/native-system.ts';
import { postPublicationFixture } from '../content/support/post-publication-fixture.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

const version = { key: 'first-contribution', version: 1 };
const retainedReason = 'Independent editorial decision.';
const refused = { receipt: null, unlocks: [] };

function accountEvidence(accountId: string): AchievementEvidence {
  return {
    accountId,
    source: 'approved-post',
    sourceId: newId(routeOf(accountId)!),
    eventId: newId(routeOf(accountId)!),
    occurredAt: new Date().toISOString(),
    profileSafe: false,
  };
}

async function waitForTombstoneLock(pool: Pool, blocker: number, signal: AbortSignal): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!signal.aborted && Date.now() < deadline) {
    const result = await pool.query<{ blocked: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM pg_stat_activity
         WHERE datname = current_database() AND $1::integer = ANY(pg_blocking_pids(pid))
           AND pid <> pg_backend_pid()) AS blocked`,
      [blocker],
    );
    if (result.rows[0]?.blocked) return;
    await Bun.sleep(10);
  }
  if (!signal.aborted) throw new Error('The native tombstone did not wait on the Achievement write');
}

test('native account erasure fences Achievement work, minimizes operator reasons and purges bounded pages', async () => {
  const fixture = await postPublicationFixture();
  try {
    const { pool, system } = fixture;
    const runtime = accountDeletionRuntime(system);
    const erased = await runtime.person();
    const { accountId } = erased;
    const survivorId = system.actors.other.actor.accountId;
    const operatorId = nativeOperator(system).actor.accountId;
    const privateReason = `Original operator ${accountId} supplied private review details.`;
    for (const recipient of [accountId, survivorId]) {
      await installIdentityGrants(pool, PLATFORM_RESOURCE.id, recipient, ['gate:achievements']);
    }
    await createAchievementDraft(pool, {
      ...version,
      title: 'First contribution',
      description: 'Publish a contribution.',
      hidden: false,
      profileEligible: true,
      inboxEligible: true,
      approvedPosts: 1,
      adoptedCorrections: 0,
    });
    await publishAchievementDefinition(pool, version);
    const original = accountEvidence(accountId);
    const survivorEvidence = accountEvidence(survivorId);
    for (const evidence of [original, survivorEvidence]) {
      expect((await recordAchievementEvidence(pool, evidence)).unlocks).toEqual([version]);
    }

    const correction = (recipient: string, status: 'revoked' | 'restored', reason: string) => ({
      accountId: recipient,
      key: version.key,
      status,
      reason,
      idempotencyKey: crypto.randomUUID(),
    });
    const privateCorrection = correction(survivorId, 'restored', privateReason);
    await correctAchievementAward(pool, operatorId, correction(accountId, 'revoked', 'The erased member note.'));
    await correctAchievementAward(pool, operatorId, correction(survivorId, 'revoked', retainedReason));
    await correctAchievementAward(pool, accountId, privateCorrection);
    const survivingAward = await readAchievementAward(pool, survivorId, version.key);
    expect(survivingAward).toMatchObject({ state: 'earned', ...version });
    const memberBefore = await readMemberAchievements(pool, survivorId);
    expect(memberBefore.rows).toMatchObject([
      {
        state: 'earned',
        corrections: [
          { status: 'restored', reason: privateReason },
          { status: 'revoked', reason: retainedReason },
        ],
      },
    ]);

    const progress = () =>
      pool.query('SELECT phase FROM achievement.erasure_progress WHERE account_id=$1', [accountId]);
    await expect(purgeAchievementAccountPage(pool, accountId)).rejects.toThrow('committed Account tombstone');
    expect((await progress()).rows).toEqual([]);

    // Fixed-volume fixture rows exercise the evidence page boundary. The original and
    // racing awards use the native Achievement write path with its Account lock.
    await pool.query(
      `INSERT INTO achievement.evidence (account_id, source, source_id, event_id, occurred_at, profile_safe)
       SELECT $1, 'approved-post', gen_random_uuid(), gen_random_uuid(), statement_timestamp(), false
       FROM generate_series(1,49)`,
      [accountId],
    );
    const racingEvidence = accountEvidence(accountId);
    const writer = await pool.connect();
    const lockProbe = new AbortController();
    let writeOpen = false;
    let deletion: ReturnType<typeof deletePersona> | undefined;
    try {
      await writer.query('BEGIN');
      writeOpen = true;
      const backend = await writer.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      expect(await applyAchievementEvidence(writer, racingEvidence)).toEqual({
        receipt: {
          accountId,
          source: racingEvidence.source,
          sourceId: racingEvidence.sourceId,
          eventId: racingEvidence.eventId,
        },
        unlocks: [],
      });
      const probe = await pool.connect();
      try {
        await expect(
          probe.query('SELECT 1 FROM access.account WHERE route=$1 AND account_id=$2 FOR UPDATE NOWAIT', [
            routeOf(accountId),
            accountId,
          ]),
        ).rejects.toMatchObject({ code: '55P03' });
      } finally {
        probe.release();
      }
      deletion = deletePersona({ pool, auth: runtime.auth }, erased);
      const premature = deletion.then(() => {
        throw new Error('The native Account tombstone crossed a held Achievement write');
      });
      await Promise.race([waitForTombstoneLock(pool, backend.rows[0]!.pid, lockProbe.signal), premature]);
      expect(await findAchievementEvidenceResult(pool, racingEvidence)).toBeNull();
      await writer.query('COMMIT');
      writeOpen = false;
      expect(await deletion).toMatchObject({ accountId, at: expect.any(String) });
    } finally {
      lockProbe.abort();
      try {
        if (writeOpen) await writer.query('ROLLBACK');
      } finally {
        writer.release();
        await deletion?.catch(() => {});
      }
    }

    const attempt = accountEvidence(accountId);
    expect(await recordAchievementEvidence(pool, attempt)).toEqual(refused);
    expect(await findAchievementEvidenceResult(pool, attempt)).toBeNull();
    await expect(
      correctAchievementAward(pool, accountId, correction(survivorId, 'revoked', 'Late operator correction.')),
    ).rejects.toBeInstanceOf(AchievementNotFound);

    const rawCorrections = async () =>
      (
        await pool.query<{
          sequence: number;
          operator_id: string | null;
          request_id: string | null;
          reason: string;
          revoked: boolean;
          occurred_at: string;
        }>(
          `SELECT sequence, operator_id, request_id, reason, revoked, occurred_at::text
           FROM achievement.correction WHERE account_id=$1 AND key=$2 ORDER BY sequence`,
          [survivorId, version.key],
        )
      ).rows;
    const raw = await rawCorrections();
    expect(raw).toMatchObject([
      { sequence: 1, operator_id: operatorId, reason: retainedReason, revoked: true },
      {
        sequence: 2,
        operator_id: accountId,
        request_id: privateCorrection.idempotencyKey,
        reason: privateReason,
        revoked: false,
      },
    ]);
    const memberAtT = await readMemberAchievements(pool, survivorId);
    expect(memberAtT.rows).toMatchObject([
      {
        state: 'earned',
        corrections: [
          { status: 'restored', reason: removedCorrectionReason },
          { status: 'revoked', reason: retainedReason },
        ],
      },
    ]);
    expect(JSON.stringify(memberAtT)).not.toContain(accountId);
    expect(JSON.stringify(memberAtT)).not.toContain(privateReason);

    const rolledBack = await pool.connect();
    try {
      await rolledBack.query('BEGIN');
      expect(await purgeAchievementAccountPage(rolledBack, accountId)).toEqual({ status: 'pending', changed: 1 });
    } finally {
      try {
        await rolledBack.query('ROLLBACK');
      } finally {
        rolledBack.release();
      }
    }
    expect((await progress()).rows).toEqual([]);
    expect(
      (
        await pool.query('SELECT 1 FROM achievement.correction WHERE account_id=$1 AND key=$2', [
          accountId,
          version.key,
        ])
      ).rows,
    ).toHaveLength(1);

    const pages: AchievementErasurePage[] = [];
    for (let step = 0; step < 12; step++) {
      const page = await purgeAchievementAccountPage(pool, accountId);
      pages.push(page);
      if (page.status === 'complete') break;
    }
    expect(pages.map(({ changed }) => changed)).toEqual([1, 1, 1, 50, 1, 1, 1, 0]);
    expect(pages.at(-1)).toEqual({ status: 'complete', changed: 0 });
    expect(await purgeAchievementAccountPage(pool, accountId)).toEqual({ status: 'complete', changed: 0 });
    expect(
      (
        await pool.query<{ remaining: boolean }>(
          `SELECT EXISTS (
             SELECT account_id FROM achievement.account WHERE account_id=$1
             UNION ALL SELECT account_id FROM achievement.evidence WHERE account_id=$1
             UNION ALL SELECT account_id FROM achievement.award WHERE account_id=$1
             UNION ALL SELECT account_id FROM achievement.proof WHERE account_id=$1
             UNION ALL SELECT account_id FROM achievement.correction WHERE account_id=$1 OR operator_id=$1
             UNION ALL SELECT account_id FROM achievement.erasure_progress WHERE account_id=$1
           ) AS remaining`,
          [accountId],
        )
      ).rows,
    ).toEqual([{ remaining: false }]);
    for (const evidence of [original, racingEvidence]) {
      expect(await recordAchievementEvidence(pool, evidence)).toEqual(refused);
      expect(await findAchievementEvidenceResult(pool, evidence)).toBeNull();
    }
    expect(await rawCorrections()).toEqual([
      raw[0]!,
      { ...raw[1]!, operator_id: null, request_id: null, reason: removedCorrectionReason },
    ]);
    expect(await readAchievementAward(pool, survivorId, version.key)).toEqual(survivingAward);
    expect(await readMemberAchievements(pool, survivorId)).toEqual(memberAtT);
  } finally {
    await fixture.close();
  }
}, 180_000);
