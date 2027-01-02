import type { SparseTurn } from '../../search/use-sparse-navigation';
import { classificationAddressKey } from './inventory';
import { classificationPair } from './selection';
import type { ClassificationFrontier } from './types';

/** Coordinates only: eight admitted predecessors, current, and one exact uncommitted target. */
export class ClassificationWindows {
  path: (string | null)[] = [];
  private firstPage: number | null = null;
  sparse: SparseTurn = {};
  private replacing = false;
  selected: string | null = null;
  staged: ClassificationFrontier | null = null;
  focus = false;

  retire() {
    this.path = [];
    this.sparse = {};
    this.replacing = false;
    this.firstPage = null;
    this.selected = null;
    this.staged = null;
    this.focus = false;
  }

  trail(frontier: ClassificationFrontier) {
    const index = this.path.lastIndexOf(frontier.cursor);
    return {
      page: this.firstPage === null || index < 0 ? (frontier.cursor === null ? 1 : null) : this.firstPage + index,
      prior: this.path.slice(0, Math.max(0, index)).map((cursor) => cursor ?? undefined),
    };
  }

  previous(frontier: ClassificationFrontier): { cursor: string | null } | null {
    const index = this.path.lastIndexOf(frontier.cursor);
    return index > 0 ? { cursor: this.path[index - 1]! } : null;
  }

  stage(target: ClassificationFrontier, keyboard: boolean, replacing = false) {
    this.replacing = replacing;
    if (!replacing) this.sparse = {};
    this.staged = target;
    this.focus = keyboard;
  }

  /** Called only after the exact native response and private reader guards admit it. */
  admit(frontier: ClassificationFrontier) {
    const staged = this.staged;
    const pair = frontier.selected ? classificationPair(frontier.selected) : null;
    if (staged && classificationAddressKey(staged) !== classificationAddressKey(frontier)) {
      this.staged = null;
      this.focus = false;
    }
    const focus = this.focus;
    if (pair !== this.selected) this.path = [];
    this.selected = pair;
    const index = this.path.lastIndexOf(frontier.cursor);
    if (frontier.cursor === null) {
      this.path = [null];
      this.firstPage = 1;
    } else if (index >= 0) {
      this.path = this.path.slice(0, index + 1);
    } else if (this.replacing && this.staged && this.path.length) {
      this.path = [...this.path.slice(0, -1), frontier.cursor];
    } else if (this.staged && this.path.length) {
      if (this.firstPage !== null && this.path.length === 9) this.firstPage++;
      this.path = [...this.path, frontier.cursor].slice(-9);
    } else {
      this.path = [frontier.cursor];
      this.firstPage = null;
    }
    this.staged = null;
    this.replacing = false;
    this.focus = false;
    return focus;
  }
}
