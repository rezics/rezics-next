/** Save only immediate identities, in reading order of preference. Never retain row text or paging state. */
export function returnNeighbors(identities: Iterable<string>, opened: string): string[] {
  const ordered = [...new Set(identities)];
  const index = ordered.indexOf(opened);
  if (index < 0) return [];
  return [ordered[index + 1], ordered[index - 1]].filter((id): id is string => id !== undefined);
}

/** Match within the current admitted list. Hints can neither supply links nor add members. */
export function returnedLink(
  links: readonly HTMLAnchorElement[],
  identities: readonly string[],
  identify: (link: HTMLAnchorElement) => string | undefined,
) {
  for (const identity of identities) {
    const found = links.find((link) => identify(link) === identity);
    if (found) return found;
  }
}
