import read from './realm-read.sql';
import presentations from './realm-presentation-heads.sql';

export type ActiveRealmHead = NonNullable<Awaited<ReturnType<typeof read.run>>>;

/** Read the exact active revision at the caller's time and snapshot. The caller owns disclosure. */
export function readActiveRealmHead(client: Parameters<typeof read.run>[0], input: Parameters<typeof read.run>[1]) {
  return read.run(client, input);
}

/** Read a bounded batch on the caller's snapshot. Each surface still owns access and active address checks. */
export function readRealmPresentationHeads(
  client: Parameters<typeof presentations.run>[0],
  keys: readonly { route: number | null; id: string }[],
) {
  return presentations.run(client, { keys: JSON.stringify(keys) });
}
