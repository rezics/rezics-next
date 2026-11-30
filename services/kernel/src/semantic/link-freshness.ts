import { observePageLinkCheckpoint } from './composed-link-preparation.ts';
import type { Pool, PoolClient } from 'pg';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { preparedStatementClient } from '../database/native-source-query.ts';
import { readUnaffectingProjectionSuffixes } from '../events/log.ts';
import { linksUnaffected } from './link-projection-inputs.ts';
import { RELATED_SUBJECT_BATCH_LIMIT } from './contract/subject-values.ts';
import { relatedSubjectKeys } from './related-subject-read.ts';
import { deadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { SessionComponent } from '../tokens/session.ts';
import type { MissingCheckpointOwner, SubjectLinkWaitReason } from './contract/subject-errors.ts';
import readLinkCheckpoint from './read-link-checkpoint.sql';
import readPendingMember from './links-read-pending-member.sql';
import prioritizeReads from './links-prioritize-reads.sql';
import readProjectionPending from './merge-read-projection-pending.sql';
import { withReadStatement, withReadTransaction } from './read.ts';

export const FRESHNESS_WAIT_MS = 2_000;
export const FRESHNESS_POLL_MS = 100;
const LINKS_CONSUMER = 'semantic_links';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type YieldAdmission = <T>(wait: () => Promise<T>) => Promise<T>;

export async function pendingMergeSources(
  pool: Pool,
  members: readonly string[],
  deadline = deadlineFor(FRESHNESS_WAIT_MS),
): Promise<string[]> {
  const keys = relatedSubjectKeys(members);
  if (!keys.routes.length) return [];
  return withReadTransaction(
    pool,
    async (client) => {
      const pending: string[] = [];
      for (let start = 0; start < keys.routes.length; start += RELATED_SUBJECT_BATCH_LIMIT) {
        const end = start + RELATED_SUBJECT_BATCH_LIMIT;
        const found = await readProjectionPending.run(client, {
          routes: keys.routes.slice(start, end),
          members: keys.subject_ids.slice(start, end),
        });
        pending.push(...found.map((row) => row.member_id));
      }
      return pending;
    },
    deadline,
  );
}

type Behind = NonNullable<Awaited<ReturnType<typeof readLinkCheckpoint.run>>>;

async function coversSubjectAnchor(client: PoolClient, behind: Behind, anchor: SessionComponent): Promise<boolean> {
  if (
    behind.partition_no !== anchor.partition ||
    behind.epoch !== anchor.epoch ||
    behind.checkpoint_epoch !== anchor.epoch ||
    behind.checkpoint_position === null
  )
    return false;
  const suffix = { ...anchor, after: BigInt(behind.checkpoint_position), through: anchor.position };
  return readUnaffectingProjectionSuffixes(client, [suffix], linksUnaffected);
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
): Promise<boolean> {
  observe?.('checkpoint-deadline');
  const transport = preparedStatementClient(
    client,
    readLinkCheckpoint['~standard'].query.text,
    'semantic_subject_link_checkpoint_v3',
  );
  const requirements = linkRequirements(anchor ? [...seen, anchor] : seen, observeMissing);
  const checkpoint = (input: ReturnType<typeof linkRequirements>, includePending: boolean) =>
    readLinkCheckpoint.run(transport, {
      ...input,
      include_pending: includePending,
      route: routeOf(subject)!,
      subject_id: subject,
    });
  let behind = requirements.partitions.length ? await checkpoint(requirements, true) : null;
  // The same statement probes for an unfinished merge when every required checkpoint is covered.
  // Only a trailing Subject anchor can need an independent proof of the unprocessed events.
  if (requirements.partitions.length && (!behind || behind.pending_merge || !anchor)) {
    observe?.(behind?.pending_merge ? 'merge' : behind ? checkpointWaitReason(behind, subject) : 'deadline');
    return behind === null;
  }
  // Only the detail reader supplies its authorized Subject home anchor. A positive link
  // checkpoint plus a complete suffix classified by the same link worker proves there is no outstanding link work.
  if (
    behind &&
    anchor &&
    anchor.partition === partitionOf(routeOf(subject)!) &&
    (await coversSubjectAnchor(client, behind, anchor))
  ) {
    const otherRequirements = linkRequirements(
      seen.filter(
        (component) =>
          component.partition !== anchor.partition ||
          component.epoch !== anchor.epoch ||
          component.position > anchor.position,
      ),
      observeMissing,
    );
    behind = otherRequirements.partitions.length ? await checkpoint(otherRequirements, false) : null;
  }
  if (behind) {
    observe?.(checkpointWaitReason(behind, subject));
    return false;
  }
  observe?.('merge-deadline');
  const pending = await readPendingMember.run(client, { route: routeOf(subject)!, subject_id: subject });
  observe?.(pending === null ? 'deadline' : 'merge');
  return pending === null;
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
  const pollingStarted = Date.now();
  let requestedPriority = false;
  let lastObservation: SubjectLinkWaitReason = 'deadline';
  const unfinished = () => {
    observeWait?.(lastObservation);
    return false;
  };
  const readPoll = anchor ? withReadTransaction : withReadStatement;
  try {
    while (Date.now() < deadline) {
      const poll = (until: number) =>
        readPoll(
          pool,
          (client) =>
            subjectLinksCovered(client, seen, subject, observeMissing, anchor, (reason) => {
              lastObservation = reason;
            }),
          until,
        );
      const covered =
        !anchor && !observeMissing && !observeWait && members.length === 0
          ? await observePageLinkCheckpoint(pool, subject, seen, deadline, poll)
          : await poll(deadline);
      const pendingMembers = covered && members.length ? await pendingMergeSources(pool, members, deadline) : [];
      if (covered && pendingMembers.length === 0) return true;
      if (pendingMembers.length) lastObservation = 'merge';
      // Only the authorized full read supplies an anchor. The hint carries no
      // subject or viewer identity and never establishes checkpoint coverage.
      const remaining = deadline - Date.now();
      if (remaining < FRESHNESS_POLL_MS) return unfinished();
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
