/** The native Content poll directory. The published Kernel declaration takes precedence when installed. */
export type CommunityPollDirectoryRoutes = {
  ':realmId': {
    polls: {
      get: {
        body: unknown;
        params: { realmId: string };
        query: { status?: 'open' | 'closed'; cursor?: string; limit?: number };
        headers: unknown;
        response: {
          200: {
            items: {
              threadId: string;
              boardId: string;
              title: string | null;
              question: string;
              state: 'open' | 'closed';
              closesAt: string | null;
            }[];
            next: string | null;
          };
          400: unknown;
          401: unknown;
          403: unknown;
          404: unknown;
          409: unknown;
          422: unknown;
          503: unknown;
        };
        error: never;
      };
    };
  };
};
