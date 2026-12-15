import { lookupEventType } from './catalogue.ts';

export type CloudEvent = {
  specversion: '1.0';
  id: string;
  source: string;
  type: string;
  subject?: string;
  time: string;
  datacontenttype: 'application/json';
  sequence: string;
  data: unknown;
};

export type Envelope = { partition: number; epoch: number; position: bigint; events: CloudEvent[] };
export type StopReason = 'gap' | 'epoch' | 'unknown_type' | 'invalid_data';

export type LogRow = {
  head_epoch: number | null;
  position: bigint | null;
  event_seq: number | null;
  event_count: number | null;
  epoch: number | null;
  id: string | null;
  type: string | null;
  subject: string | null;
  data: unknown;
  time: string | null;
  payload_state: string | null;
};

type EnvelopeGroup = { position: bigint; rows: LogRow[] };

export function parseRows(
  rows: LogRow[],
  partition: number,
  checkpoint: { epoch: number | null; position: bigint },
): {
  envelopes: Envelope[];
  reason?: StopReason;
} {
  const groups: EnvelopeGroup[] = [];
  for (const row of rows) {
    if (row.position === null) continue;
    const rowPosition = BigInt(row.position);
    let group = groups.at(-1);
    if (!group || group.position !== rowPosition) {
      group = { position: rowPosition, rows: [] };
      groups.push(group);
    }
    if (row.event_seq !== null) group.rows.push(row);
  }
  const envelopes: Envelope[] = [];
  let expectedEpoch = checkpoint.epoch;
  let reason: StopReason | undefined;
  for (const group of groups) {
    const groupRows = group.rows;
    const count = groupRows[0]?.event_count;
    if (
      groupRows.length === 0 ||
      count == null ||
      groupRows.length !== count ||
      groupRows.some((row, index) => row.event_count !== count || row.event_seq !== index)
    ) {
      reason = 'gap';
      break;
    }
    const envelopeEpoch = groupRows[0]!.epoch;
    if (envelopeEpoch === null || groupRows.some((row) => row.epoch !== envelopeEpoch)) {
      reason = 'epoch';
      break;
    }
    expectedEpoch ??= envelopeEpoch;
    if (groupRows.some((row) => row.epoch !== expectedEpoch)) {
      reason = 'epoch';
      break;
    }
    const events: CloudEvent[] = [];
    for (const row of groupRows) {
      const validator = row.type === null ? undefined : lookupEventType(row.type);
      if (!validator) {
        reason = 'unknown_type';
        break;
      }
      const minimized = row.payload_state === 'minimized';
      if (
        (row.payload_state !== 'present' && !minimized) ||
        (minimized
          ? row.subject !== null ||
            typeof row.data !== 'object' ||
            row.data === null ||
            Array.isArray(row.data) ||
            Object.keys(row.data).length !== 0
          : !validator.Check(row.data))
      ) {
        reason = 'invalid_data';
        break;
      }
      events.push({
        specversion: '1.0',
        id: row.id!,
        source: `urn:rezics:log:${partition}.${envelopeEpoch}`,
        type: minimized ? 'com.rezics.history.minimized.v1' : row.type!,
        ...(row.subject === null ? {} : { subject: row.subject }),
        time: row.time!,
        datacontenttype: 'application/json',
        sequence: group.position.toString().padStart(19, '0'),
        data: row.data,
      });
    }
    if (reason) break;
    envelopes.push({ partition, epoch: envelopeEpoch, position: group.position, events });
  }
  return { envelopes, ...(reason === undefined ? {} : { reason }) };
}
