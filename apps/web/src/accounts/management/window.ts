import type { Cursors } from './data';

export type Feed = keyof Cursors;
export type Movement = 'next' | 'previous' | 'first';
type Coordinate = string | undefined;
export type DirectoryPages = Pick<Record<Feed, number | null>, 'organizationsCursor' | 'operatorsCursor'>;
const feeds: Feed[] = ['organizationsCursor', 'operatorsCursor', 'membersCursor'];

/** A mounted visit owns coordinates only. Native replacements remain the sole source of rows. */
export class ManagementWindow {
  private prior: Record<Feed, Coordinate[]> = { organizationsCursor: [], operatorsCursor: [], membersCursor: [] };
  private page: Record<Feed, number | null>;
  private current: Cursors;
  private pending: { field: Feed; movement: Movement; target: Cursors } | undefined;
  private retired = false;

  constructor(cursors: Cursors, returning?: DirectoryPages) {
    this.current = { ...cursors };
    this.page = {
      organizationsCursor: cursors.organizationsCursor ? (returning?.organizationsCursor ?? null) : 1,
      operatorsCursor: cursors.operatorsCursor ? (returning?.operatorsCursor ?? null) : 1,
      membersCursor: cursors.membersCursor ? null : 1,
    };
  }

  trail(field: Feed): { page: number | null; prior: readonly Coordinate[] } {
    return { page: this.page[field], prior: this.prior[field] };
  }

  private reset(field: Feed, cursor: Coordinate) {
    this.prior[field] = [];
    this.page[field] = cursor === undefined ? 1 : null;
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
      const prior = this.prior[field];
      const page = this.page[field];
      if (movement === 'first') this.reset(field, cursors[field]);
      else if (movement === 'previous') {
        const at = prior.lastIndexOf(cursors[field]);
        if (at < 0) this.reset(field, cursors[field]);
        else {
          this.page[field] = page === null ? null : page - (prior.length - at);
          this.prior[field] = prior.slice(0, at);
        }
      } else if (this.current[field] !== cursors[field]) {
        if (page !== null) this.page[field] = page + 1;
        this.prior[field].push(this.current[field]);
        this.prior[field] = this.prior[field].slice(-8);
      }
      this.current = { ...cursors };
      this.pending = undefined;
    } else if (!pending) {
      // A browser history/direct address is readable, but supplies no invented predecessor.
      for (const field of feeds) {
        if (this.current[field] !== cursors[field]) this.reset(field, cursors[field]);
      }
      this.current = { ...cursors };
    }
  }

  retire(): void {
    this.retired = true;
    this.current = {};
    this.pending = undefined;
    for (const field of feeds) {
      this.prior[field] = [];
      this.page[field] = null;
    }
  }
}
