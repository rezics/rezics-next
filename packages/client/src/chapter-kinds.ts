export type ChapterKind = { id: string; member: string; labels: Record<string, string> };

export type ChapterKindRoutes = {
  'chapter-kinds': {
    get: {
      body: unknown;
      params: {};
      query: {};
      headers: unknown;
      response: { 200: { items: ChapterKind[] }; 400: unknown; 401: unknown; 403: unknown; 500: unknown; 503: unknown };
      error: never;
    };
  };
};
