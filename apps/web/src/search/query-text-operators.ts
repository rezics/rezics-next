/** Match typed operator characters, including a negation at the beginning of an operand. */
export function usesQueryTextOperators(query: string) {
  return /[()|"\\]|(?:^|\p{White_Space})-/u.test(query);
}
