import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';

type DirectoryGet = KernelClient['contexts']['get'];
/** Web reads one page of at most twenty Contexts without refill. */
const CONTEXT_DIRECTORY_LIMIT = 20;
type ContextDirectoryPage = NonNullable<Awaited<ReturnType<DirectoryGet>>['data']>;
export type ContextDirectoryEntry = ContextDirectoryPage['contexts'][number];

/** Strict wire validation of the installed native GET /v1/contexts response. */
const directoryEntrySchema = v.strictObject({
  id: v.pipe(v.string(), v.uuid()),
  kind: v.picklist(['global', 'community']),
  labels: v.record(v.string(), v.string()),
  state: v.picklist(['active', 'deleted']),
  deletedAt: v.nullable(v.string()),
  purgeAfter: v.nullable(v.string()),
});
const directoryPageSchema = v.strictObject({
  contexts: v.pipe(v.array(directoryEntrySchema), v.maxLength(CONTEXT_DIRECTORY_LIMIT)),
  next: v.nullable(v.string()),
}) satisfies v.GenericSchema<ContextDirectoryPage>;
const lifecycleSchema = v.strictObject({ context: directoryEntrySchema });

/** Reject extra keys and pages with more than twenty rows. */
export function parseNativeContextDirectoryPage(data: unknown): ContextDirectoryPage | null {
  const parsed = v.safeParse(directoryPageSchema, data);
  return parsed.success ? parsed.output : null;
}

/** Validate the independent GET /v1/contexts/{id}/lifecycle response. */
export function parseNativeContextLifecycle(data: unknown): ContextDirectoryEntry | null {
  const parsed = v.safeParse(lifecycleSchema, data);
  return parsed.success ? parsed.output.context : null;
}

export type ContextDirectoryResult = ContextDirectoryPage | { kind: 'denied' | 'unavailable' };
export type ContextDirectoryInput = { query: string; cursor?: string; signal?: AbortSignal };

/** The choice directory requests only readable Contexts with deleted=false. */
export type NativeContextDirectory = {
  get(options: {
    query: { query?: string; limit: typeof CONTEXT_DIRECTORY_LIMIT; cursor?: string; deleted: false };
    headers: { authorization: string };
    fetch?: { signal: AbortSignal };
  }): Promise<{ data: ContextDirectoryPage | null; error: unknown; status: number }>;
};

/** Read one page with the current session and preserve the opaque cursor, including an empty string. */
export async function readNativeContextDirectory(
  directory: NativeContextDirectory,
  authorization: string,
  input: ContextDirectoryInput,
): Promise<ContextDirectoryResult> {
  if (!authorization) return { kind: 'denied' };
  try {
    if (input.signal?.aborted) return { kind: 'unavailable' };
    const query = input.query.trim();
    const result = await directory.get({
      query: {
        ...(query ? { query } : {}),
        limit: CONTEXT_DIRECTORY_LIMIT,
        ...(input.cursor !== undefined ? { cursor: input.cursor } : {}),
        deleted: false,
      },
      headers: { authorization },
      ...(input.signal ? { fetch: { signal: input.signal } } : {}),
    });
    if (input.signal?.aborted) return { kind: 'unavailable' };
    if (result.status === 401 || result.status === 403 || result.status === 404) return { kind: 'denied' };
    if (result.status !== 200 || result.error || !result.data) return { kind: 'unavailable' };
    return parseNativeContextDirectoryPage(result.data) ?? { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}
