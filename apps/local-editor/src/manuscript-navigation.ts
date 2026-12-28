import type { ChangeDesc, EditorSelection, StateEffect, Text } from '@codemirror/state';

export function lineAnchor(doc: Text, number: number) {
  const line = doc.line(Math.min(number, doc.lines));
  return number > doc.lines ? doc.length : line.from + Number(number === 1 && line.text.startsWith('\uFEFF'));
}

export type PreviewPosition = { at: number; previous: boolean; scrollTop: number; heading?: number; offset?: number };
export type Place = {
  selection: EditorSelection;
  scroll?: { snapshot: StateEffect<unknown>; width: number; height: number };
  preview?: PreviewPosition;
};

// This belongs to one open visit. No entry retains a document or file handle.
export class ManuscriptNavigation {
  private back: Place[] = [];
  private forward: Place[] = [];
  private previous?: Place;

  get canGoBack() {
    return this.back.length > 0;
  }
  get canGoForward() {
    return this.forward.length > 0;
  }

  leave(place: Place) {
    this.previous = place;
    this.forward.length = 0;
    this.back.push(place);
    if (this.back.length > 50) this.back.shift();
  }

  stops() {
    const stops = (['back', 'forward'] as const).flatMap((direction) =>
      this[direction]
        .slice()
        .reverse()
        .map((place, index) => ({ direction, steps: index + 1, place })),
    );
    // Enter returns to the place just left, even after skipping several stops.
    const last = stops.findIndex((stop) => stop.place === this.previous);
    if (last > 0) stops.unshift(...stops.splice(last, 1));
    return stops;
  }

  go(direction: 'back' | 'forward', current: Place, steps = 1) {
    const path = this[direction];
    if (!Number.isInteger(steps) || steps < 1 || steps > path.length) return;
    const returnPath = direction === 'back' ? this.forward : this.back;
    this.previous = current;
    returnPath.push(current);
    for (let i = 1; i < steps; i++) returnPath.push(path.pop()!);
    return path.pop();
  }

  remap(visit: (place: Place) => void) {
    for (const place of [...this.back, ...this.forward]) visit(place);
  }

  map(changes: ChangeDesc) {
    this.remap((place) => {
      place.selection = place.selection.map(changes);
      if (place.scroll) {
        const snapshot = place.scroll.snapshot.map(changes);
        place.scroll = snapshot && { ...place.scroll, snapshot };
      }
      if (place.preview) {
        place.preview.at = changes.mapPos(place.preview.at, place.preview.previous ? -1 : 1);
        if (place.preview.heading !== undefined) place.preview.heading = changes.mapPos(place.preview.heading, 1);
      }
    });
  }
}
