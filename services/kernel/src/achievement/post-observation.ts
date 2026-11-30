import { admitWorkEventEnvelope } from '../content/core/work-source.ts';
import type { CloudEvent } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import type { AchievementEvidence, AchievementEvidenceResult } from './contract.ts';

const postPublished = 'com.rezics.content.post.published.v1';
type EvidenceKey = Readonly<Pick<AchievementEvidence, 'accountId' | 'source' | 'sourceId'>>;

export type AchievementPostPublicationLocator = Readonly<{
  partition: number;
  epoch: number;
  position: string;
  eventId: string;
}>;

export type AchievementPostPublication = Readonly<{
  accountId: string;
  sourceEventId: string;
  postId: string;
  occurredAt: string;
  documentKind: 'opening' | 'reply';
}>;

export type AchievementFirstPostClaim =
  | { kind: 'outside-policy' }
  | { kind: 'unclaimed' }
  | { kind: 'claimed'; sourceEventId: string };

export type AchievementPostObservationPorts = {
  readPublicPostPublication(locator: AchievementPostPublicationLocator): Promise<AchievementPostPublication | null>;
  readFirstPostClaim(accountId: string): Promise<AchievementFirstPostClaim>;
  findEvidence(key: EvidenceKey): Promise<AchievementEvidenceResult | null>;
  recordEvidence(evidence: AchievementEvidence): Promise<AchievementEvidenceResult>;
};

export type AchievementPostObservationResult =
  | { kind: 'ignored' }
  | { kind: 'delegated' }
  | { kind: 'replayed'; result: AchievementEvidenceResult }
  | { kind: 'recorded'; result: AchievementEvidenceResult };

export class AchievementPostObservationPending extends Error {
  constructor() {
    super('Achievement post observation is waiting for the first-post claim');
    this.name = 'AchievementPostObservationPending';
  }
}

function postObservation(event: CloudEvent) {
  if (event.type !== postPublished || !event.data || typeof event.data !== 'object') return null;
  const envelope = admitWorkEventEnvelope(event);
  const { actorId, itemId } = event.data as Record<string, unknown>;
  if (!envelope || typeof actorId !== 'string' || typeof itemId !== 'string' || event.subject !== itemId) return null;
  const route = routeOf(itemId);
  if (
    route === null ||
    partitionOf(route) !== envelope.partition ||
    routeOf(actorId) === null ||
    routeOf(event.id) === null
  )
    return null;
  return {
    locator: Object.freeze({ ...envelope, position: envelope.position.toString(), eventId: event.id }),
    key: Object.freeze({ accountId: actorId, source: 'approved-post' as const, sourceId: itemId }),
    occurredAt: event.time,
  };
}

function verifyReceipt(result: AchievementEvidenceResult, key: EvidenceKey, eventId: string): void {
  const { receipt } = result;
  if (
    !receipt ||
    receipt.accountId !== key.accountId ||
    receipt.source !== key.source ||
    receipt.sourceId !== key.sourceId ||
    receipt.eventId !== eventId
  )
    throw new Error('Achievement receipt does not match the publication');
}

/** First-post Incentive settles its own claim. Achievement records the other public publications. */
export function createAchievementPostObservation(ports: AchievementPostObservationPorts) {
  return {
    async run(event: CloudEvent): Promise<AchievementPostObservationResult> {
      const observation = postObservation(event);
      if (!observation) return { kind: 'ignored' };
      const { locator, key, occurredAt } = observation;

      const existing = await ports.findEvidence(key);
      if (existing) {
        verifyReceipt(existing, key, locator.eventId);
        return { kind: 'replayed', result: existing };
      }

      const publication = await ports.readPublicPostPublication(locator);
      if (!publication) return { kind: 'ignored' };
      if (
        publication.sourceEventId !== locator.eventId ||
        publication.accountId !== key.accountId ||
        publication.postId !== key.sourceId ||
        publication.occurredAt !== occurredAt ||
        (publication.documentKind !== 'opening' && publication.documentKind !== 'reply')
      )
        throw new Error('Content publication witness does not match the event');

      if (publication.documentKind === 'opening') {
        const claim = await ports.readFirstPostClaim(key.accountId);
        if (claim.kind === 'unclaimed') throw new AchievementPostObservationPending();
        if (claim.kind === 'claimed') {
          if (routeOf(claim.sourceEventId) === null)
            throw new Error('Incentive first-post claim has an invalid event ID');
          if (claim.sourceEventId === locator.eventId) return { kind: 'delegated' };
        } else if (claim.kind !== 'outside-policy') throw new Error('Incentive first-post claim is invalid');
      }

      const result = await ports.recordEvidence({
        ...key,
        eventId: locator.eventId,
        occurredAt,
        // Public source proof at admission does not attest current visibility at profile read time.
        profileSafe: false,
      });
      if (result.receipt === null) return { kind: 'ignored' };
      verifyReceipt(result, key, locator.eventId);
      return { kind: 'recorded', result };
    },
  };
}
