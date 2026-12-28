import {
  CollectionDesignationChangeSchema,
  CollectionDesignationSchema,
  type CollectionDesignation,
  type CollectionDesignationChange,
} from '@rezics/operations/collection-designation';
import { Value } from 'typebox/value';
import type { KernelClient } from './index.ts';
import { decodeKernelFailure } from './problem.ts';

export type {
  CollectionDesignation,
  CollectionDesignationChange,
  DesignationPurpose,
} from '@rezics/operations/collection-designation';

type Source = 'collections' | 'subjects';
export class CollectionDesignationError extends Error {
  constructor(readonly status: number) {
    super(`Collection designation request failed (${status}).`);
    this.name = 'CollectionDesignationError';
  }
}

function transport(signal?: AbortSignal): RequestInit {
  signal?.throwIfAborted();
  return { cache: 'no-store', redirect: 'error', ...(signal ? { signal } : {}) };
}

function readback(result: { status: number; data: unknown }, signal?: AbortSignal): CollectionDesignation {
  signal?.throwIfAborted();
  if (result.status !== 200) throw new CollectionDesignationError(decodeKernelFailure(result).status ?? 0);
  if (!Value.Check(CollectionDesignationSchema, result.data)) throw new CollectionDesignationError(502);
  return result.data;
}

function endpoint(client: KernelClient, source: Source, id: string) {
  return source === 'collections'
    ? client.collections({ collectionId: id }).designation
    : client.subjects({ id }).designation;
}

export async function readCollectionDesignation(
  client: KernelClient,
  source: Source,
  id: string,
  signal?: AbortSignal,
): Promise<CollectionDesignation> {
  return readback(await endpoint(client, source, id).get({ fetch: transport(signal) }), signal);
}

/** Use the same key and input after an uncertain write. A null purpose withdraws the designation. */
export async function putCollectionDesignation(
  client: KernelClient,
  source: Source,
  id: string,
  input: CollectionDesignationChange,
  key: string,
  signal?: AbortSignal,
): Promise<CollectionDesignation> {
  if (!Value.Check(CollectionDesignationChangeSchema, input)) throw new CollectionDesignationError(400);
  const result = await endpoint(client, source, id).put(input, {
    headers: { 'idempotency-key': JSON.stringify(key) },
    fetch: transport(signal),
  });
  return readback(result, signal);
}
