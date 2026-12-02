import type { Pool, PoolClient } from 'pg';
import type { KernelClock } from '../clock.ts';
import { deadlineClient } from './access-port.ts';
import type { GeoNoticeContext } from '../content/geo-notice-contract.ts';
import type { GeoNoticeDisclosure } from '../content/notice-disclosure.ts';
import { finalizeGeoNotice } from '../content/notices.ts';
import { withConnection } from '../database/pool.ts';
import type { Actor } from '../request/access.ts';
import { derivedId, routeOf } from '../route/route.ts';
import type { GeoSubscriptionCondition } from './geo-subscriptions.ts';

type Client = Pick<PoolClient, 'query'>;

export type GeoSubscriptionRecipient = Readonly<{
  accountId: string;
  subscriptionId: string;
  revision: number;
  condition: GeoSubscriptionCondition;
}>;

export type GeoSubscriptionTransition = Pick<GeoNoticeContext, 'transition' | 'targetId' | 'targetKind' | 'versionId'>;
type GeoNoticeTarget = Readonly<{ kind: 'subject' | 'thread'; id: string }>;

export type GeoSubscriptionDeliveryPorts = Readonly<{
  /** Current direct platform authority, including the recipient account lifecycle. */
  checkGrant(accountId: string, deadline: number): Promise<boolean>;
  checkViewer(actor: Actor, deadline: number): Promise<boolean>;
  /** Fence direct platform authority on the actual delivery transaction. */
  lockGrant(client: Client, accountId: string, occurredAt: string): Promise<boolean>;
  /** Check the native target and Geo visibility. Background work has no viewer credential. */
  discloseTarget(
    condition: GeoSubscriptionCondition,
    change: GeoSubscriptionTransition,
    viewer: Actor | null,
    deadline: number,
  ): Promise<GeoNoticeTarget | null>;
}>;

type DeliveryDeps = Readonly<{ pool: Pool; clock?: KernelClock; ports: GeoSubscriptionDeliveryPorts }>;

async function enrolledCondition(
  client: Client,
  route: number,
  accountId: string,
  context: GeoNoticeContext,
  after?: string,
): Promise<GeoSubscriptionCondition | null> {
  const row = await client.query<{ condition: GeoSubscriptionCondition }>(
    `SELECT condition FROM library.geo_subscription
      WHERE route=$1 AND account_id=$2 AND subscription_id=$3 AND revision=$4 AND state='active'
        AND ($5::timestamptz IS NULL OR enrolled_at<$5::timestamptz)`,
    [route, accountId, context.subscriptionId, context.subscriptionRevision, after ?? null],
  );
  return row.rows[0]?.condition ?? null;
}

export function createGeoSubscriptionDelivery({ pool, clock, ports }: DeliveryDeps) {
  async function deliver(
    recipient: GeoSubscriptionRecipient,
    change: GeoSubscriptionTransition,
    occurredAt: string,
    occurrenceKey: string,
    deadline: number,
  ): Promise<void> {
    const route = routeOf(recipient.accountId);
    if (route === null || routeOf(recipient.subscriptionId) !== route) throw new TypeError('Invalid Geo recipient');
    const context = {
      ...change,
      subscriptionId: recipient.subscriptionId,
      subscriptionRevision: recipient.revision,
    };
    const sourceId = derivedId(
      recipient.subscriptionId,
      ['geo', recipient.revision, change.targetKind, change.targetId, occurrenceKey, change.transition].join(':'),
      route,
    );
    const noticeId = derivedId(recipient.accountId, `geo_subscription:${sourceId}`, route);
    const readable =
      (await ports.checkGrant(recipient.accountId, deadline)) &&
      (await ports.discloseTarget(recipient.condition, change, null, deadline)) !== null;
    await finalizeGeoNotice(
      pool,
      { recipientId: recipient.accountId, noticeId, sourceId, createdAt: new Date(occurredAt), readable, context },
      deadline,
      async (client) =>
        (await ports.lockGrant(client, recipient.accountId, occurredAt)) &&
        (await enrolledCondition(client, route, recipient.accountId, context, occurredAt)) !== null,
      clock,
    );
  }

  const disclose: GeoNoticeDisclosure = async (actor, _sourceId, deadline, context) => {
    if (actor.kind !== 'account') return null;
    const accountId = actor.accountId;
    const route = routeOf(accountId);
    if (route === null || routeOf(context.subscriptionId) !== route) return null;
    if (!(await ports.checkViewer(actor, deadline))) return null;
    const readEnrollment = () =>
      withConnection(pool, (client) => enrolledCondition(deadlineClient(client, deadline), route, accountId, context));
    const condition = await readEnrollment();
    if (condition === null) return null;
    const target = await ports.discloseTarget(condition, context, actor, deadline);
    if (target === null || !(await ports.checkViewer(actor, deadline)) || (await readEnrollment()) === null)
      return null;
    return { transition: context.transition, target };
  };

  return { deliver, disclose };
}
