import { Value } from 'typebox/value';
import { AccessUnavailableError, CommandUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition, type Partition } from '../partition/partition.ts';
import type { AccessClient } from '../request/access.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import checkPublication from './check-opening-publication.sql';
import checkTakedown from './check-opening-takedown-decision.sql';
import { CONTENT_EVENTS } from './events.ts';
import { MODERATION_EVENTS } from './moderation-events.ts';
import readEvent from './read-opening-publication-event.sql';
import readTakedownEvent from './read-opening-takedown-event.sql';
import {
  ContentNotFoundError,
  readPostMetadata,
  type ContentReadDependencies,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';

const postPublished = 'com.rezics.content.post.published.v1';
const postTakenDown = 'com.rezics.content.moderation.takedown.v1';
const maxBigint = 9223372036854775807n;

type Event = Awaited<ReturnType<typeof readEvent.run>>[number];
type EventKey = Readonly<{ partition_no: number; epoch: number; position: bigint; event_id: string }>;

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

export type PublicPostPublication = PublicOpeningPublication & Readonly<{ documentKind: 'opening' | 'reply' }>;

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

function eventKeyFor(locator: PublicOpeningPublicationLocator): EventKey | null {
  const { partition, epoch, position, eventId } = locator;
  if (
    !Number.isInteger(partition) ||
    partition < 0 ||
    partition >= PARTITIONS ||
    !Number.isSafeInteger(epoch) ||
    epoch < 1 ||
    epoch > 2147483647 ||
    typeof position !== 'string' ||
    !/^[0-9]{1,19}$/.test(position) ||
    routeOf(eventId) === null
  )
    return null;
  const parsed = BigInt(position);
  if (parsed < 1n || parsed > maxBigint) return null;
  return { partition_no: partition, epoch, position: parsed, event_id: eventId };
}

async function activeHome(client: AccessClient, partition: number): Promise<Partition> {
  const home = await readPartition(client, partition);
  if (!home) throw new CommandUnavailableError('contention', partition);
  if (home.writeState !== 'active') throw new CommandUnavailableError(home.writeState, partition, home.movedTo);
  return home;
}

function homeIncludes(home: Partition, eventKey: EventKey): boolean {
  return home.epoch > eventKey.epoch || (home.epoch === eventKey.epoch && home.position >= eventKey.position);
}

async function readPostOriginal(client: AccessClient, eventKey: EventKey, requirePublic: boolean) {
  const events = await readEvent.run(client, eventKey);
  const event = events[0];
  if (
    events.length !== 1 ||
    !event ||
    typeof event.occurred_at !== 'string' ||
    !Value.Check(CONTENT_EVENTS()[postPublished], event.data)
  )
    return null;
  const { threadId, itemId, revisionId, actorId } = event.data;
  const route = routeOf(threadId);
  if (
    route === null ||
    partitionOf(route) !== eventKey.partition_no ||
    routeOf(itemId) !== route ||
    routeOf(revisionId) !== route ||
    routeOf(actorId) === null ||
    event.subject !== itemId
  )
    return null;
  const postKey = {
    route,
    thread_id: threadId,
    post_id: itemId,
    revision_id: revisionId,
    author_id: actorId,
    transaction_id: event.transaction_id,
    require_public: requirePublic,
  };
  const documentKind = (await checkPublication.run(client, postKey))?.document_kind;
  return documentKind === 'opening' || documentKind === 'reply'
    ? { event, postKey, occurredAt: event.occurred_at, documentKind }
    : null;
}

async function readOpeningOriginal(client: AccessClient, eventKey: EventKey, requirePublic: boolean) {
  const original = await readPostOriginal(client, eventKey, requirePublic);
  return original?.documentKind === 'opening' ? { openingKey: original.postKey } : null;
}

/** Resolve an opening while retaining the opening-only source contract. */
export async function readPublicOpeningPublication(
  dependencies: ContentReadDependencies,
  locator: PublicOpeningPublicationLocator,
  context: Readonly<{ deadline: number }>,
): Promise<PublicOpeningPublication | null> {
  const publication = await readPublicPublication(dependencies, locator, context, true);
  if (!publication) return null;
  const { accountId, sourceEventId, postId, occurredAt } = publication;
  return { accountId, sourceEventId, postId, occurredAt };
}

/** Resolve the committed publication and current anonymous access to an opening or reply. */
export function readPublicPostPublication(
  dependencies: ContentReadDependencies,
  locator: PublicOpeningPublicationLocator,
  context: Readonly<{ deadline: number }>,
): Promise<PublicPostPublication | null> {
  return readPublicPublication(dependencies, locator, context, false);
}

async function readPublicPublication(
  dependencies: ContentReadDependencies,
  locator: PublicOpeningPublicationLocator,
  context: Readonly<{ deadline: number }>,
  openingOnly: boolean,
): Promise<PublicPostPublication | null> {
  const eventKey = eventKeyFor(locator);
  if (!eventKey) return null;
  const { partition_no: partition, event_id: eventId } = eventKey;
  const { deadline } = context;
  if (!Number.isFinite(deadline)) throw new AccessUnavailableError('deadline');
  requireAccessDeadline(deadline);
  const source = await withBoundedReadOnlyTransaction(
    dependencies.pool,
    deadline,
    async (client) => {
      const home = await activeHome(client, partition);
      if (!homeIncludes(home, eventKey)) return null;
      const original = await readPostOriginal(client, eventKey, true);
      return original && (!openingOnly || original.documentKind === 'opening') ? { ...original, home } : null;
    },
    { deadlineError: () => new AccessUnavailableError('deadline') },
  );
  if (!source) return null;

  const { thread_id: threadId, post_id: postId, revision_id: revisionId, author_id: accountId } = source.postKey;
  const { documentKind } = source;
  const matches = (post: NativePostMetadata | null) =>
    post?.documentKind === documentKind &&
    post.id === postId &&
    post.threadId === threadId &&
    post.revisionId === revisionId &&
    post.visibility === 'published' &&
    post.authorId === accountId;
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
        (await checkPublication.run(client, source.postKey))?.document_kind === documentKind;
    });
    if (!originalCurrent || !matches(after.value) || !sameHome(before.anchor.partition, after.anchor.partition))
      throw new CommandUnavailableError('contention', partition);
    return { accountId, sourceEventId: eventId, postId, occurredAt: source.occurredAt, documentKind };
  } catch (error) {
    if (!concealed(error)) throw error;
    if (sawDisclosure) throw new CommandUnavailableError('contention', partition);
    return null;
  }
}

export type OpeningPublicationTakedown = Readonly<{
  accountId: string;
  publication: PublicOpeningPublicationLocator;
  correctionEventId: string;
  reason: 'source_withdrawn';
}>;

/** Read the retained author publication and exact committed decision in one native snapshot. */
export async function readOpeningPublicationTakedown(
  dependencies: Pick<ContentReadDependencies, 'pool'>,
  input: Readonly<{ publication: PublicOpeningPublicationLocator; takedown: PublicOpeningPublicationLocator }>,
  context: Readonly<{ deadline: number }>,
): Promise<OpeningPublicationTakedown | null> {
  const publication = eventKeyFor(input.publication);
  const takedown = eventKeyFor(input.takedown);
  if (
    !publication ||
    !takedown ||
    publication.partition_no !== takedown.partition_no ||
    takedown.epoch < publication.epoch ||
    takedown.position <= publication.position
  )
    return null;
  const { deadline } = context;
  if (!Number.isFinite(deadline)) throw new AccessUnavailableError('deadline');
  requireAccessDeadline(deadline);
  return withBoundedReadOnlyTransaction(
    dependencies.pool,
    deadline,
    async (client) => {
      const home = await activeHome(client, publication.partition_no);
      if (!homeIncludes(home, publication) || !homeIncludes(home, takedown)) return null;
      const events = await readTakedownEvent.run(client, takedown);
      const event = events[0];
      if (
        events.length !== 1 ||
        !event ||
        !Value.Check(MODERATION_EVENTS[postTakenDown], event.data) ||
        event.data.targetKind !== 'post' ||
        event.data.securityRevision.length > 19 ||
        BigInt(event.data.securityRevision) > maxBigint
      )
        return null;

      const original = await readOpeningOriginal(client, publication, false);
      if (!original || event.data.targetId !== original.openingKey.post_id) return null;
      const decision = await checkTakedown.run(client, {
        route: original.openingKey.route,
        post_id: original.openingKey.post_id,
        security_revision: BigInt(event.data.securityRevision),
        transaction_id: event.transaction_id,
      });
      if (decision?.found !== true) return null;
      return {
        accountId: original.openingKey.author_id,
        publication: {
          partition: publication.partition_no,
          epoch: publication.epoch,
          position: publication.position.toString(),
          eventId: publication.event_id,
        },
        correctionEventId: takedown.event_id,
        reason: 'source_withdrawn' as const,
      };
    },
    { deadlineError: () => new AccessUnavailableError('deadline') },
  );
}
