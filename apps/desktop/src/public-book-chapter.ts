export async function checkPublicBookChapter(
  webOrigin: string,
  chapter: string,
  signal: AbortSignal,
): Promise<'public' | 'concealed' | 'unavailable'> {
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
  } catch {
    // Keep the last checkpoint when the authority could not be reached.
  }
  return 'unavailable';
}
