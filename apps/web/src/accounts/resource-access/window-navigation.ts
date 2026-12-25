type Cursor = string | undefined;
export type WindowMove = 'first' | 'next' | 'previous' | 'refresh';
export type StagedWindowRead = { move: WindowMove; cursor: Cursor; steps: number };

const PREDECESSOR_LIMIT = 8;

/** Retains admitted cursor coordinates only; grant rows stay with the current AccessState. */
export class AccessWindowNavigation {
  private predecessors: Cursor[] = [];
  private current: Cursor = undefined;
  private staged: StagedWindowRead | null = null;

  private number = 1;

  get position() {
    return {
      number: this.number,
      previous: this.predecessors.length,
      canRestart: this.staged?.cursor !== undefined,
    };
  }

  stageNext(cursor: string): StagedWindowRead | null {
    return this.stage('next', cursor);
  }

  stagePrevious(steps = 1): StagedWindowRead | null {
    if (!Number.isInteger(steps) || steps < 1 || steps > this.predecessors.length) return null;
    return this.stage('previous', this.predecessors.at(-steps), steps);
  }

  stageAuthoritativeFirst(): StagedWindowRead {
    this.staged = { move: 'first', cursor: undefined, steps: 0 };
    return this.staged;
  }

  stageRefresh(): StagedWindowRead | null {
    return this.stage('refresh', this.current);
  }

  retryOrFirst(): StagedWindowRead | null {
    if (this.staged) return this.staged;
    return this.stageAuthoritativeFirst();
  }

  admitReady() {
    const movement = this.staged;
    if (!movement) return;
    if (movement.move === 'next') {
      this.number++;
      this.predecessors.push(this.current);
      if (this.predecessors.length > PREDECESSOR_LIMIT) this.predecessors.shift();
      this.current = movement.cursor;
    } else if (movement.move === 'previous') {
      this.number -= movement.steps;
      this.predecessors.splice(-movement.steps);
      this.current = movement.cursor;
    } else if (movement.move === 'first') {
      this.reset();
    }
    this.staged = null;
  }

  reset() {
    this.number = 1;
    this.predecessors = [];
    this.current = undefined;
    this.staged = null;
  }

  private stage(move: WindowMove, cursor: Cursor, steps = 1): StagedWindowRead | null {
    if (this.staged) return null;
    this.staged = { move, cursor, steps };
    return this.staged;
  }
}
