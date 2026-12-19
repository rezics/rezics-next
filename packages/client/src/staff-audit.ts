/** Yield to the mounted declaration when the next Kernel publication includes this operation. */
export type StaffAuditRoutes<Platform> = Platform extends { staff: { audit: unknown } }
  ? Platform
  : Platform & {
      staff: {
        audit: {
          get: {
            body: unknown;
            params: {};
            headers: unknown;
            query: {
              limit?: number;
              cursor?: string;
              action?: string;
              actorId?: string;
              targetId?: string;
              from?: string;
              until?: string;
            };
            response: {
              200: {
                viewerId: string;
                items: {
                  actorId: string;
                  actorHandle: string | null;
                  action: string;
                  targetId: string;
                  targetHandle: string | null;
                  at: string;
                  result: 'recorded' | 'unchanged' | 'accepted';
                  reason: string | null;
                  subjectRole: 'member' | 'owner' | null;
                  role: string | null;
                  permissions: string[];
                  omitted: number;
                  tier: string | null;
                  revision: string | null;
                }[];
                next: string | null;
              };
              400: unknown;
              401: unknown;
              403: unknown;
              503: unknown;
            };
            error: never;
          };
        };
      };
    };
