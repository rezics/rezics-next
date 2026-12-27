import type { ChangeDesc, EditorSelection, StateEffect, Text } from '@codemirror/state';

export function lineAnchor(doc: Text, number: number) {
  const line = doc.line(Math.min(number, doc.lines));
  return number > doc.lines ? doc.length : line.from + Number(number === 1 && line.text.startsWith('\uFEFF'));
}

export type PreviewPosition = { at: number; previous: boolean; scrollTop: number };
export type Place = {
  selection: EditorSelection;
  scroll?: { snapshot: StateEffect<unknown>; width: number; height: number };
  preview?: PreviewPosition;
};

// This belongs to one open visit. No entry retains a document or file handle.
export class ManuscriptNavigation {
  private back: Place[] = [];
  private forward: Place[] = [];

  get canGoBack() {
    return this.back.length > 0;
  }
  get canGoForward() {
    return this.forward.length > 0;
  }

  leave(place: Place) {
    this.forward.length = 0;
    this.back.push(place);
    if (this.back.length > 50) this.back.shift();
  }

  go(direction: 'back' | 'forward', current: Place) {
    const destination = this[direction].pop();
    if (destination) (direction === 'back' ? this.forward : this.back).push(current);
    return destination;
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
      if (place.preview) place.preview.at = changes.mapPos(place.preview.at);
    });
  }
}
