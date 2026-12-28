import { location } from './highlights';

export type ReadingPlace = { added: string; part: number; start?: number; finished?: true };

export function progress(place: ReadingPlace): 'Read' | 'In progress' | 'Unread' {
  if (place.finished) return 'Read';
  return place.start !== undefined || place.part ? 'In progress' : 'Unread';
}

export function placeLabel(place: ReadingPlace, parts: string[]) {
  if (place.start !== undefined) return location(parts, place.start).label;
  return 'Part ' + (place.part + 1);
}

export function validPlace(place: ReadingPlace, body: string, parts: string[]) {
  const { part, start, finished } = place;
  if (finished !== undefined && finished !== true) return false;
  if (!Number.isInteger(part) || part < 0 || part >= parts.length) return false;
  if (start === undefined) return true;
  return (
    Number.isInteger(start) &&
    start >= 0 &&
    start < body.length &&
    !/[\uDC00-\uDFFF\s]/.test(body[start]!) &&
    location(parts, start).part === part
  );
}
