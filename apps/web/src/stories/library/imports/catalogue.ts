import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { type ReviewItem, reviewSummary } from '../../../kernel/fixtures/collection-showcase';

export function cataloguePreviews(items: Record<string, ReviewItem>) {
  const previous = globalThis.fetch;
  const read: typeof fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
    const { origin, pathname, searchParams } = new URL(input instanceof Request ? input.url : input, location.href);
    if (origin !== storyKernelOrigin || pathname !== '/v1/subjects/previews') return previous(input, init);
    return Response.json({
      previews: (searchParams.get('ids') ?? '').split(',').flatMap((original) => {
        const entry = items[original];
        if (!entry) return [];
        return [
          {
            original,
            summary: { ...reviewSummary(entry), id: original },
            typeLabel: entry.type === 'schema:VideoGame' ? 'Game' : entry.type === 'schema:Book' ? 'Book' : 'Anime',
            artwork: [],
          },
        ];
      }),
    });
  }, previous);
  globalThis.fetch = read;
  return () => {
    if (globalThis.fetch === read) globalThis.fetch = previous;
  };
}
