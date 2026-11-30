export type ReactionFailure = { ok: false; reason: 'unavailable' };
export type { ReactionKind } from '@rezics/ui/reaction-kinds';
import type { ReactionKind } from '@rezics/ui/reaction-kinds';
export type ChangeReactionInput = {
  target: 'thread' | 'post' | 'subject';
  id: string;
  kind: ReactionKind | null;
  expectedReader?: string;
};
