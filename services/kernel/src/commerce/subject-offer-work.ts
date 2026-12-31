import type { Pool } from 'pg';
import { CommandUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import { deadlineClient } from '../access/authenticate.ts';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { jsonParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withConnection } from '../database/pool.ts';
import type { CloudEvent } from '../events/log.ts';
import { readPartition } from '../partition/partition.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import { readIdentityMappings } from '../semantic/identity-adapters/read.ts';
import { identityEpochStore } from '../semantic/identity-adapters/index.ts';
import { readPublishedIdentityMoveScopes } from '../semantic/identity-epoch-published-move.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import type { IdentityJobRef } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { startPageService, type WorkContext } from '../work/registry.ts';
import { readSubjectOfferSource, SUBJECT_OFFER_START } from './subject-offers.ts';
import bootstrap from './subject-offers-bootstrap.sql';
import sourcePage from './subject-offers-source.sql';
import upsert from './subject-offers-upsert.sql';
import remove from './subject-offers-remove.sql';
import advance from './subject-offers-advance.sql';
import admission from './subject-offers-admit.sql';
import claim from './subject-offers-claim.sql';
import settle from './subject-offers-settle.sql';
import moveTerminalPage from './subject-offers-move-terminal-page.sql';
import reference from './subject-offers-reference.sql';

const serviceIdentity = {
  principal: { kind: 'account', id: '00000000-0000-8000-8000-000000000001' },
  basis: { clientId: 'internal-commerce-discovery', requestedBy: null },
} as const;
async function available(client: CommandTransaction, home: number) {
  const owner = await readPartition(client, home);
  if (!owner || owner.writeState !== 'active')
    throw new CommandUnavailableError(owner?.writeState === 'moved' ? 'moved' : 'fenced', home, owner?.movedTo);
  return owner;
}

async function referenceVersion(pool: Pool, key: { route: number; subject: string; offer: string }, deadline: number) {
  return withConnection(pool, async (connection) => {
    const client = deadlineClient(connection, deadline);
    const owner = await available(client, partitionOf(key.route));
    const row = await reference.run(client, key);
    return { version: row?.version ?? '0', ownerEpoch: owner.epoch };
  });
}

/** Replayed effects read current native source, not their historical event revision or payload. */
export function projectSubjectOffer(
  pool: Pool,
  offerId: string,
  deadline: number,
  previousTerminal?: string,
): Promise<void> {
  return withRequestDeadline(deadline, async () => {
    const source = await readSubjectOfferSource(pool, offerId, deadline);
    // Deleted/terminal sources have no publishable payload. Retained locators never authorize reads.
    if (!source?.contentEdition) return;
    if (
      source.targetSubjectId !== source.contentEdition.targetSubjectId ||
      source.creatorAccountId !== source.contentEdition.creatorAccountId
    )
      throw new Error('Offer capture differs from its immutable native source');
    const [mapping] = await readIdentityMappings(pool, [source.targetSubjectId]);
    if (mapping?.state !== 'mapped')
      throw new CommandUnavailableError('fenced', partitionOf(routeOf(source.targetSubjectId)!));
    const key = {
      route: routeOf(mapping.terminal)!,
      subject: mapping.terminal,
      offer: offerId,
      original: source.targetSubjectId,
      revision: source.revision,
      epoch: mapping.epoch.toString(),
      listed: source.state === 'active',
    };
    const observed = await referenceVersion(pool, key, deadline);
    const old =
      previousTerminal && previousTerminal !== mapping.terminal
        ? { ...key, route: routeOf(previousTerminal)!, subject: previousTerminal }
        : null;
    const previous = old ? await referenceVersion(pool, old, deadline) : null;
    // Semantic epochs are local to their native control homes, not globally ordered.
    // Observe the live directory version before refreshing proof; an older writer
    // cannot borrow a later directory version and overwrite a completed move.
    const current = await readSubjectOfferSource(pool, offerId, deadline);
    const [currentIdentity] = await readIdentityMappings(pool, [source.targetSubjectId]);
    if (
      !current ||
      current.revision !== source.revision ||
      currentIdentity?.state !== 'mapped' ||
      currentIdentity.terminal !== mapping.terminal ||
      currentIdentity.epoch !== mapping.epoch
    )
      throw new CommandUnavailableError('fenced', partitionOf(key.route));
    const written = await runCommand(
      pool,
      { partition: partitionOf(key.route), ...serviceIdentity, deadline },
      async (tx) => {
        if ((await available(tx, partitionOf(key.route))).epoch !== observed.ownerEpoch)
          throw new CommandUnavailableError('fenced', partitionOf(key.route));
        return noEffect(await upsert.run(tx, { ...key, version: observed.version }));
      },
    );
    const installed = written.value;
    if (!installed) throw new CommandUnavailableError('fenced', partitionOf(key.route));
    // No directory client is held across either native source or identity collection.
    const final = await readSubjectOfferSource(pool, offerId, deadline);
    const [identity] = await readIdentityMappings(pool, [source.targetSubjectId]);
    if (
      !final ||
      final.revision !== source.revision ||
      identity?.state !== 'mapped' ||
      identity.terminal !== mapping.terminal ||
      identity.epoch !== mapping.epoch
    ) {
      await runCommand(pool, { partition: partitionOf(key.route), ...serviceIdentity, deadline }, async (tx) => {
        if ((await available(tx, partitionOf(key.route))).epoch !== observed.ownerEpoch)
          throw new CommandUnavailableError('fenced', partitionOf(key.route));
        await remove.run(tx, { ...key, version: installed.version });
        return noEffect(null);
      });
      throw new CommandUnavailableError('fenced', partitionOf(key.route));
    }
    if (old && previous && previous.version !== '0') {
      await runCommand(pool, { partition: partitionOf(old.route), ...serviceIdentity, deadline }, async (tx) => {
        if ((await available(tx, partitionOf(old.route))).epoch !== previous.ownerEpoch)
          throw new CommandUnavailableError('fenced', partitionOf(old.route));
        await remove.run(tx, { ...old, version: previous.version });
        return noEffect(null);
      });
    }
    requireAccessDeadline(deadline);
  });
}

/** Initial backfill and recovery share one scalar raw frontier, with native CAS against late steppers.
 * A full pass establishes only a directory bootstrap snapshot. Subsequent effects remain eventual.
 */
export function advanceSubjectOfferBootstrap(pool: Pool, deadline: number): Promise<void> {
  return withRequestDeadline(deadline, async () => {
    const state = await withConnection(pool, async (connection) => {
      const client = deadlineClient(connection, deadline);
      await available(client, 0);
      return bootstrap.run(client, {});
    });
    if (!state) throw new CommandUnavailableError('fenced', 0);
    const [homeText, after] = state.frontier.split('/');
    const home = Number(homeText);
    if (!Number.isInteger(home) || home < 0 || home >= PARTITIONS || !after)
      throw new Error('Invalid discovery frontier');
    const raw = await withConnection(pool, async (connection) => {
      const client = deadlineClient(connection, deadline);
      const owner = await available(client, home);
      return { rows: await sourcePage.run(client, { home, after }), epoch: owner.epoch };
    });
    for (const row of raw.rows) await projectSubjectOffer(pool, row.id, deadline);
    // Confirm the source owner epoch after all foreign homes, before checkpointing.
    await withConnection(pool, async (connection) => {
      const owner = await available(deadlineClient(connection, deadline), home);
      if (owner.epoch !== raw.epoch) throw new CommandUnavailableError('fenced', home);
    });
    const exhausted = raw.rows.length < 100;
    const complete = exhausted && home === PARTITIONS - 1;
    const frontier = exhausted ? `${complete ? 0 : home + 1}/${SUBJECT_OFFER_START}` : `${home}/${raw.rows.at(-1)!.id}`;
    await runCommand(pool, { partition: 0, ...serviceIdentity, deadline }, async (tx) => {
      await advance.run(tx, { frontier, version: state.version, previous: state.frontier, ready: complete });
      return noEffect(null);
    });
  });
}

const OFFER_EVENTS = [
  'com.rezics.commerce.offer.created.v1',
  'com.rezics.commerce.offer.revised.v1',
  'com.rezics.commerce.offer.delisted.v1',
];
const OFFER_CONSUMER = 'commerce_subject_offers';
const IDENTITY_CONSUMER = 'commerce_subject_offer_identity';

async function admit(
  client: CommandTransaction,
  event: CloudEvent,
  consumer: typeof OFFER_CONSUMER | typeof IDENTITY_CONSUMER,
) {
  const origin = /^urn:rezics:log:(\d+)\.([1-9]\d*)$/.exec(event.source);
  const identity = consumer === IDENTITY_CONSUMER;
  if (!event.data || typeof event.data !== 'object') throw new Error('Invalid subject offer wake');
  const data = event.data as { offerId?: string; jobId?: string; epoch?: string };
  const source = identity ? data.jobId : data.offerId;
  const epoch = identity ? data.epoch : '0';
  const route = source && routeOf(source);
  if (
    !source ||
    typeof route !== 'number' ||
    !origin ||
    !/^\d{19}$/.test(event.sequence) ||
    typeof epoch !== 'string' ||
    (identity
      ? event.type !== IDENTITY_EPOCH_ADMITTED || !/^[1-9]\d{0,18}$/.test(epoch)
      : !OFFER_EVENTS.includes(event.type) || event.subject !== source)
  )
    throw new Error('Invalid subject offer wake');
  const home = partitionOf(route);
  const partition = Number(origin[1]);
  const ownerEpoch = Number(origin[2]);
  if (
    partition >= PARTITIONS ||
    (!identity && partition !== home) ||
    !Number.isSafeInteger(ownerEpoch) ||
    event.source !== `urn:rezics:log:${partition}.${ownerEpoch}`
  )
    throw new Error('Invalid subject offer origin');
  const proof = await nativeSourceQuery(client, admission, {
    home,
    partition,
    position: event.sequence,
    event: event.id,
    owner_epoch: ownerEpoch,
    type: event.type,
    data: jsonParameter(event.data),
    consumer,
    source,
    identity_epoch: epoch,
  });
  if (!proof?.valid) throw new Error('Subject offer wake has no committed source');
}

type Cursor = { slot: number; afterOffer: string };

/** Each page reopens the published input on the job home, then releases it
 * before visiting one previous terminal. No identity payload is checkpointed.
 */
async function movePage(pool: Pool, job: IdentityJobRef, cursor: Cursor, deadline: number): Promise<Cursor | null> {
  const terminals = await withReadTransaction(
    pool,
    async (tx) => {
      const native = await identityEpochStore().readJob(tx, job);
      if (!native) throw new Error('Identity job unavailable');
      return native.state === 'published' ? readPublishedIdentityMoveScopes(tx, job) : null;
    },
    deadline,
  );
  if (!terminals) return null;
  const previous = terminals[cursor.slot];
  if (!previous) throw new Error('Published identity scope unavailable');
  const route = routeOf(previous)!;
  const home = partitionOf(route);
  const page = await withConnection(pool, async (connection) => {
    const client = deadlineClient(connection, deadline);
    const owner = await available(client, home);
    const rows = await moveTerminalPage.run(client, { route, subject: previous, after: cursor.afterOffer });
    return { rows, epoch: owner.epoch };
  });
  let afterOffer = cursor.afterOffer;
  for (const row of page.rows) {
    await projectSubjectOffer(pool, row.id, deadline, previous);
    afterOffer = row.id;
    if (Date.now() >= deadline - 2_000) break;
  }
  await withConnection(pool, async (connection) => {
    const owner = await available(deadlineClient(connection, deadline), home);
    if (owner.epoch !== page.epoch) throw new CommandUnavailableError('fenced', home);
  });
  if (page.rows.length === 100 || (page.rows.length > 0 && afterOffer !== page.rows.at(-1)!.id))
    return { slot: cursor.slot, afterOffer };
  return cursor.slot + 1 < terminals.length ? { slot: cursor.slot + 1, afterOffer: SUBJECT_OFFER_START } : null;
}

/** Release the short claim before cross-home work. A lost acknowledgement
 * replays the current projection after lease expiry with the same cursor.
 */
export async function advanceSubjectOfferWork(pool: Pool): Promise<boolean> {
  const task = await claim.run(pool);
  if (!task) return false;
  if (!task.lease) throw new Error('Missing subject offer lease');
  const key = {
    home: task.home,
    source: task.source,
    identity_epoch: task.identityEpoch,
    position: task.position,
    lease: task.lease,
  };
  let next: Cursor | null = null;
  try {
    if (task.identityEpoch === '0') await projectSubjectOffer(pool, task.source, Date.now() + 5_000);
    else {
      const deadline = Date.now() + 20_000;
      const job = { jobId: task.source, epoch: BigInt(task.identityEpoch) };
      next = await withRequestDeadline(deadline, () => movePage(pool, job, task, deadline));
    }
  } catch (error) {
    await settle.run(pool, { ...key, slot: task.slot, after: task.afterOffer, done: false, retry: true });
    throw error;
  }
  await settle.run(pool, {
    ...key,
    slot: next?.slot ?? 0,
    after: next?.afterOffer ?? SUBJECT_OFFER_START,
    done: next === null,
    retry: false,
  });
  return true;
}

export function registerSubjectOfferWork(context: Pick<WorkContext, 'pool' | 'addNativeEffects' | 'addService'>): void {
  if (!context.addNativeEffects) throw new Error('Subject offers require native effects admission');
  context.addNativeEffects([
    {
      name: OFFER_CONSUMER,
      types: OFFER_EVENTS,
      delivery: 'native',
      admit: (client, event) => admit(client, event, OFFER_CONSUMER),
      run: (event) => admit(context.pool, event, OFFER_CONSUMER),
    },
    {
      name: IDENTITY_CONSUMER,
      types: [IDENTITY_EPOCH_ADMITTED],
      delivery: 'native',
      admit: (client, event) => admit(client, event, IDENTITY_CONSUMER),
      run: (event) => admit(context.pool, event, IDENTITY_CONSUMER),
    },
  ]);
  context.addService(() =>
    startPageService(context.pool, { consumer: OFFER_CONSUMER, activeMs: 10, idleMs: 500 }, () =>
      advanceSubjectOfferWork(context.pool),
    ),
  );
  context.addService(() =>
    startPageService(
      context.pool,
      { consumer: 'commerce_subject_offer_bootstrap', activeMs: 1000, idleMs: 1000 },
      async () => {
        await advanceSubjectOfferBootstrap(context.pool, Date.now() + 20_000);
        return true;
      },
    ),
  );
}
