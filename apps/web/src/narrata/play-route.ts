import * as v from 'valibot';
import { parseHostedBookSearch } from '../books/reader/address';
import { hostedId } from '../books/reader/native-api';

export { narrataPlayLabel } from './book';

/** Playback admits only the release. Public return coordinates are used solely to build fresh reader visits. */
export function parsePlaySearch(search: Record<string, unknown>) {
  const reading = parseHostedBookSearch(search);
  return { ...reading, release: v.parse(hostedId, reading.release) };
}
