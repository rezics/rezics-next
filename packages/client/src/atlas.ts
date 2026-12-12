import type {
  AtlasCommand,
  AtlasDetail,
  AtlasList,
  AtlasQuery,
  AtlasResult,
  Exploration,
} from '@rezics/document/atlas';

type Request<Body, Result, Params = {}, Query = unknown> = {
  body: Body;
  params: Params;
  query: Query;
  headers: Body extends undefined ? unknown : { 'idempotency-key': string };
  response: { 200: Result } & Record<400 | 401 | 403 | 404 | 409 | 410 | 413 | 422 | 429 | 503, unknown>;
  error: never;
};
type AtlasRoutes = {
  get: Request<undefined, AtlasList, {}, AtlasQuery>;
  ':id': {
    get: Request<undefined, AtlasDetail, { id: string }, { revision?: number; before?: number; published?: '1' }>;
  };
  post: Request<AtlasCommand, AtlasResult>;
};

type Version = { generation: number; revision: number };
type Params = { accountId: string };
type ExplorationRoutes = {
  get: Request<undefined, Version & { value: Exploration | null; writable: boolean }, Params>;
  put: Request<{ generation: number; expectedRevision: number; value: Exploration | null }, Version, Params>;
};

// Supply only missing operations until the managed declaration generator publishes them.
export type AtlasPublications<Mounted> = Mounted extends { atlases: infer Routes } ? Routes : AtlasRoutes;
export type AtlasAccounts<Mounted> = Mounted extends {
  ':accountId': { 'application-data': { atlas: { exploration: unknown } } };
}
  ? Mounted
  : Mounted & { ':accountId': { 'application-data': { atlas: { exploration: ExplorationRoutes } } } };
