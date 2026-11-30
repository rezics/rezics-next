import type { CloudEvent } from '../events/log.ts';

export type PublicationReplayRow = Readonly<{
  position: string;
  epoch: number;
  event_seq: number;
  event_count: number;
  id: string;
  type: string;
  subject: string | null;
  time: string;
  relevant: boolean;
  data: unknown;
}>;

export function publicationReplayEvents(
  rows: readonly PublicationReplayRow[],
  input: Readonly<{ partition: number; epoch: number; after: bigint; through: bigint; maxEvents: number }>,
): CloudEvent[] | null {
  const { partition, epoch, after, through, maxEvents } = input;
  const events: CloudEvent[] = [];
  let position = after + 1n;
  let sequence = 0;
  let count = 0;
  for (const row of rows) {
    if (
      position > through ||
      BigInt(row.position) !== position ||
      row.epoch !== epoch ||
      row.event_seq !== sequence ||
      row.event_count < 1 ||
      row.event_count > maxEvents ||
      (sequence > 0 && row.event_count !== count)
    )
      return null;

    if (row.relevant) {
      if (row.data === null || row.subject === null) return null;
      events.push({
        specversion: '1.0',
        id: row.id,
        source: `urn:rezics:log:${partition}.${epoch}`,
        type: row.type,
        subject: row.subject,
        time: row.time,
        datacontenttype: 'application/json',
        sequence: row.position.padStart(19, '0'),
        data: row.data,
      });
    }
    count = row.event_count;
    if (++sequence === count) {
      position++;
      sequence = 0;
    }
  }
  return position === through + 1n && sequence === 0 ? events : null;
}
