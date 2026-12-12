/** Local catalog fields are independent of the installation name and REZICS Subject. */
export type VisualNovelCatalogDetails = {
  title: string;
  originalTitle: string;
  developer: string;
  released: string;
  vndbId: string;
  developerIds: string;
};

export type VisualNovelCatalogEntry = {
  revision: string;
  details: VisualNovelCatalogDetails | null;
};

export interface VisualNovelCatalogApi {
  readVisualNovelCatalog(instanceId: string): Promise<VisualNovelCatalogEntry>;
  saveVisualNovelCatalog(
    instanceId: string,
    details: VisualNovelCatalogDetails | null,
    revision: string,
  ): Promise<VisualNovelCatalogEntry>;
  searchVisualNovelCatalog(query: string, signal?: AbortSignal): Promise<VisualNovelCatalogDetails[]>;
}

export interface VisualNovelCatalogDesktopApi extends Omit<VisualNovelCatalogApi, 'searchVisualNovelCatalog'> {
  searchVisualNovelCatalog(query: string, requestId: string): Promise<VisualNovelCatalogDetails[]>;
  cancelVisualNovelCatalogSearch(requestId: string): Promise<void>;
}
