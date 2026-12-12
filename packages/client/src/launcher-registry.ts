import type { ExtensionPackage, ExtensionRelease, ExtensionSubmission } from '@rezics/launcher-contract/registry';

type Reference = { packageId: string; releaseId: string };
type Report = { reportId: string };
type Page<T> = { items: T[]; nextCursor: string | null };
type Status = { state: 'published' | 'withdrawn' | 'revoked'; release: ExtensionRelease; reason?: string };
type History = Status & { publishedAt: string; withdrawnAt?: string; revokedAt?: string };
type Read<T, Params = {}, Query = unknown> = {
  body: unknown;
  params: Params;
  query: Query;
  headers: unknown;
  error: never;
  response: { 200: T; 400: unknown; 401: unknown; 403: unknown; 404: unknown; 503: unknown };
};
type Write<Body, Response, Params = {}> = {
  post: {
    body: Body;
    params: Params;
    query: unknown;
    headers: { 'idempotency-key': string };
    error: never;
    response: Response & {
      400: unknown;
      401: unknown;
      403: unknown;
      404: unknown;
      409: unknown;
      413: unknown;
      422: unknown;
      429: unknown;
      503: unknown;
    };
  };
};

type Catalogue = {
  packages: {
    get: { response: { 200: Page<{ kind: string }> } };
    ':packageId': { releases: { ':releaseId': { get: { response: { 200: unknown } } } } };
  };
};
type ExtensionRoutes<
  T extends Catalogue,
  P = T['packages'][':packageId'],
  R = T['packages'][':packageId']['releases'],
  V = T['packages'][':packageId']['releases'][':releaseId'],
  Card = T['packages']['get']['response'][200]['items'][number] | ExtensionPackage,
  Release = T['packages'][':packageId']['releases'][':releaseId']['get']['response'][200] | ExtensionRelease,
> = Omit<T, 'packages'> & {
  submissions: Write<ExtensionSubmission, { 201: Reference }>;
  reports: {
    get: Read<Page<Report & Reference & { reason: string; createdAt: string }>, {}, { cursor?: string }>;
    ':reportId': { $resolve: Write<{ decision: 'dismissed' | 'withdrawn' | 'revoked' }, { 200: Report }, Report> };
  };
  packages: {
    get: Read<
      Page<Card>,
      {},
      {
        kind: (T['packages']['get']['response'][200]['items'][number] | ExtensionPackage)['kind'];
        q?: string;
        cursor?: string;
      }
    >;
    ':packageId': Omit<P, 'get' | 'releases'> & {
      get: Read<Card, { packageId: string }>;
      history: { get: Read<Page<History>, { packageId: string }, { cursor?: string }> };
      releases: Omit<R, 'get' | ':releaseId'> & {
        get: Read<Page<Release>, { packageId: string }, { cursor?: string }>;
        $publishExtension: Write<ExtensionSubmission, { 201: Release }, { packageId: string }>;
        ':releaseId': Omit<V, 'get'> & {
          get: Read<Release, Reference>;
          status: { get: Read<Status, Reference> };
          reports: Write<{ reason: string }, { 201: Report }, Reference>;
          $revoke: Write<{ reason: string }, { 200: { revoked: true } }, Reference>;
        };
      };
    };
  };
};

/** The installed route snapshot takes precedence once it includes the registry commands. */
export type LauncherRegistryRoutes<T extends Catalogue> = 'submissions' extends keyof T ? T : ExtensionRoutes<T>;
