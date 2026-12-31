import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../search/visited-pages';

/** Coordinates only. Admission and route/read lifetimes belong to the mounted current reader. */
export type SalesCoordinate = string | undefined;
export class CreatorSalesWindows {
  trail: PageTrail;
  current: SalesCoordinate;
  staged: { movement: PageMove; cursor: SalesCoordinate } | undefined;

  constructor(cursor: SalesCoordinate) {
    this.current = cursor;
    this.trail = startTrail(cursor);
  }
  stage(movement: PageMove, cursor: SalesCoordinate) {
    this.staged = { movement, cursor };
  }
  /** Called only for the exact staged coordinate after current-reader ready admission. */
  accept() {
    const target = this.staged!;
    this.trail = advanceTrail(this.trail, this.current, target.cursor, target.movement, 8);
    this.current = target.cursor;
    this.staged = undefined;
  }
}
