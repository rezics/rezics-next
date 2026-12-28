import read from './realm-read.sql';

export type ActiveRealmHead = NonNullable<Awaited<ReturnType<typeof read.run>>>;

/** Read the exact active revision at the caller's time and snapshot. The caller owns disclosure. */
export function readActiveRealmHead(client: Parameters<typeof read.run>[0], input: Parameters<typeof read.run>[1]) {
  return read.run(client, input);
}
