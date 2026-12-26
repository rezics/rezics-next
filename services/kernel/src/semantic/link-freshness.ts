import type { Pool, PoolClient } from 'pg';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import { preparedStatementClient } from '../database/native-source-query.ts';
import { BATCH_ENVELOPES, readUnaffectingProjectionSuffixes } from '../events/log.ts';
import { LINKS_PROJECTED, RELATION_PUBLICATION_PROGRESS } from './events.ts';
import { detailLinksUnaffected, linksUnaffected } from './link-projection-inputs.ts';
import { deadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { SessionComponent } from '../tokens/session.ts';
import type { MissingCheckpointOwner, SubjectLinkWaitReason } from './contract/subject-errors.ts';
import readLinkCheckpoint from './read-link-checkpoint.sql';
import readRelatedCoverage from './links-read-related-coverage.sql';
import readBatchCoverage from './work-release-cards-coverage.sql';
import readPendingMember from './links-read-pending-member.sql';
import prioritizeReads from './links-prioritize-reads.sql';
import readProjectionPending from './merge-read-projection-pending.sql';
import { withReadStatement, withReadTransaction } from './read.ts';
import { importCatalogueLinkTraceEnabled, writeImportCatalogueLinkTrace } from './import-catalogue-link-trace.ts';

export const FRESHNESS_WAIT_MS = 2_000;
export const FRESHNESS_POLL_MS = 100;
export const LINKS_CONSUMER = 'semantic_links';
export type RelatedLinkCoverage = boolean | 'scope';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type YieldAdmission = <T>(wait: () => Promise<T>) => Promise<T>;
type LinkPollOptions = {
  members?: readonly string[];
  yieldAdmission?: YieldAdmission | undefined;
  observeWait?: ((reason: SubjectLinkWaitReason) => void) | undefined;
  observeMissing?: boolean;
  anchor?: SessionComponent | undefined;
  scope?: boolean;
};

export async function pendingMergeSources(
  pool: Pool,
  members: readonly string[],
  deadline = deadlineFor(FRESHNESS_WAIT_MS),
): Promise<string[]> {
  const routes: number[] = [];
  const ids: string[] = [];
  for (const id of new Set(members)) {
    const route = routeOf(id);
    if (route === null) continue;
    routes.push(route);
    ids.push(id);
  }
  if (!ids.length) return [];
  // Read all scanned holders on one fresh snapshot per poll. A page can
  // span as many source homes as rows even when every link has settled.
  const pending = await withReadTransaction(
    pool,
    (client) => readProjectionPending.run(client, { routes, members: ids }),
    deadline,
  );
  return pending.map((row) => row.member_id);
}

type Behind = Awaited<ReturnType<typeof readLinkCheckpoint.run>>[number];

type CheckpointTrace = { partition: number; epoch: number; after: string; through: string; observedAtMs: number };
const tracedCheckpoints = new Set<string>();
let checkpointTracePending = false;

function traceWalkCheckpoint(pool: Pool, home: number, trace: CheckpointTrace, deadline: number): void {
  const { partition, epoch, after, through } = trace;
  const key = [partition, epoch, after, through].join('/');
  if (checkpointTracePending || tracedCheckpoints.size >= 12 || tracedCheckpoints.has(key)) return;
  tracedCheckpoints.add(key);
  checkpointTracePending = true;
  // This independent diagnostic read can neither extend the wait nor change its result.
  void withBoundedReadConnection(pool, Math.min(deadline, deadlineFor(75)), (client) =>
    client.query(
      `SELECT checkpoint.updated_at AS "checkpointUpdatedAt", lag.observed_at AS "scanObservedAt",
              lag.oldest_pending_at AS "oldestPendingAt",
              (SELECT json_agg(events ORDER BY events.position::bigint, events.event_seq) FROM (
                SELECT position::text, type, event_seq, event_count
                FROM core.outbox WHERE partition_no=$1 AND epoch=$2 AND position > $3 AND position <= $4
                ORDER BY core.outbox.position, event_seq LIMIT 20
              ) events) AS events
       FROM (SELECT 1) AS observed
       LEFT JOIN core.consumer_checkpoint AS checkpoint ON checkpoint.partition_no=$1 AND checkpoint.consumer=$5
       LEFT JOIN core.consumer_lag AS lag ON lag.consumer=$5`,
      [partition, epoch, after, through, LINKS_CONSUMER],
    ),
  )
    .then(({ rows }) => writeImportCatalogueLinkTrace({ channel: 'checkpoint', home, ...trace, status: rows[0] }))
    .catch(() => {})
    .finally(() => {
      checkpointTracePending = false;
    });
}

function checkpointWaitReason(row: Behind, subject: string): SubjectLinkWaitReason {
  const home = row.partition_no === partitionOf(routeOf(subject)!) ? 'local' : 'foreign';
  if (row.checkpoint_epoch === null && String(row.position) === '0') return `${home}-checkpoint-zero-position`;
  if (home === 'foreign' && row.first_present !== null && row.checkpoint_position === null) {
    let owner: MissingCheckpointOwner;
    if (row.owner_state === null) owner = 'absent';
    else if (row.owner_state !== 'active') owner = 'inactive';
    else if (row.owner_epoch !== row.epoch) owner = 'epoch';
    else if (String(row.owner_position) === '0') owner = 'empty';
    else owner = row.owner_behind ? 'behind' : 'covers';
    const source = row.partition_no === 0 ? 'global' : 'nonroot';
    const first = row.first_present ? 'present' : 'absent';
    const scan =
      row.scan_since_first === null
        ? row.scan_recorded
          ? 'recorded'
          : 'unseen'
        : row.scan_since_first
          ? 'since-first'
          : 'before-first';
    const effects = row.effects_covers ? 'covers' : row.effects_registered ? 'behind' : 'absent';
    return `foreign-checkpoint-missing/${source}/required-positive/owner-${owner}/first-${first}/scan-${scan}/effects-${effects}`;
  }
  if (row.checkpoint_position === null) return `${home}-checkpoint-missing`;
  if (row.checkpoint_epoch === null) return `${home}-checkpoint-uninitialized`;
  if (row.checkpoint_epoch !== row.epoch) return `${home}-checkpoint-epoch`;
  return `${home}-checkpoint-position`;
}

function linkRequirements(components: readonly SessionComponent[], observeMissing: boolean) {
  return {
    consumer: LINKS_CONSUMER,
    observe_missing: observeMissing,
    partitions: components.map((component) => component.partition),
    epochs: components.map((component) => component.epoch),
    positions: components.map((component) => component.position),
  };
}

/** Check every caller component and pending merge on the supplied authorized snapshot. */
export async function subjectLinksCovered(
  client: PoolClient,
  seen: readonly SessionComponent[],
  subject: string,
  observeMissing = false,
  anchor?: SessionComponent,
  observe?: (reason: SubjectLinkWaitReason) => void,
  observeCheckpoint?: (checkpoint: CheckpointTrace) => void,
  scope: 'partition' | 'public-detail' = 'partition',
): Promise<boolean> {
  observe?.('checkpoint-deadline');
  const route = routeOf(subject)!;
  const requirements = linkRequirements(anchor ? [...seen, anchor] : seen, observeMissing);
  if (!requirements.partitions.length) {
    observe?.('merge-deadline');
    const pending = await readPendingMember.run(client, { route, subject_id: subject });
    observe?.(pending === null ? 'deadline' : 'merge');
    return pending === null;
  }
  const transport = preparedStatementClient(
    client,
    readLinkCheckpoint['~standard'].query.text,
    'semantic_subject_link_checkpoint_v3',
  );
  const localAnchor = anchor?.partition === partitionOf(route) ? anchor : undefined;
  const [first, afterAnchor] = await readLinkCheckpoint.run(transport, {
    ...requirements,
    anchor_epoch: localAnchor?.epoch ?? 0,
    anchor_position: localAnchor?.position ?? 0n,
    suffix_limit: BATCH_ENVELOPES,
    route,
    subject_id: subject,
  });
  if (!first || first.partition_no === null) {
    observe?.(first ? 'merge' : 'deadline');
    return !first;
  }
  let behind: Behind | undefined = first;
  if (
    localAnchor &&
    first.can_check_suffix &&
    first.checkpoint_position !== null &&
    (await readUnaffectingProjectionSuffixes(
      client,
      [{ ...localAnchor, after: BigInt(first.checkpoint_position), through: localAnchor.position }],
      scope === 'public-detail' && !seen.length && !observeMissing
        ? (envelopes) => detailLinksUnaffected(subject, envelopes)
        : linksUnaffected,
    ))
  )
    behind = afterAnchor;
  if (behind) {
    const reason = checkpointWaitReason(behind, subject);
    observe?.(reason);
    const { partition_no: partition, epoch, position, checkpoint_position: after } = behind;
    if (
      observeCheckpoint &&
      reason === 'foreign-checkpoint-position' &&
      typeof partition === 'number' &&
      typeof epoch === 'number' &&
      position != null &&
      after != null
    )
      observeCheckpoint({
        partition,
        epoch,
        after: String(after),
        through: String(position),
        observedAtMs: Date.now(),
      });
    return false;
  }
  observe?.(first.pending_merge ? 'merge' : 'deadline');
  return !first.pending_merge;
}

/** Public relation pages can certify all requested Link work for the exact displayed Subject. */
export async function readRelatedLinkCoverage(
  client: PoolClient,
  seen: readonly SessionComponent[],
  subject: string,
): Promise<RelatedLinkCoverage> {
  const transport = preparedStatementClient(
    client,
    readRelatedCoverage['~standard'].query.text,
    'semantic_related_link_coverage_v1',
  );
  const observed = await readRelatedCoverage.run(transport, {
    consumer: LINKS_CONSUMER,
    partitions: seen.map(({ partition }) => partition),
    epochs: seen.map(({ epoch }) => epoch),
    positions: seen.map(({ position }) => position),
    subject,
    route: routeOf(subject)!,
    tail_limit: BATCH_ENVELOPES,
    maintenance: [LINKS_PROJECTED, RELATION_PUBLICATION_PROGRESS],
  });
  return observed?.coverage === 'scope' ? 'scope' : observed?.coverage === 'checkpoint';
}

async function pollSubjectLinkCoverage(
  pool: Pool,
  seen: readonly SessionComponent[],
  subject: string | readonly string[],
  deadline = deadlineFor(FRESHNESS_WAIT_MS),
  { members = [], yieldAdmission, observeWait, observeMissing = false, anchor, scope = false }: LinkPollOptions = {},
): Promise<RelatedLinkCoverage> {
  const pollingStarted = Date.now();
  let requestedPriority = false;
  let lastObservation: SubjectLinkWaitReason = 'deadline';
  let checkpoint: CheckpointTrace | undefined;
  const observeCheckpoint =
    observeMissing && anchor && importCatalogueLinkTraceEnabled()
      ? (observation: CheckpointTrace) => {
          checkpoint = observation;
        }
      : undefined;
  const unfinished = () => {
    observeWait?.(lastObservation);
    return false;
  };
  const readPoll = anchor ? withReadTransaction : withReadStatement;
  try {
    while (Date.now() < deadline) {
      checkpoint = undefined;
      const covered = await readPoll(
        pool,
        async (client) => {
          if (typeof subject !== 'string') {
            const result = await readBatchCoverage.run(client, {
              ...linkRequirements(seen, false),
              routes: subject.map((id) => routeOf(id)!),
              subjects: [...subject],
            });
            return result?.covered === true;
          }
          return scope
            ? readRelatedLinkCoverage(client, seen, subject)
            : subjectLinksCovered(
                client,
                seen,
                subject,
                observeMissing,
                anchor,
                (reason) => {
                  lastObservation = reason;
                },
                observeCheckpoint,
              );
        },
        deadline,
      );
      const pendingMembers = covered && members.length ? await pendingMergeSources(pool, members, deadline) : [];
      if (covered && pendingMembers.length === 0) return covered;
      if (pendingMembers.length) lastObservation = 'merge';
      // Only the authorized full read supplies an anchor. The hint carries no
      // subject or viewer identity and never establishes checkpoint coverage.
      const remaining = deadline - Date.now();
      if (remaining < FRESHNESS_POLL_MS) return unfinished();
      if (checkpoint && anchor) traceWalkCheckpoint(pool, anchor.partition, checkpoint, deadline);
      if (anchor && !covered && lastObservation !== 'merge' && !requestedPriority) {
        requestedPriority = await withBoundedCommandConnection(
          pool,
          Math.min(deadline, Date.now() + FRESHNESS_POLL_MS),
          (client) => prioritizeReads.run(client, linkRequirements([...seen, anchor], observeMissing)),
        ).then(
          () => true,
          () => false,
        );
        if (deadline - Date.now() < FRESHNESS_POLL_MS) return unfinished();
      }
      // Poll on the request's cadence so query time does not accumulate into a last transaction at the deadline.
      // A slow query or reacquired permit skips missed ticks instead of issuing a burst of catch-up reads.
      const now = Date.now();
      const nextPoll =
        pollingStarted + (Math.floor((now - pollingStarted) / FRESHNESS_POLL_MS) + 1) * FRESHNESS_POLL_MS;
      if (nextPoll >= deadline) return unfinished();
      const wait = () => sleep(Math.max(0, nextPoll - Date.now()));
      await (yieldAdmission ? yieldAdmission(wait) : wait());
    }
    return unfinished();
  } catch (error) {
    if (error instanceof AccessUnavailableError && error.reason === 'deadline') return unfinished();
    throw error;
  }
}

export async function linksCaughtUp(
  pool: Pool,
  seen: readonly SessionComponent[],
  subject: string,
  deadline = deadlineFor(FRESHNESS_WAIT_MS),
  members: readonly string[] = [],
  yieldAdmission?: YieldAdmission,
  observeWait?: (reason: SubjectLinkWaitReason) => void,
  observeMissing = false,
  anchor?: SessionComponent,
): Promise<boolean> {
  return (
    (await pollSubjectLinkCoverage(pool, seen, subject, deadline, {
      members,
      yieldAdmission,
      observeWait,
      observeMissing,
      anchor,
    })) === true
  );
}

// Leave at least half of the remaining request budget for authorization and the read.
export function subjectLinkWaitDeadline(deadline: number): number {
  const started = Date.now();
  return Math.min(started + FRESHNESS_WAIT_MS, started + (deadline - started) / 2);
}

export function waitForSubjectLinks(
  pool: Pool,
  seen: readonly SessionComponent[],
  subject: string,
  deadline: number,
  members: readonly string[] = [],
  yieldAdmission?: YieldAdmission,
  observeWait?: (reason: SubjectLinkWaitReason) => void,
  observeMissing = false,
  anchor?: SessionComponent,
): Promise<boolean> {
  return linksCaughtUp(
    pool,
    seen,
    subject,
    subjectLinkWaitDeadline(deadline),
    members,
    yieldAdmission,
    observeWait,
    observeMissing,
    anchor,
  );
}

export function waitForRelatedSubjectLinks(
  pool: Pool,
  seen: readonly SessionComponent[],
  subject: string,
  deadline: number,
  members: readonly string[] = [],
): Promise<RelatedLinkCoverage> {
  return pollSubjectLinkCoverage(pool, seen, subject, subjectLinkWaitDeadline(deadline), { members, scope: true });
}

/** Poll one session cut and all selected subject barriers within the ordinary wait budget. */
export async function waitForSubjectBatchLinks(
  pool: Pool,
  seen: readonly SessionComponent[],
  subjects: readonly string[],
  deadline: number,
): Promise<boolean> {
  return (await pollSubjectLinkCoverage(pool, seen, subjects, subjectLinkWaitDeadline(deadline))) === true;
}
