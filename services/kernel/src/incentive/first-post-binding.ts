import type { Pool } from 'pg';
import type { CloudEvent } from '../events/log.ts';
import { PARTITIONS, routeOf } from '../route/route.ts';
import {
  createFirstPostIncentive,
  type FirstPostPorts,
  type FirstPostSource,
  type OpeningPublicationLocator,
} from './first-post.ts';
export type { OpeningPublicationLocator } from './first-post.ts';

export const openingPublicationEvent = 'com.rezics.content.post.published.v1';
export const openingTakedownEvent = 'com.rezics.content.moderation.takedown.v1';

export interface FirstPostBindingPorts extends FirstPostPorts {
  /** Content owns exact origin authentication, current disclosure and opening-post eligibility. */
  readApprovedOpening(locator: OpeningPublicationLocator): Promise<FirstPostSource | null>;
}

export function openingPublicationLocator(event: CloudEvent): OpeningPublicationLocator {
  return contentEventLocator(event, openingPublicationEvent);
}

export function openingTakedownLocator(event: CloudEvent): OpeningPublicationLocator {
  return contentEventLocator(event, openingTakedownEvent);
}

function contentEventLocator(event: CloudEvent, expectedType: string): OpeningPublicationLocator {
  const origin = /^urn:rezics:log:(\d+)\.([1-9][0-9]*)$/.exec(event.source);
  const partition = Number(origin?.[1]);
  const epoch = Number(origin?.[2]);
  if (
    event.type !== expectedType ||
    !Number.isInteger(partition) ||
    partition < 0 ||
    partition >= PARTITIONS ||
    !Number.isSafeInteger(epoch) ||
    routeOf(event.id) === null ||
    !/^[0-9]{1,19}$/.test(event.sequence) ||
    BigInt(event.sequence) < 1n ||
    BigInt(event.sequence) > 9223372036854775807n
  ) {
    throw new TypeError('Invalid Incentive Content locator');
  }
  return { partition, epoch, position: BigInt(event.sequence).toString(), eventId: event.id };
}

/** The workflow carries the original event address only. Every owner write remains a separate action. */
export function createFirstPostBinding(pool: Pool, ports: FirstPostBindingPorts) {
  const incentive = createFirstPostIncentive(pool, ports);
  return {
    async run(locator: OpeningPublicationLocator): Promise<void> {
      const admitted = await incentive.admittedAccount(locator);
      if (admitted !== null) {
        await incentive.settle(admitted);
        return;
      }
      const source = await ports.readApprovedOpening(locator);
      if (source === null) return;
      if (source.sourceEventId !== locator.eventId) throw new Error('Incentive publication witness does not match');
      const { state } = await incentive.admit({ ...source, original: locator });
      if (state !== 'not_admitted') await incentive.settle(source.accountId);
    },
    read: incentive.read,
  };
}
