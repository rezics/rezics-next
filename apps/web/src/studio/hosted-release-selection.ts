import type { StudioResult } from './contract';
import type { VersionMovement } from './version-navigation';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import type { HostedOutlineWindowNative, HostedRevision } from './hosted-contract';
import { HostedOutlineWindow, type HostedOutlineWindowState } from './hosted-outline-window';

type ParentPart = Readonly<{ occurrenceId: string; title: string; parentId: string | null }>;
export type ReleaseSelectionState = Readonly<{
  outline: HostedOutlineWindowState;
  /** Only the proposed batch. Native input remains the authority after acknowledgement. */
  occurrenceIds: readonly string[];
  saved: readonly string[];
  required: readonly ParentPart[];
  missingParent: boolean;
}>;

function emptyBatch(outline: HostedOutlineWindowState, saved: readonly string[] = []): ReleaseSelectionState {
  return { outline, saved, occurrenceIds: [], required: [], missingParent: false };
}

// The route accepts 512 IDs per batch and exposes at most 20 rows on the current page.
const retainedParts = 512 - 20;

/** One exact outline page; the preparation visit owns command replay and all native input. */
export class HostedReleaseSelectionWindow {
  private readonly window: HostedOutlineWindow;
  private readonly unsubscribe: () => void;
  private state: ReleaseSelectionState;
  private readonly parts = new Map<string, ParentPart & { stored: boolean }>();
  private readonly chosen = new Set<string>();
  private readonly known = new Set<string>();

  constructor(
    native: HostedOutlineWindowNative,
    source: HistoricalReaderSource,
    accountId: string,
    revision: HostedRevision,
    current: () => boolean,
    check: (ids: string[], known: ReadonlySet<string>, signal: AbortSignal) => Promise<StudioResult<string[]>>,
    private readonly changed: (state: ReleaseSelectionState) => void,
  ) {
    let saved: string[] = [];
    this.window = new HostedOutlineWindow(
      {
        readOutlineWindow: async (input, signal) => {
          const result = await native.readOutlineWindow(input, signal);
          if (!result.ok || !current() || signal.aborted) return result;
          const ids = new Set(
            result.value.items.filter((item) => item.availability === 'available').map((item) => item.occurrenceId),
          );
          const stored = await check([...ids], this.known, signal);
          if (!stored.ok) return stored;
          if (current() && !signal.aborted) {
            saved = stored.value;
            this.remember(saved);
          }
          return result;
        },
      },
      source,
      accountId,
      revision,
      current,
    );

    this.state = emptyBatch(this.window.snapshot());
    this.unsubscribe = this.window.subscribe(() => {
      const outline = this.window.snapshot();
      this.chosen.clear();
      if (outline.kind === 'ready') {
        const seen = new Set<string>();
        for (const item of outline.page.items) {
          const { occurrenceId, parentId } = item;
          const stored = saved.includes(occurrenceId);
          this.parts.delete(occurrenceId);
          if (!seen.has(occurrenceId) && item.kind === 'part' && item.availability === 'available')
            this.parts.set(occurrenceId, { occurrenceId, parentId, title: item.title, stored });
          seen.add(occurrenceId);
        }
        while (this.parts.size > retainedParts) this.parts.delete(this.parts.keys().next().value!);
      } else if (outline.kind === 'ended') this.parts.clear();
      this.state = emptyBatch(outline, outline.kind === 'ready' ? saved : []);
      this.changed(this.state);
    });
  }

  private remember(ids: readonly string[]) {
    for (const id of ids) {
      if (this.known.size >= 512) break;
      this.known.add(id);
    }
  }

  snapshot = () => this.state;
  toggle = (occurrenceId: string) => {
    const { outline, required } = this.state;
    if (
      outline.kind !== 'ready' ||
      this.state.saved.includes(occurrenceId) ||
      required.some((part) => part.occurrenceId === occurrenceId)
    )
      return;
    const matches = outline.page.items.filter((item) => item.occurrenceId === occurrenceId);
    if (matches.length !== 1 || matches[0]?.availability !== 'available') return;
    if (!this.chosen.delete(occurrenceId)) this.chosen.add(occurrenceId);

    // Propose only disclosed Part titles from this exact draft. Recompute on every change
    // so removing the last child drops only its implicit ancestors.
    const parents = new Map<string, ParentPart>();
    let missingParent = false;
    for (const item of outline.page.items) {
      if (!this.chosen.has(item.occurrenceId)) continue;
      const seen = new Set([item.occurrenceId]);
      let id = item.parentId;
      while (id) {
        const part = this.parts.get(id);
        if (!part || seen.has(id)) {
          missingParent = true;
          break;
        }
        if (!part.stored && !this.chosen.has(id)) parents.set(id, part);
        seen.add(id);
        id = part.parentId;
      }
    }
    this.state = {
      outline,
      saved: this.state.saved,
      occurrenceIds: [...parents.keys(), ...this.chosen],
      required: [...parents.values()],
      missingParent,
    };
    this.changed(this.state);
  };
  acknowledged = () => {
    for (const id of this.state.occurrenceIds) {
      const part = this.parts.get(id);
      if (part) this.parts.set(id, { ...part, stored: true });
    }
    this.chosen.clear();
    this.remember(this.state.occurrenceIds);
    const { outline } = this.state;
    const saved =
      outline.kind === 'ready'
        ? outline.page.items
            .filter(
              (item) =>
                this.state.saved.includes(item.occurrenceId) || this.state.occurrenceIds.includes(item.occurrenceId),
            )
            .map((item) => item.occurrenceId)
        : [];
    this.state = emptyBatch(outline, saved);
    this.changed(this.state);
  };
  load = () => this.window.load();
  title(id: string) {
    return this.parts.get(id)?.title;
  }
  get navigation() {
    return this.window.navigation;
  }
  move = (movement: VersionMovement) => this.window.move(movement);
  dispose = () => {
    this.unsubscribe();
    this.chosen.clear();
    this.parts.clear();
    this.known.clear();
    this.window.dispose();
  };
}
