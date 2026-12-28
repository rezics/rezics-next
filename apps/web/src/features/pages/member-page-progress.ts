import { rememberCursor, seenCursor } from '../../search/visited-pages';
export { RECENT_CURSOR_LIMIT as MEMBER_CURSOR_HISTORY_LIMIT } from '../../search/visited-pages';

export function memberPageCursor(body: Record<string, unknown>): string | undefined {
  return typeof body.next === 'string' && body.next.length > 0 ? body.next : undefined;
}

export function createMemberPageProgress(initial?: string) {
  let history = initial ? rememberCursor(undefined, initial) : undefined;
  return {
    accept(next?: string): boolean {
      if (!next) return true;
      if (seenCursor(history, next)) return false;
      history = rememberCursor(history, next);
      return true;
    },
    get retainedCursors() {
      if (!history) return 0;
      return history.recent.length + Number(!history.recent.includes(history.anchor));
    },
  };
}
