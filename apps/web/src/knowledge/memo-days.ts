import { firstMemos, type MemoPosition } from './memo-return';

// Shift the calendar label, not the instant. A change of offset can even skip local midnight.
export function shiftDay(value: string, shift: number) {
  const date = new Date(value + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + shift);
  return date.toISOString().slice(0, 10);
}

export function day(iso?: string, shift = 0) {
  if (!iso) return '';
  const date = new Date(iso);
  const label = [
    date.getFullYear().toString().padStart(4, '0'),
    ('0' + (date.getMonth() + 1)).slice(-2),
    ('0' + date.getDate()).slice(-2),
  ].join('-');
  return shift ? shiftDay(label, shift) : label;
}

export function midnight(value: string, next = false) {
  return new Date((next ? shiftDay(value, 1) : value) + 'T00:00:00').toISOString();
}

export function journalDay(position: MemoPosition, date: string): MemoPosition {
  // Return to the chosen archive page. A write in the journal can fill a previously empty window.
  const { resume: _, ...archive } = position.beforeJournal ?? position;
  return {
    ...firstMemos({ from: midnight(date), until: midnight(date, true) }),
    beforeJournal: archive,
  };
}
