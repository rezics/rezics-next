import { RELEASE_LIMITS } from '@rezics/definitions/contract';
import { rememberCursor, seenCursor, type CursorHistory } from './visited-pages';

// The registry permits released Subject types plus Account, Collection, Review, Realm and Template.
const maximumKinds = RELEASE_LIMITS.types + 5;

/** Every nonterminal page contributes a new ID from the release and its fixed owner directory. */
export class KindContinuationLedger {
  private consumed: CursorHistory | undefined;
  private readonly seen = new Set<string>();

  constructor(private readonly initial: readonly string[]) {
    this.restart();
  }

  restart() {
    this.consumed = undefined;
    this.seen.clear();
    for (const id of this.initial) this.seen.add(id);
  }

  accept(requested: string, ids: readonly string[], next: string | null) {
    if (
      ids.length > 8 ||
      this.seen.size + ids.length > maximumKinds ||
      (ids.length === 0 && next !== null) ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => this.seen.has(id)) ||
      (next !== null && (next === requested || seenCursor(this.consumed, next)))
    )
      return false;
    this.consumed = rememberCursor(this.consumed, requested);
    for (const id of ids) this.seen.add(id);
    return true;
  }
}
