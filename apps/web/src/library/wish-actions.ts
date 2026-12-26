import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { KernelClient } from '@rezics/client';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../session/expected-reader';
import { subjectLabelInputIssue } from './subject-label-input.ts';
import type { LibraryLabelSummary } from './subject-labels.ts';

export type WishCreation = { name: string; key: string };
export type WishRead =
  | { state: 'ready'; label: LibraryLabelSummary | null }
  | { state: 'unavailable' | 'conflict' | 'denied' };

export async function currentWishLabel(
  client: KernelClient,
  authorization: string,
  signal: AbortSignal,
  create?: WishCreation,
): Promise<WishRead> {
  const options = { headers: { authorization }, fetch: { signal, cache: 'no-store', redirect: 'manual' } } as const;
  let expected: string | undefined;
  if (create) {
    const reply = await client.libraryLabels.post(
      { name: create.name, purpose: 'wishlist' },
      {
        ...options,
        headers: { ...options.headers, 'idempotency-key': JSON.stringify(create.key) },
      },
    );
    if (!reply.data || reply.error || reply.status !== 201) {
      if (reply.status === 409) return { state: 'conflict' };
      return { state: reply.status === 401 || reply.status === 403 ? 'denied' : 'unavailable' };
    }
    expected = reply.data.label.id;
  }
  const result = await client.libraryLabels.get({ ...options, query: { purpose: 'wishlist' } });
  if (result.status !== 200 || result.error || !result.data || result.data.next || result.data.labels.length > 1)
    return { state: result.status === 401 || result.status === 403 ? 'denied' : 'unavailable' };
  const label = result.data.labels[0] ?? null;
  // A command receipt can outlive a deleted label. Never substitute a different destination.
  if (expected && label?.id !== expected) return { state: 'conflict' };
  return { state: 'ready', label };
}

// Keep the session observation in the POST body, including for a read.
export const wishLabelAction = createServerFn({ method: 'POST' })
  .validator((input: unknown): ExpectedReader & { create?: WishCreation } => {
    if (!validExpectedReader(input)) throw new Error('Missing Library reader');
    const { expectedReader, expectedCredential } = input;
    if (!('create' in input) || input.create === undefined) return { expectedReader, expectedCredential };
    const value = input.create;
    if (
      !value ||
      typeof value !== 'object' ||
      !('name' in value) ||
      typeof value.name !== 'string' ||
      subjectLabelInputIssue(value.name) ||
      !('key' in value) ||
      typeof value.key !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value.key)
    )
      throw new Error('Invalid wish list');
    return { expectedReader, expectedCredential, create: { name: value.name, key: value.key } };
  })
  .handler(async ({ data }): Promise<WishRead> => {
    const { env } = await import('cloudflare:workers');
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, data);
    if (!authorization) return { state: 'denied' };
    return currentWishLabel(kernelClient(), authorization, request.signal, data.create);
  });
