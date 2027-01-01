import type { SparseTurn } from '../../search/use-sparse-navigation';
import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../../search/visited-pages';

/** Coordinates only; page payloads and private authority belong to ContextVisit. */
type Cursor = string | undefined;
type Movement = { cursor: Cursor; direction: PageMove | 'continuation' };
export class DirectoryWindowNavigation {
  private position: PageTrail;
  private current: Cursor;
  private admitted = false;
  target: Movement | undefined;
  private focus: HTMLElement | undefined;
  private stopFocus: (() => void) | undefined;
  private committedFocus = false;
  private armed = false;
  sparse: SparseTurn = {};

  constructor(cursor?: string, returning?: PageTrail) {
    this.current = cursor;
    this.position = returning ?? startTrail(cursor);
  }

  get trail() {
    return this.position;
  }

  stage(direction: Movement['direction'], cursor: Cursor, keyboardOrigin?: HTMLElement) {
    this.cancelFocus();
    this.sparse = {};
    this.target = { direction, cursor };
    this.armed = true;
    if (keyboardOrigin) {
      this.focus = keyboardOrigin;
      const moved = (event: FocusEvent) => {
        if (event.target !== keyboardOrigin) this.cancelFocus();
      };
      document.addEventListener('focusin', moved);
      this.stopFocus = () => document.removeEventListener('focusin', moved);
    }
  }

  /** The next native address replaces the empty position without consuming its keyboard handoff. */
  follow(cursor: string) {
    this.target = { direction: 'continuation', cursor };
    this.armed = true;
  }

  request(cursor: Cursor, addressChanged = false) {
    // A browser address change replaces a pending target; a reread of that target does not arm it.
    if (addressChanged && this.target && cursor !== this.target.cursor) {
      this.target = undefined;
      this.armed = false;
      this.cancelFocus();
    }
    return this.armed && this.target?.cursor === cursor ? this.target : undefined;
  }
  retry(cursor: Cursor, keyboardOrigin?: HTMLElement) {
    if (this.target && this.target.cursor === cursor) this.stage(this.target.direction, cursor, keyboardOrigin);
  }

  /** Called only by the exact successful, still-current native read. */
  accept(cursor: Cursor, movement: Movement | undefined) {
    if (movement !== this.target || (movement && cursor !== movement.cursor)) return;
    if (movement) {
      if (movement.direction !== 'continuation')
        this.position = this.admitted
          ? advanceTrail(this.position, this.current, cursor, movement.direction)
          : startTrail(cursor);
      this.committedFocus = !!this.focus;
      this.target = undefined;
      this.armed = false;
    } else if (cursor !== this.current) {
      // Browser Back/Forward and direct addresses do not invent a traversal.
      this.position = startTrail(cursor);
      this.cancelFocus();
    }
    this.current = cursor;
    this.admitted = true;
  }

  failed() {
    this.armed = false;
    this.cancelFocus();
  }
  handoff(heading: HTMLElement) {
    if (!this.committedFocus) return;
    const eligible = document.activeElement === this.focus || document.activeElement === document.body;
    this.cancelFocus();
    if (eligible) heading.focus();
  }
  cancelFocus() {
    this.stopFocus?.();
    this.stopFocus = undefined;
    this.focus = undefined;
    this.committedFocus = false;
  }
  dispose() {
    this.cancelFocus();
    this.position = startTrail(undefined);
    this.sparse = {};
    this.current = undefined;
    this.admitted = false;
    this.target = undefined;
    this.armed = false;
  }
}
