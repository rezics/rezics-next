import type { ZoneConfiguration, ZoneLanguage } from '@rezics/composition';

export type ZoneDirectoryEntry = {
  id: string;
  labels: ZoneConfiguration['labels'];
  primaryLanguage?: ZoneLanguage | null;
  introductions?: ZoneConfiguration['introductions'];
  sections: { route: string; title: string | Record<string, string> }[];
};
export type ZoneDirectoryPage = { zones: ZoneDirectoryEntry[]; next: string | null };

/** Installed Zone directory until the next whole-Kernel declaration emission. */
export type ZoneDirectoryRoutes = {
  directory: {
    get: {
      body: unknown;
      params: {};
      query: { limit?: string; cursor?: string };
      headers: unknown;
      response: { 200: ZoneDirectoryPage; 400: unknown; 401: unknown; 403: unknown; 409: unknown; 503: unknown };
      error: never;
    };
  };
};
