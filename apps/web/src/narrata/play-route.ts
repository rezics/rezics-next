import * as v from 'valibot';
import { parseHostedBookSearch, pinnedBookSelection, type HostedBookSearch } from '../books/reader/address';
import { hostedId } from '../books/reader/native-api';

export { narrataPlayLabel } from './book';

/** Native continuations bind the exact language query and viewer. Keep the
 * release and placement as a seek when either can change during play. */
export function renewPlayWindow<T extends HostedBookSearch>(origin: T) {
  if (!origin.cursor && !origin.returnCursor) return origin;
  return {
    ...origin,
    cursor: undefined,
    returnCursor: undefined,
    ...(pinnedBookSelection(origin) && { seek: 'chapter' as const }),
  };
}

/** Playback admits only the release. Public return coordinates are used solely to build fresh reader visits. */
export function parsePlaySearch(search: Record<string, unknown>) {
  const reading = parseHostedBookSearch(search);
  return { ...reading, release: v.parse(hostedId, reading.release) };
}
