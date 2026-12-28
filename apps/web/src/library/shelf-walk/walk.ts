import type { CopyItem, CopiesPageData } from '../copies-read';
import type { CopyLoanSummary } from '../loans-actions';

// Bound both sparse walks and dense ones. Keep full private details for the active page only.
export const WALK_PAGES = 20;
export type Mark = 'here' | 'away' | 'skip';
export type Outcome = Mark | 'loan' | 'conflict' | 'pending' | 'unknown';
export type Position = { index: number; cursor: string | undefined };
type Observation = { revision: number; subject: string | undefined; mark: Mark | undefined; outcome: Outcome };
type Page = { cursor: string | undefined; entries: Map<string, Observation> };
export type Sheet = Position & {
  pages: Page[];
  through: number;
  copies: CopyItem[];
  next: string | null;
  restarted: boolean;
  changed: string[];
};

export function outcome(mark: Mark | undefined, loan: CopyLoanSummary | null | undefined): Outcome {
  if (loan === undefined) return 'unknown';
  if (!loan) return mark ?? 'pending';
  return mark === 'here' || loan.direction === 'borrowed' ? 'conflict' : 'loan';
}

export function withEntries(sheet: Sheet, entries: Map<string, Observation>): Sheet {
  const pages = sheet.pages.slice();
  pages[sheet.index] = { cursor: sheet.cursor, entries };
  return { ...sheet, pages };
}

export function reconcile(previous: Sheet | undefined, position: Position, page: CopiesPageData): Sheet {
  const restarted = !!page.cursorRestarted;
  const { copies, next } = page;
  const index = restarted || position.index === WALK_PAGES ? 0 : position.index;
  const cursor = restarted ? undefined : position.cursor;
  const old = position.index === WALK_PAGES && !restarted ? undefined : previous;
  const pages = old?.pages.slice() ?? [];
  const entries = new Map<string, Observation>();
  const changed = new Set(pages[index]?.entries.keys());
  for (const { id, revision, subject } of copies) {
    const from = pages.findIndex((part) => part.entries.has(id));
    const last = pages[from]?.entries.get(id);
    const same = last && last.revision === revision && last.subject === subject?.id;
    if (last && !same) changed.add(id);
    else changed.delete(id);
    entries.set(id, { revision, subject: subject?.id, mark: same ? last.mark : undefined, outcome: 'unknown' });
    // Moving across a boundary never counts a Copy twice, even if the prior page hasn't been revisited.
    if (from >= 0 && from !== index) {
      const source = pages[from]!;
      if (source === old?.pages[from]) pages[from] = { ...source, entries: new Map(source.entries) };
      pages[from]!.entries.delete(id);
    }
  }
  pages[index] = { cursor, entries };
  // A new frontier invalidates later totals. Recover their marks only on matching fresh rows.
  const linked = !restarted && next && next === pages[index + 1]?.cursor;
  const through = linked ? Math.max(index, old?.through ?? 0) : index;
  return { index, cursor, pages, through, copies, next, restarted, changed: [...changed] };
}
