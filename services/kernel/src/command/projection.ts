import type { PoolClient } from 'pg';
import type { CommandEvent } from './command.ts';

// Closed list of receipt-free routines. No caller-provided identifiers,
// queries, callbacks or identity capability can enter the packet.
const routines = {
  search_subject_enroll: 'search.subject_birth_enroll',
  search_subject_dispatch: 'search.subject_birth_dispatch',
  search_subject_settle: 'search.subject_birth_settle',
} as const;
const notification = 'com.rezics.search.identity_writer.changed.v1';
export type ProjectionReceipt = Readonly<{ transactionId: string; epoch: number; position: bigint }>;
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
  const body = JSON.stringify(payload);
  if (!body?.startsWith('{') || Buffer.byteLength(body) > 256 * 1024)
    throw new RangeError('Invalid projection payload');

  // The owner's volatile statement runs at the prior active cut. Its write
  // and the single position and event must commit together. Retain the
  // ordinary body-before-fence lock order. A missing cut rolls back.
  const text = `WITH change AS MATERIALIZED (
    SELECT h.partition_no,h.epoch,h.position,
           ${routines[operation]}(h.partition_no,h.epoch,h.position+1,$2::uuid,$3::jsonb)
    FROM core.partition h
    WHERE h.partition_no=$1::integer AND h.write_state='active' AND h.moved_to IS NULL
  ), fence AS (
    UPDATE core.partition h SET position=h.position+1
    FROM change c
    WHERE h.partition_no=c.partition_no AND h.write_state='active' AND h.moved_to IS NULL
      AND h.epoch=c.epoch AND h.position=c.position
    RETURNING h.partition_no,h.epoch,h.position
  )
  INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,data)
  SELECT partition_no,position,0,1,epoch,$4::uuid,$5::text,'{}'::jsonb FROM fence
  RETURNING epoch,position`;
  return {
    events: [{ type: notification, data: {} }],
    async run(client: PoolClient, partition: number, transactionId: string, id: string) {
      try {
        const { rows } = await client.query<{ epoch: number; position: string }>({
          name: 'projection_' + operation + '_v1',
          text,
          values: [partition, transactionId, body, id, notification],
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
