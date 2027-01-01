import type { ChangeReactionInput, ReactionFailure, ReactionSnapshot } from '../reaction-request';

export type ReactionObservation = Pick<ChangeReactionInput, 'id' | 'target' | 'kind' | 'expectedReader'>;

/** An opaque original command for Home's existing page owner, independent of later advice. */
export type ReactionCommandRecovery = {
  start(command: {
    key: string;
    reader: string | null;
    credential: string | null;
    retry(): Promise<{ ok: true } | ReactionFailure>;
  }): void;
  uncertain(key: string, observe?: ReactionObservation): void;
  accepted(key: string): void;
};

type Watermark = ReactionSnapshot['reactionsAsOf'];

/** A refreshed count projection must not move behind the one that supplied the action. */
export function reactionProjectionCurrent(current: Watermark, floor: Watermark) {
  if (!current) return false;
  if (!floor || current.epoch !== floor.epoch) return !floor || current.epoch > floor.epoch;
  return (
    /^\d+$/.test(current.position) && /^\d+$/.test(floor.position) && BigInt(current.position) >= BigInt(floor.position)
  );
}
