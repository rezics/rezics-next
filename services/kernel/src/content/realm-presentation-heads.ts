import read from './community-presentation-realms.sql';

/** Exact active heads in the caller's snapshot. The caller still verifies address claims and read access. */
export function readRealmPresentationHeads(
  client: Parameters<typeof read.run>[0],
  input: Parameters<typeof read.run>[1],
) {
  return read.run(client, input);
}
