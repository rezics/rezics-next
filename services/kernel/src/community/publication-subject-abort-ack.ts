import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { withBoundedCommandConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { deadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { COMMUNITY_WORKER_STEP_MS, isCommunityUuid } from './contract/index.ts';
import { deadlineClient } from './domain-ports.ts';
import { COMMUNITY_EVENTS } from './events.ts';

const aborted = 'com.rezics.community.publication-intent.aborted.v1';
const adopted = 'com.rezics.community.publication.adopted.v1';
const dispatched = 'com.rezics.community.publication-subject-reservation.dispatched.v1';

type EventCoordinate = { id: string; epoch: number; position: string };
type RealmTerminal = {
  source_current: boolean;
  subject_id: string;
  realm_revision_id: string;
  expected_head: string | null;
  source_epoch: number;
  source_node: string;
  source_generation: string;
  source_position: string;
  source_transaction_id: string;
  expiry: string;
  terminal_transaction_id: string;
  terminal_position: string;
  terminal_event_id: string;
  publication_id: string | null;
  dispatch_transaction_id: string | null;
};

function nativeCoordinate(event: CloudEvent, partition: number): EventCoordinate {
  const origin = /^urn:rezics:log:(\d+)\.([1-9][0-9]*)$/.exec(event.source);
  const epoch = Number(origin?.[2]);
  if (
    !origin ||
    Number(origin[1]) !== partition ||
    !Number.isSafeInteger(epoch) ||
    epoch > 2147483647 ||
    !isCommunityUuid(event.id) ||
    !/^\d{19}$/.test(event.sequence) ||
    BigInt(event.sequence) < 1n ||
    BigInt(event.sequence) > 9223372036854775807n
  )
    throw new TypeError('Invalid publication handoff event coordinate');
  return { id: event.id, epoch, position: event.sequence };
}

async function readRealmTerminal(
  pool: Pool,
  deadline: number,
  {
    route,
    home,
    realmId,
    intentId,
    subjectId,
  }: {
    route: number;
    home: number;
    realmId: string;
    intentId: string;
    subjectId: string | null;
  },
  terminalEvent: EventCoordinate | null,
  publicationId: string | null = null,
) {
  return withBoundedReadOnlyTransaction(pool, deadline, async (connection) => {
    const { rows } = await deadlineClient(connection, deadline).query<RealmTerminal>(
      `SELECT (p.write_state='active' AND (p.node,p.epoch,a.generation)=(i.source_node,i.source_epoch,i.source_generation))
                AS source_current,
              i.subject_id, i.realm_revision_id, i.expected_head, i.source_epoch, i.source_node, i.source_generation,
              opened.position::text AS source_position, opened.transaction_id AS source_transaction_id,
              i.expires_at::text AS expiry, terminal.transaction_id AS terminal_transaction_id,
              terminal.position::text AS terminal_position, e.id AS terminal_event_id,
              i.adopted_publication_id AS publication_id, i.adopted_dispatch_transaction_id AS dispatch_transaction_id
       FROM community.publication_intent i
       JOIN core.partition p ON p.partition_no=$4 AND p.write_state<>'moved' AND p.epoch>=i.source_epoch
       JOIN core.publication_authority_epoch a ON a.home_no=p.partition_no
       JOIN editorial.write_basis opened ON (opened.partition_no,opened.transaction_id,opened.epoch)
         =(p.partition_no,i.accepted_transaction_id,i.source_epoch)
       JOIN core.outbox accepted ON (accepted.partition_no,accepted.epoch,accepted.position,accepted.event_seq)
         =(opened.partition_no,opened.epoch,opened.position,0)
         AND accepted.type='com.rezics.community.publication-intent.opened.v1'
         AND accepted.subject=i.realm_id::text AND accepted.payload_state='present'
         AND accepted.data=jsonb_build_object('intentId',i.intent_id) AND accepted.xmin=opened.xmin
       JOIN editorial.write_basis terminal ON (terminal.partition_no,terminal.transaction_id,terminal.epoch)
         =(p.partition_no,COALESCE(i.aborted_transaction_id,i.adopted_transaction_id),i.source_epoch)
         AND terminal.position>opened.position AND terminal.position<=p.position
       JOIN core.outbox e ON (e.partition_no,e.epoch,e.position,e.event_seq)
         =(terminal.partition_no,terminal.epoch,terminal.position,0)
         AND e.subject=i.realm_id::text AND e.payload_state='present'
       LEFT JOIN community.publication d ON (d.route,d.publication_id,d.realm_id,d.subject_id,d.verdict)
         =(i.route,i.adopted_publication_id,i.realm_id,i.subject_id,'adopt')
         AND d.predecessor IS NOT DISTINCT FROM i.expected_head AND (d.xmin=terminal.xmin OR d.actor IS NULL)
       WHERE (i.route,i.intent_id,i.realm_id)=($1,$2,$3) AND ($5::uuid IS NULL OR i.subject_id=$5)
         AND ($6::uuid IS NULL OR (e.id,e.epoch,e.position)=($6,$7::int,$8::bigint))
         AND ($9::uuid IS NULL OR i.adopted_publication_id=$9)
         AND i.xmin=terminal.xmin AND terminal.xmin=e.xmin
         AND (
           (i.aborted_transaction_id IS NOT NULL AND e.type='com.rezics.community.publication-intent.aborted.v1'
             AND e.data=jsonb_build_object('intentId',i.intent_id))
           OR (d.publication_id IS NOT NULL AND e.type='com.rezics.community.publication.adopted.v1'
             AND e.data->>'publicationId'=d.publication_id::text AND e.data->>'realmId'=d.realm_id::text
             AND e.data->>'subjectId'=d.subject_id::text AND e.data->>'verdict'='adopt'
             AND (e.data->>'publishedAt')::timestamptz=d.created_at
             AND e.data->>'predecessor' IS NOT DISTINCT FROM d.predecessor::text)
         )`,
      [
        route,
        intentId,
        realmId,
        home,
        subjectId,
        terminalEvent?.id,
        terminalEvent?.epoch,
        terminalEvent?.position,
        publicationId,
      ],
    );
    return rows[0] ?? null;
  });
}

async function receiveTerminal(
  pool: Pool,
  deadline: number,
  input: { subjectRoute: number; intentId: string; realmId: string; realmHome: number; proof: RealmTerminal },
  dispatchEvent: EventCoordinate | null,
) {
  const { subjectRoute, intentId, realmId, realmHome, proof } = input;
  const home = partitionOf(subjectRoute);
  const status = await withBoundedCommandConnection(pool, deadline, async (connection) => {
    const { rows } = await deadlineClient(connection, deadline).query<{ saved: boolean; duplicate: boolean | null }>(
      `WITH home AS MATERIALIZED (
         SELECT p.partition_no,p.node,p.epoch,p.position FROM core.partition p
         WHERE p.partition_no=$1 AND p.write_state='active' FOR UPDATE OF p
       ), owner AS MATERIALIZED (
         SELECT h.*,a.generation FROM home h
         JOIN core.publication_authority_epoch a ON a.home_no=h.partition_no FOR SHARE OF a
       ), saved AS (
         UPDATE community.publication_subject_handoff h
         SET terminal_transaction_id=$15,terminal_position=$16,terminal_event_id=$17,terminal_publication_id=$22
         FROM community.publication_subject_reservation r
         JOIN owner o ON (r.owner_node,r.owner_epoch,r.owner_generation)=(o.node,o.epoch,o.generation)
         JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id,b.epoch)
           =(o.partition_no,r.dispatched_transaction_id,o.epoch) AND b.position<=o.position
         JOIN core.outbox e ON (e.partition_no,e.epoch,e.position,e.event_seq)=(b.partition_no,b.epoch,b.position,0)
           AND e.type='com.rezics.community.publication-subject-reservation.dispatched.v1'
           AND e.subject=r.subject_id::text AND e.payload_state='present'
           AND e.data=jsonb_build_object('intentId',r.intent_id,'subjectId',r.subject_id,'realmId',r.realm_id)
         WHERE (h.route,h.subject_id,h.intent_id)=(r.route,r.subject_id,r.intent_id)
           AND (r.route,r.subject_id,r.intent_id)=($2,$3,$4) AND h.terminal_transaction_id IS NULL
           AND (r.realm_id,r.realm_revision_id)=($5,$6) AND r.expected_head IS NOT DISTINCT FROM $7::uuid
           AND (r.source_partition,r.source_epoch,r.source_node,r.source_generation,r.source_position,r.source_transaction_id)
             =($8,$9,$10,$11,$12,$13) AND r.expires_at=$14
           AND ($18::uuid IS NULL OR (e.id,e.epoch,e.position)=($18,$19::int,$20::bigint))
           AND $21::boolean AND ($23::uuid IS NULL OR b.transaction_id=$23) AND r.xmin=b.xmin AND b.xmin=e.xmin
           AND ($22::uuid IS NULL OR EXISTS (
             SELECT 1 FROM community.publication_subject_candidate c
             WHERE (c.route,c.subject_id,c.realm_id)=(r.route,r.subject_id,r.realm_id)))
         RETURNING 1
       )
       SELECT EXISTS(SELECT 1 FROM saved) AS saved,
         (SELECT (h.terminal_transaction_id,h.terminal_position,h.terminal_event_id,h.terminal_publication_id)
                  IS NOT DISTINCT FROM ($15::uuid,$16::bigint,$17::uuid,$22::uuid)
          FROM community.publication_subject_handoff h WHERE (h.route,h.subject_id,h.intent_id)=($2,$3,$4)) AS duplicate`,
      [
        home,
        subjectRoute,
        proof.subject_id,
        intentId,
        realmId,
        proof.realm_revision_id,
        proof.expected_head,
        realmHome,
        proof.source_epoch,
        proof.source_node,
        proof.source_generation,
        proof.source_position,
        proof.source_transaction_id,
        proof.expiry,
        proof.terminal_transaction_id,
        proof.terminal_position,
        proof.terminal_event_id,
        dispatchEvent?.id,
        dispatchEvent?.epoch,
        dispatchEvent?.position,
        proof.source_current,
        proof.publication_id,
        proof.dispatch_transaction_id,
      ],
    );
    return rows[0]!;
  });
  if (
    !status.saved &&
    status.duplicate !== true &&
    (status.duplicate !== null || dispatchEvent || proof.dispatch_transaction_id !== null)
  )
    throw new CommandUnavailableError('contention', home);
}

/** The original durable name handles abort and dispatch wake-ups across deployments. */
export function createPublicationSubjectAbortAckEffect(pool: Pool): Effect {
  return {
    name: 'community_publication_subject_abort_ack',
    types: [aborted, dispatched],
    async run(event) {
      const type = event.type;
      if ((type !== aborted && type !== dispatched) || !Value.Check(COMMUNITY_EVENTS()[type], event.data))
        throw new TypeError('Invalid publication handoff event');
      const {
        intentId,
        realmId = event.subject,
        subjectId = null,
      } = event.data as {
        intentId: string;
        realmId?: string;
        subjectId?: string;
      };
      const realmRoute = realmId === undefined ? null : routeOf(realmId);
      const subjectRoute = subjectId === null ? null : routeOf(subjectId);
      if (realmId === undefined || realmRoute === null || routeOf(intentId) !== realmRoute)
        throw new TypeError('Invalid publication handoff Realm');
      if (type === dispatched && (subjectRoute === null || event.subject !== subjectId))
        throw new TypeError('Invalid publication handoff Work');
      const realmHome = partitionOf(realmRoute);
      const coordinate = nativeCoordinate(event, type === dispatched ? partitionOf(subjectRoute!) : realmHome);
      const deadline = deadlineFor(COMMUNITY_WORKER_STEP_MS);
      const proof = await readRealmTerminal(
        pool,
        deadline,
        { route: realmRoute, home: realmHome, realmId, intentId, subjectId },
        type === aborted ? coordinate : null,
      );
      if (!proof) {
        if (type === aborted) throw new CommandUnavailableError('contention', realmHome);
        return;
      }
      const workRoute = routeOf(proof.subject_id);
      if (workRoute === null || partitionOf(workRoute) === realmHome)
        throw new TypeError('Invalid native publication handoff Work');
      // Retained evidence from a previous Realm generation can recognize a duplicate,
      // while a first acknowledgement needs a terminal proof from the current owner.
      await receiveTerminal(
        pool,
        deadline,
        { subjectRoute: workRoute, intentId, realmId, realmHome, proof },
        type === dispatched ? coordinate : null,
      );
    },
  };
}

/** Settle the exact private handoff identified by the ordinary adoption relay. */
export async function acknowledgeAdoptedPublication(
  pool: Pool,
  deadline: number,
  event: CloudEvent,
  input: { intentId: string; realmId: string; subjectId: string; publicationId: string },
): Promise<void> {
  const { intentId, realmId, subjectId, publicationId } = input;
  const route = routeOf(realmId);
  const subjectRoute = routeOf(subjectId);
  if (event.type !== adopted || route === null || subjectRoute === null || routeOf(intentId) !== route)
    throw new TypeError('Invalid adopted publication handoff');
  const realmHome = partitionOf(route);
  if (partitionOf(subjectRoute) === realmHome) throw new TypeError('Invalid adopted publication handoff');
  const coordinate = nativeCoordinate(event, realmHome);
  const proof = await readRealmTerminal(
    pool,
    deadline,
    { route, home: realmHome, realmId, intentId, subjectId },
    coordinate,
    publicationId,
  );
  if (!proof) throw new CommandUnavailableError('contention', realmHome);
  await receiveTerminal(pool, deadline, { subjectRoute, intentId, realmId, realmHome, proof }, null);
}
