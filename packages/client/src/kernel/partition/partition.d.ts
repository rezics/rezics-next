export type Partition = { partitionNo: number; node: string; writeState: WriteState; movedTo: string | null; epoch: number; position: bigint; };
export type WriteState = 'active' | 'fenced' | 'moved';
