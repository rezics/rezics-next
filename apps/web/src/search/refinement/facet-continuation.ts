import { rememberCursor, seenCursor, type CursorHistory } from '../visited-pages';

export const MAX_CACHED_FACET_PROPERTIES = 8;

export class FacetContinuationLedger {
  private readonly consumed = new Map<string, CursorHistory>();
  private readonly retained = new Set<string>();

  constructor(readonly queryIdentity: string) {}

  retain(properties: readonly string[]) {
    this.retained.clear();
    for (const property of properties.slice(0, MAX_CACHED_FACET_PROPERTIES)) this.retained.add(property);
    for (const property of this.consumed.keys()) if (!this.retained.has(property)) this.consumed.delete(property);
  }

  has(property: string, cursor: string) {
    return seenCursor(this.consumed.get(property), cursor);
  }

  reset(property: string) {
    this.consumed.delete(property);
  }

  repeats(property: string, requested: string | undefined, next: string | null | undefined) {
    return (
      (requested !== undefined && this.has(property, requested)) ||
      (next !== null && next !== undefined && (next === requested || this.has(property, next)))
    );
  }

  consume(property: string, cursor: string) {
    if (!this.retained.has(property)) return;
    this.consumed.set(property, rememberCursor(this.consumed.get(property), cursor));
  }
}
