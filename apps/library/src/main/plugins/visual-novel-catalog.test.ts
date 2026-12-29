import { expect, mock, test } from 'bun:test';
import { visualNovelCatalogDesktop } from './visual-novel-catalog';

test('desktop catalog commands isolate request cancellation and reject extra instance data', async () => {
  const requests: AbortSignal[] = [];
  const save = mock(async () => ({ revision: 'next', details: null }));
  const desktop = visualNovelCatalogDesktop({
    saveVisualNovelCatalog: save,
    readVisualNovelCatalog: save,
    async searchVisualNovelCatalog(_query, signal) {
      requests.push(signal!);
      return new Promise<never>((_, reject) =>
        signal!.addEventListener('abort', () => reject(new Error('cancelled')), { once: true }),
      );
    },
  });
  const api = desktop.handlers;
  expect(() => api.saveVisualNovelCatalog('game-1', { subjectId: 'private' }, 'rev')).toThrow('Unexpected');
  expect(save).not.toHaveBeenCalled();
  await expect(api.searchVisualNovelCatalog({ query: 'Sky', url: 'https://example.invalid' }, 'a')).rejects.toThrow();
  expect(requests).toHaveLength(0);
  const one = api.searchVisualNovelCatalog('Sky', 'a');
  await expect(api.searchVisualNovelCatalog('Sky', 'a')).rejects.toThrow('already');
  const two = api.searchVisualNovelCatalog('Blue', 'b');
  await expect(one).rejects.toThrow('cancelled');
  await api.cancelVisualNovelCatalogSearch('a');
  expect(requests[1]?.aborted).toBe(false);
  await api.cancelVisualNovelCatalogSearch('b');
  await expect(two).rejects.toThrow('cancelled');
  const three = api.searchVisualNovelCatalog('Sun', 'c');
  desktop.abandonRendererRequests();
  await expect(three).rejects.toThrow('cancelled');
});
