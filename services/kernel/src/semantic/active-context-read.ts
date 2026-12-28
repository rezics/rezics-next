import read from './read-context.sql';

/** Read the active Context at the supplied key. The caller checks its kind and authority on this snapshot. */
export function readActiveContext(client: Parameters<typeof read.run>[0], input: Parameters<typeof read.run>[1]) {
  return read.run(client, input);
}
