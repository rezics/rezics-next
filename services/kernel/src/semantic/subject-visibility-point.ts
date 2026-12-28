import read from './read-visibility.sql';

/** Read the original Subject's visibility on the caller's snapshot before any redirect resolution. */
export function readSubjectVisibilityPoint(
  client: Parameters<typeof read.run>[0],
  input: Parameters<typeof read.run>[1],
) {
  return read.run(client, input);
}
