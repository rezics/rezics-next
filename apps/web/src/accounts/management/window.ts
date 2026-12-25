import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../../search/visited-pages';
import type { Cursors } from './data';

export type Feed = keyof Cursors;
export type Movement = PageMove;
type Coordinate = string | undefined;
export type DirectoryPages = Pick<Record<Feed, number | null>, 'organizationsCursor' | 'operatorsCursor'>;
const feeds: Feed[] = ['organizationsCursor', 'operatorsCursor', 'membersCursor'];

/** A mounted visit owns coordinates only. Native replacements remain the sole source of rows. */
export class ManagementWindow {
  private trails: Record<Feed, PageTrail>;
  private current: Cursors;
  private pending: { field: Feed; movement: Movement; target: Cursors } | undefined;
  private retired = false;

  constructor(cursors: Cursors, returning?: DirectoryPages) {
    this.current = { ...cursors };
    this.trails = {
      organizationsCursor: startTrail(cursors.organizationsCursor, returning?.organizationsCursor),
      operatorsCursor: startTrail(cursors.operatorsCursor, returning?.operatorsCursor),
      membersCursor: startTrail(cursors.membersCursor),
    };
  }

  trail(field: Feed) {
    return this.trails[field];
  }

  request(field: Feed, cursor: Coordinate, movement: Movement, address: Cursors): Cursors {
    const target = { ...address };
    if (cursor === undefined) delete target[field];
    else target[field] = cursor;
    this.pending = { field, movement, target };
    return target;
  }

  pendingField(): Feed | undefined {
    return this.pending?.field;
  }

  /** Failure and refresh do not alter the last admitted history or the pending exact target. */
  admit(cursors: Cursors, admitted: (field: Feed) => boolean): void {
    if (this.retired) return;
    const pending = this.pending;
    if (pending && feeds.every((field) => cursors[field] === pending.target[field])) {
      const { field, movement } = pending;
      if (!admitted(field)) return;
      this.trails[field] = advanceTrail(this.trails[field], this.current[field], cursors[field], movement);
      this.current = { ...cursors };
      this.pending = undefined;
    } else if (!pending) {
      // A browser history/direct address is readable, but supplies no invented predecessor.
      for (const field of feeds) {
        if (this.current[field] !== cursors[field]) this.trails[field] = startTrail(cursors[field]);
      }
      this.current = { ...cursors };
    }
  }

  retire(): void {
    this.retired = true;
    this.current = {};
    this.pending = undefined;
    for (const field of feeds) {
      this.trails[field] = { page: null, prior: [] };
    }
  }
}
