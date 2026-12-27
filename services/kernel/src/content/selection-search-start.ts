/** Only an internal selection search can ask for the same source boundary again.
 * The native reader retains its validated position and binding. Search calls the
 * encoder only after the complete read succeeds, never on an unverified token. */
export type SearchStart = { readonly token: string; renew?: () => string | Promise<string> };
export type SearchSourceInput<T> = Omit<T, 'cursor'> & { cursor?: string | SearchStart };

export function searchSourceInput<T extends { cursor?: string | SearchStart }>({ cursor, ...criteria }: T) {
  const start = typeof cursor === 'object' ? cursor : undefined;
  const token = typeof cursor === 'string' ? cursor : start?.token;
  return { start, input: { ...criteria, ...(token === undefined ? {} : { cursor: token }) } };
}
