import type { PoolClient } from 'pg';
import { SUBJECT_REVISED } from '../semantic/events.ts';
import type { NativeEffect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { routeOf } from '../route/route.ts';
import { defaultAchievementNode } from './account-admission.ts';
import { applyAchievementEvidence, type AchievementEligibility } from './award.ts';
import type { AchievementEvidence } from './contract.ts';

const POST_PUBLISHED = 'com.rezics.content.post.published.v1';

type Candidate = { sourceId: string; accountId: string };

export function approvedPostEvidence(event: CloudEvent): AchievementEvidence | null {
  if (event.type !== POST_PUBLISHED || !event.data || typeof event.data !== 'object') return null;
  const data = event.data as Record<string, unknown>;
  if (typeof data.itemId !== 'string' || typeof data.actorId !== 'string' || event.subject !== data.itemId) return null;
  return {
    source: 'approved-post',
    sourceId: data.itemId,
    accountId: data.actorId,
    eventId: event.id,
    occurredAt: event.time,
    profileSafe: false,
  };
}

export function createAchievementEffect({
  eligibility,
  catalogue,
  includePosts = true,
  node = defaultAchievementNode,
}: {
  eligibility?: AchievementEligibility;
  catalogue?: (client: PoolClient, input: { subjectId: string; revision: number }) => Promise<readonly Candidate[]>;
  includePosts?: boolean;
  node?: string;
}): NativeEffect {
  return {
    name: 'achievement_evidence',
    delivery: 'native',
    types: [...(includePosts ? [POST_PUBLISHED] : []), ...(catalogue ? [SUBJECT_REVISED] : [])],
    async admit(client, event) {
      const post = includePosts ? approvedPostEvidence(event) : null;
      if (post) await applyAchievementEvidence(client, post, eligibility, node);
      if (!catalogue || event.type !== SUBJECT_REVISED || !event.data || typeof event.data !== 'object') return;
      const data = event.data as Record<string, unknown>;
      if (
        data.kind !== 'adopt' ||
        typeof data.id !== 'string' ||
        typeof data.revision !== 'number' ||
        event.subject !== data.id
      )
        return;
      const candidates = [...(await catalogue(client, { subjectId: data.id, revision: data.revision }))];
      candidates.sort(
        (first, second) =>
          (routeOf(first.accountId) ?? -1) - (routeOf(second.accountId) ?? -1) ||
          first.accountId.localeCompare(second.accountId),
      );
      for (const { sourceId, accountId } of candidates) {
        await applyAchievementEvidence(
          client,
          {
            source: 'adopted-catalogue-correction',
            sourceId,
            accountId,
            eventId: event.id,
            occurredAt: event.time,
            profileSafe: false,
          },
          eligibility,
          node,
        );
      }
    },
  };
}
