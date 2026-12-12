import { Value } from 'typebox/value';
import type { KernelClient } from './index.ts';
import {
  applicationDataLimits,
  isApplicationDataKey,
  isApplicationDataValue,
  type ApplicationDataKey,
  type ApplicationDataKind,
  type ApplicationDataPage,
  type ApplicationDataRecord,
  type ApplicationDataValues,
} from './kernel/application-data/contract.ts';
import {
  isGameSaveKey,
  isGameSaveValue,
  type GameSaveReceipt,
  type GameSaveRecord,
  type GameSaveValue,
} from './kernel/application-data/game-saves.ts';

type Query = { cursor?: string; limit?: number };
type PageOptions = Query & { signal?: AbortSignal };
type RecordBody = { expectedRevision: number; generation: number; value: ApplicationDataRecord['value'] };
type GameSaveBody = { expectedRevision: number; generation: number; value: GameSaveValue | null };
type GameSaveParams = { accountId: string; gameKey: string };
type Request<Body, Response, Params = { accountId: string }, Search = unknown> = {
  body: Body;
  params: Params;
  query: Search;
  headers: Body extends undefined ? unknown : { 'idempotency-key': string };
  response: { 200: Response } & Record<400 | 401 | 403 | 409 | 410 | 413 | 422 | 429 | 503, unknown>;
  error: never;
};
type PageRequest = Request<undefined, ApplicationDataPage, { accountId: string }, Query>;
type RecordParams = { accountId: string } & ApplicationDataKey;
type LauncherRoutes = {
  get: PageRequest;
  export: { get: PageRequest };
  clear: { post: Request<{ cursor: string }, { generation: number }> };
  ':kind': {
    ':id': {
      get: Request<undefined, ApplicationDataRecord & { writable: boolean }, RecordParams>;
      put: Request<RecordBody, ApplicationDataRecord, RecordParams>;
    };
  };
};

type GameSaveRoutes = {
  ':gameKey': {
    get: Request<undefined, GameSaveRecord, GameSaveParams>;
    put: Request<GameSaveBody, GameSaveReceipt, GameSaveParams>;
  };
};

/** Prefer the generated Eden binding for each installed product. */
type LauncherAccounts<Mounted> = Mounted extends {
  ':accountId': { 'application-data': { launcher: unknown } };
}
  ? Mounted
  : Mounted & { ':accountId': { 'application-data': { launcher: LauncherRoutes } } };
export type ApplicationDataRoutes<Mounted> = Mounted extends {
  ':accountId': { 'application-data': { 'game-saves': unknown } };
}
  ? LauncherAccounts<Mounted>
  : LauncherAccounts<Mounted> & { ':accountId': { 'application-data': { 'game-saves': GameSaveRoutes } } };

export class ApplicationDataError extends Error {
  constructor(readonly status: number) {
    super(`Application data request failed (${status}).`);
    this.name = 'ApplicationDataError';
  }
}

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;

function accountData(client: KernelClient, accountId: string) {
  if (typeof accountId !== 'string' || !uuid.test(accountId)) throw new ApplicationDataError(400);
  return client.accounts({ accountId })['application-data'];
}

function endpoint(client: KernelClient, accountId: string) {
  return accountData(client, accountId).launcher;
}

function gameEndpoint(client: KernelClient, accountId: string, gameKey: string) {
  if (!isGameSaveKey(gameKey)) throw new ApplicationDataError(400);
  return accountData(client, accountId)['game-saves']({ gameKey });
}

function transport(signal?: AbortSignal): RequestInit {
  return {
    cache: 'no-store',
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
  };
}

function commandOptions(key: string, signal?: AbortSignal) {
  if (typeof key !== 'string' || !uuid.test(key)) throw new ApplicationDataError(400);
  return { headers: { 'idempotency-key': JSON.stringify(key) }, fetch: transport(signal) };
}

function counter(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2147483647;
}

function validCursor(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 4096;
}

function result({ status, data }: { status: number; data: unknown }): Record<string, unknown> {
  if (status !== 200) throw new ApplicationDataError(status);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ApplicationDataError(502);
  return data as Record<string, unknown>;
}

function validRecord(input: unknown): input is ApplicationDataRecord {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const { kind, id, value, revision, generation } = input as ApplicationDataRecord;
  return (
    isApplicationDataKey({ kind, id }) &&
    counter(revision) &&
    counter(generation) &&
    (value === null || (revision > 0 && isApplicationDataValue(kind, value)))
  );
}

function checkRecord<K extends ApplicationDataKind>(
  key: ApplicationDataKey<K>,
  data: Record<string, unknown>,
): ApplicationDataRecord<K> {
  if (!validRecord(data) || data.kind !== key.kind || data.id !== key.id) throw new ApplicationDataError(502);
  return {
    kind: key.kind,
    id: key.id,
    revision: data.revision,
    generation: data.generation,
    value: data.value as ApplicationDataValues[K] | null,
  };
}

export async function readApplicationData<K extends ApplicationDataKind>(
  client: KernelClient,
  accountId: string,
  key: ApplicationDataKey<K>,
  signal?: AbortSignal,
): Promise<ApplicationDataRecord<K> & { writable: boolean }> {
  const { kind, id } = key;
  if (!isApplicationDataKey({ kind, id })) throw new ApplicationDataError(400);
  const data = result(await endpoint(client, accountId)({ kind })({ id }).get({ fetch: transport(signal) }));
  if (typeof data.writable !== 'boolean') throw new ApplicationDataError(502);
  return { ...checkRecord({ kind, id }, data), writable: data.writable };
}

/** Reuse the exact input, including the command UUID, after an ambiguous delivery. */
export async function writeApplicationData<K extends ApplicationDataKind>(
  client: KernelClient,
  accountId: string,
  input: ApplicationDataKey<K> & {
    value: ApplicationDataValues[K] | null;
    expectedRevision: number;
    generation: number;
    key: string;
  },
  signal?: AbortSignal,
): Promise<ApplicationDataRecord<K>> {
  const { kind, id, key, expectedRevision, generation } = input;
  const value = structuredClone(input.value);
  if (
    !isApplicationDataKey({ kind, id }) ||
    !counter(generation) ||
    !counter(expectedRevision) ||
    expectedRevision === 2147483647 ||
    (value !== null && !isApplicationDataValue(kind, value))
  )
    throw new ApplicationDataError(400);
  const data = result(
    await endpoint(
      client,
      accountId,
    )({ kind })({ id }).put({ value, expectedRevision, generation }, commandOptions(key, signal)),
  );
  const receipt = checkRecord({ kind, id }, data);
  if (
    receipt.generation !== generation ||
    receipt.revision !== expectedRevision + 1 ||
    !Value.Equal(receipt.value, value)
  )
    throw new ApplicationDataError(502);
  return receipt;
}

async function readPage(
  client: KernelClient,
  accountId: string,
  mode: 'list' | 'export',
  { cursor, limit, signal }: PageOptions,
): Promise<ApplicationDataPage> {
  if (
    (cursor !== undefined && !validCursor(cursor)) ||
    (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > applicationDataLimits.page))
  ) {
    throw new ApplicationDataError(400);
  }
  const app = endpoint(client, accountId);
  const source = mode === 'list' ? app : app.export;
  const query = { ...(cursor !== undefined && { cursor }), ...(limit !== undefined && { limit }) };
  const data = result(await source.get({ query, fetch: transport(signal) }));
  const { items, generation, writable, hasMore } = data;
  if (
    !Array.isArray(items) ||
    items.length > (limit ?? applicationDataLimits.page) ||
    !counter(generation) ||
    typeof writable !== 'boolean' ||
    typeof hasMore !== 'boolean' ||
    !validCursor(data.cursor) ||
    (hasMore && (items.length === 0 || cursor === data.cursor))
  )
    throw new ApplicationDataError(502);
  const seen = new Set<string>();
  return {
    generation,
    writable,
    hasMore,
    cursor: data.cursor,
    items: items.map((row: unknown) => {
      if (!validRecord(row) || row.revision === 0 || row.generation !== generation) throw new ApplicationDataError(502);
      const { kind, id, value, revision } = row;
      const name = kind + '/' + id;
      if (seen.has(name)) throw new ApplicationDataError(502);
      seen.add(name);
      return { kind, id, value, revision, generation };
    }),
  };
}

export function listApplicationData(client: KernelClient, accountId: string, options: PageOptions = {}) {
  return readPage(client, accountId, 'list', options);
}

export function exportApplicationData(client: KernelClient, accountId: string, options: PageOptions = {}) {
  return readPage(client, accountId, 'export', options);
}

export async function clearApplicationData(
  client: KernelClient,
  accountId: string,
  input: { cursor: string; key: string },
  signal?: AbortSignal,
): Promise<{ generation: number }> {
  const { cursor, key } = input;
  if (!validCursor(cursor)) throw new ApplicationDataError(400);
  const data = result(await endpoint(client, accountId).clear.post({ cursor }, commandOptions(key, signal)));
  if (!counter(data.generation) || data.generation === 0) throw new ApplicationDataError(502);
  return { generation: data.generation };
}

/** The trusted Website supplies the registry-derived key. A game never receives the account client. */
export async function readGameSave(
  client: KernelClient,
  accountId: string,
  gameKey: string,
  signal?: AbortSignal,
): Promise<GameSaveRecord> {
  const data = result(await gameEndpoint(client, accountId, gameKey).get({ fetch: transport(signal) }));
  const { generation, revision, value, writable } = data;
  if (
    Object.keys(data).length !== 4 ||
    !counter(generation) ||
    !counter(revision) ||
    typeof writable !== 'boolean' ||
    (value !== null && (revision === 0 || !isGameSaveValue(value)))
  )
    throw new ApplicationDataError(502);
  return { generation, revision, value, writable };
}

/** A receipt confirms the reviewed write only. Retry an uncertain delivery with the same key and input. */
export async function writeGameSave(
  client: KernelClient,
  accountId: string,
  input: GameSaveBody & { gameKey: string; key: string },
  signal?: AbortSignal,
): Promise<GameSaveReceipt> {
  const { gameKey, key, generation, expectedRevision } = input;
  const value = structuredClone(input.value);
  if (
    !counter(generation) ||
    !counter(expectedRevision) ||
    expectedRevision === 2147483647 ||
    (value !== null && !isGameSaveValue(value))
  )
    throw new ApplicationDataError(400);
  const target = gameEndpoint(client, accountId, gameKey);
  const data = result(await target.put({ generation, expectedRevision, value }, commandOptions(key, signal)));
  if (Object.keys(data).length !== 2 || data.generation !== generation || data.revision !== expectedRevision + 1)
    throw new ApplicationDataError(502);
  return { generation, revision: data.revision };
}
