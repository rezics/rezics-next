/** The native prefix bound counts code points, while HTML maxlength counts UTF-16 units. */
export function validSuggestionText(q: string): boolean {
  return q.length <= 128 && [...q].length >= 1 && [...q].length <= 64;
}
