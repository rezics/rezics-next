import type { PoolClient } from 'pg';
import type { CommandEvent } from './command.ts';

// Closed list of receipt-free routines. No caller-provided identifiers,
// queries, callbacks or identity capability can enter the packet.
const routines = {
  search_subject_enroll: 'search.subject_birth_enroll',
  search_subject_dispatch: 'search.subject_birth_dispatch',
  search_subject_settle: 'search.subject_birth_settle',
} as const;
const reservations = {
  semantic_initial_holder: 'semantic.install_initial_holder',
  search_subject_reserve: 'search.subject_birth_reserve',
  search_subject_launch: 'search.subject_birth_launch',
  search_subject_confirm: 'search.subject_birth_confirm',
} as const;
export type ReservationInput = {
  partition: number;
  operation: keyof typeof reservations;
  payload: object;
};
const notification = 'com.rezics.search.identity_writer.changed.v1';
export type ProjectionReceipt = Readonly<{ transactionId: string; epoch: number; position: bigint }>;
/** The writer's transaction observed this cut. It did not take that position. */
export type ProjectionSettlement = Readonly<{
  kind: 'settlement';
  partition: number;
  epoch: number;
  through: bigint;
  transactionId: string;
}>;
export type ProjectionInput = {
  partition: number;
  operation: keyof typeof routines;
  payload: object;
  events: readonly CommandEvent[];
};
const declined = new WeakSet<object>();
export function isProjectionCommandDeclined(error: unknown): boolean {
  return error instanceof Error && declined.has(error);
}

/** Only a successfully executed statement can supply an attempted coordinate.
 * A failed COMMIT still needs independent native reconciliation. */
export function projectionPlan(input: ProjectionInput) {
  const { operation, events, payload } = input;
  if (typeof operation !== 'string' || !Object.hasOwn(routines, operation))
    throw new TypeError('Unknown projection operation');
  const event = events[0];
  if (
    events.length !== 1 ||
    event?.type !== notification ||
    event.subject !== undefined ||
    JSON.stringify(event.data) !== '{}'
  )
    throw new TypeError('Expected one non-personal writer notification');
  return plan(operation, payload, routines[operation], false);
}

export function reservationPlan(input: ReservationInput) {
  const { operation, payload } = input;
  if ('events' in input) throw new TypeError('Reservations cannot emit events');
  if (typeof operation !== 'string' || !Object.hasOwn(reservations, operation))
    throw new TypeError('Unknown projection reservation');
  return plan(operation, payload, reservations[operation], true);
}

function plan(operation: string, payload: object, routine: string, reservation: boolean) {
  const body = JSON.stringify(payload);
  if (!body?.startsWith('{') || Buffer.byteLength(body) > 256 * 1024)
    throw new RangeError('Invalid projection payload');

  // Preserve the ordinary body-before-fence order. Operational custody
  // takes a shared lock at that exact active cut through COMMIT. Only a
  // command takes a new position and appends its writer event.
  const text = `WITH change AS MATERIALIZED (
    SELECT h.partition_no,h.epoch,h.position,
           ${routine}(h.partition_no,h.epoch,h.position${reservation ? '' : '+1'},$2::uuid,$3::jsonb)
    FROM core.partition h
    WHERE h.partition_no=$1::integer AND h.write_state='active' AND h.moved_to IS NULL
  )${
    reservation
      ? `
  SELECT h.epoch,h.position FROM change c
  JOIN core.partition h USING(partition_no,epoch,position)
  WHERE h.write_state='active' AND h.moved_to IS NULL
  FOR SHARE OF h`
      : `, fence AS (
    UPDATE core.partition h SET position=h.position+1
    FROM change c
    WHERE h.partition_no=c.partition_no AND h.write_state='active' AND h.moved_to IS NULL
      AND h.epoch=c.epoch AND h.position=c.position
    RETURNING h.partition_no,h.epoch,h.position
  )
  INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,data,history_roles)
  SELECT partition_no,position,0,1,epoch,$4::uuid,$5::text,'{}'::jsonb,0 FROM fence
  RETURNING epoch,position`
  }`;
  return {
    reservation,
    confirms: reservation && operation === 'search_subject_confirm',
    settlement: undefined as ProjectionSettlement | undefined,
    events: reservation ? [] : [{ type: notification, data: {} }],
    async run(client: PoolClient, partition: number, transactionId: string, id?: string) {
      try {
        const { rows } = await client.query<{ epoch: number; position: string }>({
          name: 'projection_' + operation + '_v1',
          text,
          values: reservation ? [partition, transactionId, body] : [partition, transactionId, body, id, notification],
        });
        return rows.map(({ epoch, position }) => ({ epoch, position: BigInt(position) }));
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'PBR01') declined.add(error);
        throw error;
      }
    },
    attempted: undefined as ProjectionReceipt | undefined,
  };
}
