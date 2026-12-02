import { DBOS } from '@dbos-inc/dbos-sdk';
import { createHash } from 'node:crypto';
import { Value } from 'typebox/value';
import type { PoolClient } from 'pg';
import { COMMUNITY_EVENTS } from '../community/events.ts';
import { jsonParameter } from '../database/json.ts';
import type { NativeEffect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { WorkIntent } from '../work/client.ts';
import type { WorkContext } from '../work/registry.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import { workStepDeadline } from './collection-command-work.ts';
import {
  GEO_SUBSCRIPTION_CHANGED,
  GEO_SUBSCRIPTION_EVENTS,
  GEO_SUBSCRIPTION_SOURCE_CHANGED,
} from './geo-subscription-events.ts';

const WORKFLOW = 'library.geoSubscriptionReconcile';
const QUEUE = 'delivery';
const PUBLICATION_ADOPTED = 'com.rezics.community.publication.adopted.v1';
export const GEO_SUBSCRIPTION_WORK_PAGE_SIZE = 20;
const MAX_CURSOR_BYTES = 512;

export type GeoSubscriptionSourcePosition = Readonly<{
  partition: number;
  epoch: number;
  position: string;
  eventIndex: number;
  eventId: string;
  recordedAt: string;
}>;

type SourceChange = Readonly<{ kind: 'place' | 'activity'; targetId: string }> &
  (
    | Readonly<{ beforeVersionId: string | null; afterVersionId: string | null }>
    | {
        readonly beforeVersionId?: never;
        readonly afterVersionId?: never;
      }
  );
type Enrollment = Readonly<{ subscriptionId: string; revision: number }>;
type Source = SourceChange & {
  readonly source: GeoSubscriptionSourcePosition;
  readonly realmId?: string;
};
type PageCursor = { readonly after: string | null };
type PageBounds = Readonly<{ limit: number; deadline: number }>;

export type GeoSubscriptionWorkPorts = Readonly<{
  /** Resolve current membership and target disclosure for one bounded candidate page. */
  sourcePage(input: Source & PageCursor, bounds: PageBounds): Promise<string | null>;
  /** Establish the current active revision's silent baseline. */
  enrollmentPage(input: Enrollment & PageCursor, bounds: PageBounds): Promise<string | null>;
}>;

type WorkItem = ({ scope: 'source'; source: Source } | { scope: 'enrollment'; enrollment: Enrollment }) & PageCursor;

function workflowIntent(item: WorkItem): WorkIntent {
  const key =
    item.scope === 'source'
      ? `source:${item.source.source.partition}.${item.source.source.epoch}.${item.source.source.position}.${item.source.source.eventIndex}`
      : `enrollment:${item.enrollment.subscriptionId}:${item.enrollment.revision}`;
  const page = item.after === null ? 'start' : createHash('sha256').update(item.after).digest('hex');
  return {
    queue: QUEUE,
    workflowName: WORKFLOW,
    workflowId: `geo-subscription:${key}:${page}`,
    input: { accounts: [] },
    arguments: [item],
  };
}

/** One DBOS step owns one native page and checkpoints its opaque continuation. */
export async function runGeoSubscriptionWorkPage(
  ports: GeoSubscriptionWorkPorts,
  item: WorkItem,
  deadline: number,
): Promise<WorkItem | null> {
  const bounds = { limit: GEO_SUBSCRIPTION_WORK_PAGE_SIZE, deadline };
  const after =
    item.scope === 'source'
      ? await ports.sourcePage({ ...item.source, after: item.after }, bounds)
      : await ports.enrollmentPage({ ...item.enrollment, after: item.after }, bounds);
  if (after === null) return null;
  if (typeof after !== 'string' || !after || after === item.after || Buffer.byteLength(after) > MAX_CURSOR_BYTES)
    throw new TypeError('Geo subscription work returned an invalid continuation');
  return { ...item, after };
}

function checkedSource(event: CloudEvent, anchor: string) {
  const route = routeOf(anchor);
  const origin = /^urn:rezics:log:(0|[1-9][0-9]*)\.([1-9][0-9]*)$/.exec(event.source);
  const partition = Number(origin?.[1]);
  const epoch = Number(origin?.[2]);
  if (
    route === null ||
    partitionOf(route) !== partition ||
    !Number.isSafeInteger(epoch) ||
    epoch > 2147483647 ||
    routeOf(event.id) === null ||
    event.specversion !== '1.0' ||
    event.datacontenttype !== 'application/json' ||
    !/^\d{19}$/.test(event.sequence) ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(event.time) ||
    !Number.isFinite(Date.parse(event.time))
  )
    throw new TypeError('Invalid Geo subscription event source');
  const position = BigInt(event.sequence);
  if (position < 1n || position > 9223372036854775807n) throw new TypeError('Invalid Geo subscription event position');
  return { partition, epoch, position: position.toString() };
}

/** The native relay admits on the original transaction's partition/position/event index. */
async function readSource(
  tx: PoolClient,
  event: CloudEvent,
  anchor: string,
): Promise<GeoSubscriptionSourcePosition | null> {
  const source = checkedSource(event, anchor);
  const { rows } = await tx.query<{
    event_seq: number;
    event_count: number;
    payload_state: string;
    exact: boolean;
  }>(
    `SELECT event_seq, event_count, payload_state,
      (type=$5 AND subject=$6 AND data=$7::jsonb AND recorded_at=$8::timestamptz) AS exact
    FROM core.outbox WHERE partition_no=$1 AND epoch=$2 AND position=$3::bigint AND id=$4`,
    [
      source.partition,
      source.epoch,
      source.position,
      event.id,
      event.type,
      anchor,
      jsonParameter(event.data),
      event.time,
    ],
  );
  const row = rows[0];
  // History minimization can race the relay's released original envelope.
  if (rows.length === 1 && row?.payload_state === 'minimized') return null;
  if (
    rows.length !== 1 ||
    !row ||
    row.payload_state !== 'present' ||
    !row.exact ||
    !Number.isInteger(row.event_seq) ||
    row.event_seq < 0 ||
    !Number.isInteger(row.event_count) ||
    row.event_seq >= row.event_count ||
    row.event_count > 1000
  )
    throw new TypeError('Geo subscription event does not match its native outbox fact');
  return { ...source, eventIndex: row.event_seq, eventId: event.id, recordedAt: event.time };
}

export function createGeoSubscriptionWorkEffects(
  enqueue: (tx: PoolClient, intent: WorkIntent) => Promise<void>,
): NativeEffect[] {
  return [
    {
      name: 'library_geo_subscription_source',
      types: [GEO_SUBSCRIPTION_SOURCE_CHANGED],
      delivery: 'native',
      async admit(tx, event) {
        if (
          event.type !== GEO_SUBSCRIPTION_SOURCE_CHANGED ||
          !Value.Check(GEO_SUBSCRIPTION_EVENTS[event.type], event.data)
        )
          throw new TypeError('Invalid Geo subscription source event');
        const change = event.data as SourceChange;
        if (event.subject !== change.targetId) throw new TypeError('Geo subscription source identity mismatch');
        if (Object.hasOwn(change, 'beforeVersionId') !== Object.hasOwn(change, 'afterVersionId'))
          throw new TypeError('Geo subscription source version pair is incomplete');
        const source = await readSource(tx, event, change.targetId);
        if (source) await enqueue(tx, workflowIntent({ scope: 'source', source: { ...change, source }, after: null }));
      },
    },
    {
      name: 'library_geo_subscription_enrollment',
      types: [GEO_SUBSCRIPTION_CHANGED],
      delivery: 'native',
      async admit(tx, event) {
        if (event.type !== GEO_SUBSCRIPTION_CHANGED || !Value.Check(GEO_SUBSCRIPTION_EVENTS[event.type], event.data))
          throw new TypeError('Invalid Geo subscription enrollment event');
        const { subscriptionId, revision, state } = event.data as Enrollment & {
          state: 'active' | 'paused' | 'deleted';
        };
        const accountRoute = event.subject ? routeOf(event.subject) : null;
        if (!event.subject || accountRoute === null || routeOf(subscriptionId) !== accountRoute)
          throw new TypeError('Geo subscription enrollment identity mismatch');
        if (state !== 'active' || !(await readSource(tx, event, event.subject))) return;
        // Resolve the account from the current native subscription row. The event subject
        // and the stored query stay outside the SDK payload.
        await enqueue(
          tx,
          workflowIntent({ scope: 'enrollment', enrollment: { subscriptionId, revision }, after: null }),
        );
      },
    },
    {
      name: 'library_geo_subscription_publication',
      types: [PUBLICATION_ADOPTED],
      delivery: 'native',
      async admit(tx, event) {
        if (event.type !== PUBLICATION_ADOPTED || !Value.Check(COMMUNITY_EVENTS()[PUBLICATION_ADOPTED], event.data))
          throw new TypeError('Invalid Work publication event');
        const { realmId, subjectId, publicationId } = event.data;
        const route = routeOf(realmId);
        if (event.subject !== realmId || route === null || routeOf(publicationId) !== route)
          throw new TypeError('Work publication event identity mismatch');
        const source = await readSource(tx, event, realmId);
        if (!source) return;
        // The Realm partition owns this proof. Use the relay's current checkout for
        // the same exact decision seek as the Community publication consumer.
        const decision = await tx.query<{ adopted: boolean }>(
          `SELECT true AS adopted FROM community.publication
           WHERE route=$1 AND publication_id=$2 AND realm_id=$3 AND subject_id=$4 AND verdict='adopt'`,
          [route, publicationId, realmId, subjectId],
        );
        if (!decision.rows[0]?.adopted) return;
        await enqueue(
          tx,
          workflowIntent({
            scope: 'source',
            source: {
              kind: 'activity',
              targetId: subjectId,
              realmId,
              beforeVersionId: null,
              afterVersionId: publicationId,
              source,
            },
            after: null,
          }),
        );
      },
    },
  ];
}

export async function registerGeoSubscriptionWork(
  context: WorkContext,
  ports: GeoSubscriptionWorkPorts,
): Promise<void> {
  if (!context.addNativeEffects) throw new TypeError('Geo subscriptions require native effects admission');
  const { enqueueWorkIntent } = await import('../work/client.ts');
  const page = DBOS.registerStep((item: WorkItem) => runGeoSubscriptionWorkPage(ports, item, workStepDeadline()), {
    name: 'library.geoSubscriptionReconcilePage',
    ...COMMAND_STEP_RETRIES,
  });
  const continuation = DBOS.registerStep(
    async (item: WorkItem) => {
      const { workflowId } = workflowIntent(item);
      await context.client.enqueue(
        { workflowName: WORKFLOW, queueName: QUEUE, workflowID: workflowId, workflowIDReusePolicy: 'return-existing' },
        item,
      );
    },
    { name: 'library.geoSubscriptionReconcileContinue', ...COMMAND_STEP_RETRIES },
  );
  DBOS.registerWorkflow(
    async (item: WorkItem) => {
      const next = await page(item);
      if (next) await continuation(next);
    },
    { name: WORKFLOW },
  );
  context.addNativeEffects(
    createGeoSubscriptionWorkEffects((tx, intent) => enqueueWorkIntent(context.client, tx, intent)),
  );
}
