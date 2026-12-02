export async function checkPublicBookChapter(
  webOrigin: string,
  chapter: string,
  signal: AbortSignal,
): Promise<'public' | 'concealed' | 'unavailable' | 'unreachable'> {
  try {
    const query = new URLSearchParams({ href: chapter });
    const response = await fetch(`${webOrigin}/_desktop/public-book-chapter?${query}`, {
      method: 'HEAD',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(5_000)]),
    });
    const cache = response.headers
      .get('cache-control')
      ?.toLowerCase()
      .split(',')
      .map((value) => value.trim());
    if (!cache?.includes('no-store') || response.headers.get('x-rezics-public-book-chapter') !== chapter)
      return 'unavailable';
    if (response.status === 204) return 'public';
    if (response.status === 404) return 'concealed';
  } catch (error) {
    if (!signal.aborted && error instanceof TypeError && unreachable(error.cause)) return 'unreachable';
    // Keep the last checkpoint when the authority could not be reached.
  }
  return 'unavailable';
}

function unreachable(cause: unknown): boolean {
  if (cause instanceof AggregateError) return cause.errors.length > 0 && cause.errors.every(unreachable);
  return (
    cause !== null &&
    typeof cause === 'object' &&
    'code' in cause &&
    (cause.code === 'ECONNREFUSED' ||
      cause.code === 'ENOTFOUND' ||
      cause.code === 'ENETUNREACH' ||
      cause.code === 'EHOSTUNREACH' ||
      cause.code === 'UND_ERR_CONNECT_TIMEOUT')
  );
}
