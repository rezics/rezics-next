import { Value } from 'typebox/value';
import { AccessUnavailableError, CommandUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition, type Partition } from '../partition/partition.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import checkOpening from './check-opening-publication.sql';
import { CONTENT_EVENTS } from './events.ts';
import readEvent from './read-opening-publication-event.sql';
import {
  ContentNotFoundError,
  readPostMetadata,
  type ContentReadDependencies,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';

const postPublished = 'com.rezics.content.post.published.v1';
type Event = Awaited<ReturnType<typeof readEvent.run>>[number];

export type PublicOpeningPublicationLocator = Readonly<{
  partition: number;
  epoch: number;
  position: string;
  eventId: string;
}>;

export type PublicOpeningPublication = Readonly<{
  accountId: string;
  sourceEventId: string;
  postId: string;
  occurredAt: string;
}>;

function sameEvent(before: Event, after: Event | undefined): boolean {
  return (
    after !== undefined &&
    before.transaction_id === after.transaction_id &&
    before.event_seq === after.event_seq &&
    before.occurred_at === after.occurred_at &&
    before.subject === after.subject &&
    Value.Equal(before.data, after.data)
  );
}

function sameHome(earlier: Partition, later: Partition): boolean {
  return (
    later.writeState === 'active' &&
    earlier.partitionNo === later.partitionNo &&
    earlier.node === later.node &&
    earlier.epoch === later.epoch &&
    earlier.position <= later.position
  );
}

function concealed(error: unknown): boolean {
  return error instanceof ContentNotFoundError || (error instanceof ProblemError && error.code === 'not_found');
}

/** Resolve one committed publication using the native Realm-aware Content Access composition. */
export async function readPublicOpeningPublication(
  dependencies: ContentReadDependencies,
  locator: PublicOpeningPublicationLocator,
  context: Readonly<{ deadline: number }>,
): Promise<PublicOpeningPublication | null> {
  const { partition, epoch, position, eventId } = locator;
  if (
    !Number.isInteger(partition) ||
    partition < 0 ||
    partition >= PARTITIONS ||
    !Number.isSafeInteger(epoch) ||
    epoch < 1 ||
    epoch > 2147483647 ||
    !/^[0-9]{1,19}$/.test(position) ||
    BigInt(position) < 1n ||
    BigInt(position) > 9223372036854775807n ||
    routeOf(eventId) === null
  )
    return null;
  const { deadline } = context;
  if (!Number.isFinite(deadline)) throw new AccessUnavailableError('deadline');
  requireAccessDeadline(deadline);
  const eventKey = { partition_no: partition, epoch, position: BigInt(position), event_id: eventId };
  const source = await withBoundedReadOnlyTransaction(
    dependencies.pool,
    deadline,
    async (client) => {
      const home = await readPartition(client, partition);
      if (!home) throw new CommandUnavailableError('contention', partition);
      if (home.writeState !== 'active') throw new CommandUnavailableError(home.writeState, partition, home.movedTo);
      if (home.epoch < epoch || (home.epoch === epoch && home.position < eventKey.position)) return null;
      const events = await readEvent.run(client, eventKey);
      const event = events[0];
      if (events.length !== 1 || !event || !Value.Check(CONTENT_EVENTS()[postPublished], event.data)) return null;

      const { threadId, itemId, revisionId, actorId } = event.data;
      const route = routeOf(threadId);
      if (
        route === null ||
        partitionOf(route) !== partition ||
        routeOf(itemId) !== route ||
        routeOf(revisionId) !== route ||
        routeOf(actorId) === null ||
        event.subject !== itemId
      )
        return null;
      const openingKey = {
        route,
        thread_id: threadId,
        post_id: itemId,
        revision_id: revisionId,
        author_id: actorId,
        transaction_id: event.transaction_id,
      };
      return (await checkOpening.run(client, openingKey))?.found === true ? { event, home, openingKey } : null;
    },
    { deadlineError: () => new AccessUnavailableError('deadline') },
  );
  if (!source) return null;

  const { thread_id: threadId, post_id: postId, revision_id: revisionId, author_id: accountId } = source.openingKey;
  const matches = (post: NativePostMetadata | null) =>
    post?.documentKind === 'opening' && post.visibility === 'published' && post.authorId === accountId;
  let retain: Parameters<RetainContentRead<NativePostMetadata>>[0] | undefined;
  let sawDisclosure = false;
  try {
    const before = await readPostMetadata(
      dependencies,
      threadId,
      postId,
      { actor: { kind: 'anonymous' }, deadline },
      revisionId,
      (current) => {
        retain = current;
      },
    );
    if (!sameHome(source.home, before.anchor.partition)) throw new CommandUnavailableError('contention', partition);
    if (!retain || !matches(before.value)) return null;
    sawDisclosure = true;

    // Recheck the committed original inside the existing final source snapshot.
    let originalCurrent = false;
    const after = await retain(async (client) => {
      const events = await readEvent.run(client, eventKey);
      originalCurrent =
        events.length === 1 &&
        sameEvent(source.event, events[0]) &&
        (await checkOpening.run(client, source.openingKey))?.found === true;
    });
    if (!originalCurrent || !matches(after.value) || !sameHome(before.anchor.partition, after.anchor.partition))
      throw new CommandUnavailableError('contention', partition);
    return { accountId, sourceEventId: eventId, postId, occurredAt: source.event.occurred_at };
  } catch (error) {
    if (!concealed(error)) throw error;
    if (sawDisclosure) throw new CommandUnavailableError('contention', partition);
    return null;
  }
}
