import type { HostedCatalogueApi } from '../books/reader/native-api';
import * as v from 'valibot';
import { storedSaves, type SavedEdition, type SavedEditions } from './saved-editions';

/** Admit each distinct catalogue once. A title never grants a link to a different edition. */
export async function describeSaves(api: HostedCatalogueApi, body: unknown, preview: boolean): Promise<SavedEditions> {
  const data = v.parse(storedSaves, body);
  const current = new Map<string, ReturnType<HostedCatalogueApi['catalogue']>>();
  const items = await Promise.all(
    data.items.slice(0, preview ? 3 : 8).map(async (item): Promise<SavedEdition> => {
      const { catalogueId, releaseId } = item;
      let request = current.get(catalogueId);
      if (!request) {
        request = api.catalogue(catalogueId, { kind: 'publication', includeTitle: '1' });
        current.set(catalogueId, request);
      }
      const publication = await request;
      const hidden = (state: string): SavedEdition => ({
        ...item,
        title: null,
        earlier: false,
        latest: null,
        availability: state === 'unavailable' || state === 'changed' ? 'unavailable' : 'denied',
      });
      if (publication.state !== 'ready') return hidden(publication.state);
      const latest = publication.value;
      if (latest.kind !== 'publication' || latest.catalogueId !== catalogueId || !latest.sourceRevisionId)
        return hidden('denied');
      const exact =
        latest.revisionId === releaseId
          ? publication
          : await api.catalogue(catalogueId, { kind: 'publication', revisionId: releaseId, includeTitle: '1' });
      if (exact.state !== 'ready') return hidden(exact.state);
      const edition = exact.value;
      if (
        edition.catalogueId !== catalogueId ||
        edition.kind !== 'publication' ||
        edition.revisionId !== releaseId ||
        !edition.sourceRevisionId ||
        !edition.gamebookEntryId
      )
        return hidden('denied');
      return {
        ...item,
        title: edition.title?.trim() || null,
        availability: 'ready',
        earlier: latest.revisionId !== releaseId,
        latest: latest.gamebookEntryId && latest.revisionId !== releaseId ? latest.revisionId : null,
      };
    }),
  );
  return { ...data, items, before: preview ? null : data.before };
}
