import type { Envelope } from './log.ts';

export function effectWorkflowId(
  envelope: Pick<Envelope, 'epoch' | 'partition' | 'position'>,
  eventSeq: number,
  name: string,
): string {
  return `fx:${envelope.epoch}:${envelope.partition}:${envelope.position}:${eventSeq}:${name}`;
}
