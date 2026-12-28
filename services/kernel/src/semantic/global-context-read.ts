import read from './setup-read-global.sql';

/** Probe the Global context on route zero in the caller's transaction. */
export function readGlobalContext(
  client: Parameters<typeof read.run>[0],
  contextId: Parameters<typeof read.run>[1]['context_id'],
) {
  return read.run(client, { route: 0, context_id: contextId });
}
