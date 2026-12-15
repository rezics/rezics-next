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
export type Envelope = {
    partition: number;
    epoch: number;
    position: bigint;
    events: CloudEvent[];
};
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
export declare function parseRows(rows: LogRow[], partition: number, checkpoint: {
    epoch: number | null;
    position: bigint;
}): {
    envelopes: Envelope[];
    reason?: StopReason;
};
