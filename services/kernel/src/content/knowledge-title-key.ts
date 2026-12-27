/** Lowercase one code point at a time so a prefix also matches inside a word (e.g. Greek sigma).
 * At most four bytes per UTF-16 unit fit the B-tree even with the ID tie-breaker. */
export function knowledgeTitleKey(title: string) {
  return Buffer.from(Array.from(title.trim(), (letter) => letter.toLowerCase()).join(''));
}
