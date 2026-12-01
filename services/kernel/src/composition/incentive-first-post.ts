import type { Pool } from 'pg';
import { readNativeAccountStates } from '../access/account-authority.ts';
import { lockNativeContributionAdmission } from '../access/gates/contribution-admission.ts';
import { readExplicitExposureGrant } from '../access/gates/catalogue.ts';
import { readMembershipWorkConfig } from '../access/membership-work-config.ts';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { applyAchievementEvidence, findAchievementEvidenceResult } from '../achievement/award.ts';
import { achievementEligibility } from '../achievement/eligibility.ts';
import { achievementTransaction } from '../achievement/transaction.ts';
import { readAchievementAward } from '../achievement/read.ts';
import type { AchievementEvidence, AchievementEvidenceResult } from '../achievement/contract.ts';
import { readOpeningPublicationTakedown, readPublicOpeningPublication } from '../content/public-opening-publication.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { RewardCreditIssuePort } from '../economy/reward-programme/issue.ts';
import {
  firstPostClaimMatches,
  firstPostSourceTime,
  lockFirstPostIssuance,
  readFirstPostClaimEventId,
  readFirstPostReceipt,
  type FirstPostActionInput,
  type FirstPostActionResult,
} from '../incentive/first-post.ts';
import { createNativeFirstPostCorrectionWriter } from '../incentive/first-post-correction-native.ts';
import { correctFirstPostProgression } from '../incentive/first-post-correction.ts';
import { bindFirstPostRewardOwners } from '../incentive/owner-ports.ts';
import type { FirstPostViewPorts } from '../incentive/receipt-view.ts';
import { contributionProgressGate } from '../incentive/routes.ts';
import type { FirstPostTrialConfig } from '../incentive/trial-config.ts';
import { firstPostWorkModule } from '../incentive/work.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { createNativeRewardCreditIssuePort } from './economy-reward-credit.ts';

const achievementKey = 'first-approved-post';
const achievementVersion = 1;
const achievementTitle = 'First approved post';

function evidence(input: FirstPostActionInput): AchievementEvidence {
  return {
    accountId: input.accountId,
    source: 'approved-post',
    sourceId: input.postId,
    eventId: input.sourceEventId,
    occurredAt: input.occurredAt,
    profileSafe: true,
    contentPublication: { epoch: input.original.epoch, position: input.original.position },
  };
}

function achievementAction(input: FirstPostActionInput, outcome: AchievementEvidenceResult): FirstPostActionResult {
  if (outcome.receipt === null) return { status: 'refused', reason: 'not_eligible' };
  if (outcome.receipt.eventId !== input.sourceEventId) throw new Error('Achievement evidence has a different original');
  if (outcome.unlocks.some(({ key, version }) => key === achievementKey && version === achievementVersion)) {
    return {
      status: 'succeeded',
      ownerReceiptId: `urn:rezics:achievement:${input.accountId}:${achievementKey}:${achievementVersion}`,
    };
  }
  return {
    status: 'refused',
    reason: 'not_eligible',
    ownerReceiptId: `urn:rezics:achievement-evidence:${input.postId}:${outcome.receipt.eventId}`,
  };
}

function rewardCreditOwner(credit: RewardCreditIssuePort) {
  return {
    async issue(input: FirstPostActionInput): Promise<FirstPostActionResult> {
      const result = await credit.issue(input);
      switch (result.kind) {
        case 'ok':
          return { status: 'succeeded', ownerReceiptId: result.value.operationId };
        case 'not_admitted':
        case 'program_ineligible':
        case 'program_expired':
        case 'program_supply_exceeded':
          return { status: 'refused', reason: 'not_eligible' };
        case 'unavailable':
          throw new AccessUnavailableError('overloaded');
        default:
          throw new Error(`Incentive credit programme rejected the action: ${result.kind}`);
      }
    },
    async reconcile(input: FirstPostActionInput): Promise<FirstPostActionResult | null> {
      const result = await credit.reconcile(input);
      if (result.kind === 'unavailable') throw new AccessUnavailableError('overloaded');
      if (result.kind !== 'ok') throw new Error(`Incentive credit recovery rejected the action: ${result.kind}`);
      return result.value && { status: 'succeeded', ownerReceiptId: result.value.operationId };
    },
  };
}

async function admittedAccountGrant(client: AccessClient, accountId: string, group: string): Promise<boolean> {
  const [account] = await readNativeAccountStates(client, [accountId]);
  return (
    account?.state === 'active' &&
    account.kind === 'actor' &&
    !account.fenced &&
    (await readExplicitExposureGrant(client, group, accountId))
  );
}

type FirstPostClaim = { kind: 'outside-policy' } | { kind: 'unclaimed' } | { kind: 'claimed'; sourceEventId: string };

/** Trusted sibling routing sees only the exact claim and whether this publication can still claim. */
export function createFirstPostClaimReader(pool: Pool, config?: Pick<FirstPostTrialConfig, 'accountId' | 'startsAt'>) {
  const startsAt = config === undefined ? null : firstPostSourceTime(config.startsAt);
  return async (
    publication: Readonly<{ accountId: string; occurredAt: string }>,
    { deadline }: Readonly<{ deadline: number }>,
  ): Promise<FirstPostClaim> => {
    const { accountId, occurredAt } = publication;
    if (routeOf(accountId) === null) throw new TypeError('Invalid first-post claim recipient');
    return withBoundedReadConnection(pool, deadline, async (client) => {
      const canClaim =
        startsAt !== null &&
        accountId === config?.accountId &&
        firstPostSourceTime(occurredAt) >= startsAt &&
        (await admittedAccountGrant(client, accountId, contributionProgressGate));
      // Read the retained claim after checking current admission. A claim committed before grant
      // withdrawal still owns its original, even when there is no longer an eligible trial seat.
      const sourceEventId = await readFirstPostClaimEventId(client, accountId);
      if (sourceEventId !== null) return { kind: 'claimed', sourceEventId };
      return { kind: canClaim ? 'unclaimed' : 'outside-policy' };
    });
  };
}

/** Bind one explicitly configured private trial recipient to both work and self read. */
export function createFirstPostTrialComposition(config: FirstPostTrialConfig) {
  const { accountId } = config;
  const startsAt = firstPostSourceTime(config.startsAt);
  if (routeOf(accountId) === null) throw new TypeError('Invalid private contribution trial recipient');

  function admitted(
    pool: Pool,
    recipient: string,
    deadline: number,
    group = contributionProgressGate,
  ): Promise<boolean> {
    if (recipient !== accountId) return Promise.resolve(false);
    return withBoundedReadConnection(pool, deadline, (client) => admittedAccountGrant(client, recipient, group));
  }

  const work = firstPostWorkModule((context) => {
    const { pool } = context;
    const { access } = context.getAuthorization();
    const { referenceKeys: tokens } = readMembershipWorkConfig(context.env);
    const approvedDeadline = () => Date.now() + 30_000;
    const lockRecipient = async (client: AccessClient, source: { accountId: string }) =>
      source.accountId === accountId &&
      lockNativeContributionAdmission(client, { accountId, node: config.credit.node });
    const credit = createNativeRewardCreditIssuePort(pool, config.credit, async (client, recipient) => {
      const allowed = await lockRecipient(client, { accountId: recipient });
      return allowed && (await lockFirstPostIssuance(client, recipient)) ? 'allowed' : 'denied';
    });
    return {
      selectsPublication(event) {
        const data = event.data as { actorId?: string };
        return data.actorId === accountId && firstPostSourceTime(event.time) >= startsAt;
      },
      correction: {
        async selects(client, event) {
          const data = event.data as { targetKind?: string; targetId?: string };
          return (
            data.targetKind === 'post' &&
            typeof data.targetId === 'string' &&
            firstPostClaimMatches(client, accountId, data.targetId)
          );
        },
        async run(takedown) {
          const deadline = approvedDeadline();
          const receipt = await readFirstPostReceipt(pool, accountId, deadline);
          if (receipt === null) return;
          await correctFirstPostProgression(
            pool,
            (locator) =>
              readOpeningPublicationTakedown(
                { pool },
                { publication: receipt.original, takedown: locator },
                { deadline },
              ),
            takedown,
            createNativeFirstPostCorrectionWriter(pool, context.client, deadline, context.clock),
          );
        },
      },
      ports: bindFirstPostRewardOwners(pool, {
        async readApprovedOpening(locator) {
          const source = await readPublicOpeningPublication({ pool, access, tokens, clock: context.clock }, locator, {
            deadline: approvedDeadline(),
          });
          return source && source.occurredAt >= startsAt ? source : null;
        },
        authorizeRecipient: (source) => admitted(pool, source.accountId, approvedDeadline()),
        lockAdmission: lockRecipient,
        lockXpRecipient: lockRecipient,
        achievement: {
          async issue(input) {
            const outcome = await achievementTransaction(pool, (client) =>
              applyAchievementEvidence(
                client,
                evidence(input),
                async (tx, fact) =>
                  (await lockRecipient(tx, fact)) &&
                  (await lockFirstPostIssuance(tx, fact.accountId)) &&
                  (await achievementEligibility(tx, fact)),
                config.credit.node,
              ),
            );
            return achievementAction(input, outcome);
          },
          async reconcile(input) {
            const result = await findAchievementEvidenceResult(pool, evidence(input));
            return result && achievementAction(input, result);
          },
        },
        testCredit: rewardCreditOwner(credit),
      }),
    };
  });

  function view(pool: Pool): (deadline: number) => FirstPostViewPorts {
    const credit = createNativeRewardCreditIssuePort(pool, config.credit);
    return (deadline) => ({
      authorize: (actor) => admitted(pool, actor.accountId, deadline),
      readReceipt: (recipient) => readFirstPostReceipt(pool, recipient, deadline),
      async readAchievement(actor, { result }) {
        if (!(await admitted(pool, actor.accountId, deadline, 'achievements'))) return null;
        if (result === null) return { name: achievementTitle, status: 'pending' };
        if (result.status === 'refused') return { name: achievementTitle, status: 'refused' };
        const current = await readAchievementAward(pool, actor.accountId, achievementKey);
        return current?.version === achievementVersion &&
          current.state === 'earned' &&
          (await admitted(pool, actor.accountId, deadline, 'achievements'))
          ? { name: achievementTitle, status: 'complete' }
          : null;
      },
      async readTestCredit(actor, { actionId, result }) {
        const current = await credit.readFor({ accountId: actor.accountId, actionId });
        if (current.kind === 'not_admitted') return null;
        if (current.kind !== 'ok') throw new AccessUnavailableError('overloaded');
        if (result === null) return { status: 'pending' };
        if (result.status === 'refused') return { status: 'refused' };
        if (current.value?.operationId !== result.ownerReceiptId) throw new AccessUnavailableError('overloaded');
        return { status: 'complete', issued: current.value.amount };
      },
    });
  }
  return { work, view };
}
