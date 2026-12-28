import type {
  VisualNovelCatalogApi,
  VisualNovelCatalogDesktopApi,
  VisualNovelCatalogDetails,
} from '@rezics/launcher-contract';
import { record, text } from '../rpc-values';

function catalogDetails(input: unknown): VisualNovelCatalogDetails | null {
  if (input === null) return null;
  const fields = record(input);
  if (Object.keys(fields).length !== 6) throw new Error('Unexpected catalog fields.');
  return {
    title: text(fields.title, 300),
    originalTitle: text(fields.originalTitle, 300, true),
    developer: text(fields.developer, 600, true),
    released: text(fields.released, 10, true),
    vndbId: text(fields.vndbId, 13, true),
    developerIds: text(fields.developerIds, 480, true),
  };
}

export function visualNovelCatalogDesktop(core: VisualNovelCatalogApi) {
  let active: { id: string; controller: AbortController } | undefined;
  const handlers = {
    readVisualNovelCatalog: (instance: unknown) => core.readVisualNovelCatalog(text(instance, 120)),
    saveVisualNovelCatalog: (instance: unknown, value: unknown, revision: unknown) =>
      core.saveVisualNovelCatalog(text(instance, 120), catalogDetails(value), text(revision, 64)),
    async searchVisualNovelCatalog(input: unknown, request: unknown, page: unknown = 1) {
      const query = text(input, 120);
      const id = text(request, 64);
      if (typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1) throw new Error('Invalid VNDB page.');
      if (active?.id === id) throw new Error('This search is already in progress.');
      active?.controller.abort();
      const controller = new AbortController();
      active = { id, controller };
      try {
        const results = await core.searchVisualNovelCatalog(query, controller.signal, page);
        controller.signal.throwIfAborted();
        return results;
      } finally {
        if (active?.controller === controller) active = undefined;
      }
    },
    async cancelVisualNovelCatalogSearch(request: unknown) {
      if (text(request, 64) === active?.id) active.controller.abort();
    },
  } satisfies VisualNovelCatalogDesktopApi;

  return {
    handlers,
    abandonRendererRequests() {
      active?.controller.abort();
    },
  };
}
