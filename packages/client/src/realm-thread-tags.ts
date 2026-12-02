export type RealmThreadTag = Readonly<{ id: string; name: string; minimumTopicCount: number }>;
export type RealmTaggedDiscussion = Readonly<{ id: string; boardId: string; title: string | null }>;
export type RealmThreadTagQuery = Readonly<{ tag?: string; tagCursor?: string; threadCursor?: string }>;
export type RealmThreadTagPage = Readonly<{
  realmId: string;
  tags: readonly RealmThreadTag[];
  nextTagCursor: string | null;
  selection: Readonly<{
    id: string;
    name: string;
    discussions: readonly RealmTaggedDiscussion[];
    nextThreadCursor: string | null;
  }> | null;
}>;

export type RealmThreadTagRoutes = {
  ':realmId': {
    threadTags: {
      get: {
        body: unknown;
        params: { realmId: string };
        query: RealmThreadTagQuery;
        headers: unknown;
        response: {
          200: RealmThreadTagPage;
          400: unknown;
          401: unknown;
          403: unknown;
          404: unknown;
          500: unknown;
          503: unknown;
        };
        error: never;
      };
    };
  };
};
