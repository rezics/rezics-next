import { bulkWorkPending } from './bulk-result-pages';
import { createKernelClient, type Kernel } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import type { PersonalLibraryEntry } from './shelf/entries-read';
import type { ShelfRemovalIdentity } from './shelf/shelf-selection';
import { shelfRemovalSelectionSignature } from './shelf/shelf-selection';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, viewerCredential } from '../session/request';

export const bulkLibraryRemovalTargetLimit = 1_000;
export const bulkLibraryRemovalCommandByteLimit = 64 * 1024;

export type BulkLibraryRemovalPreviewRequest = Readonly<{
  action: 'remove_from_library';
  selection: Readonly<{
    kind: 'explicit';
    targets: readonly Readonly<{ subjectId: string }>[];
  }>;
}>;

export type BulkLibraryRemovalCandidate = Pick<
  PersonalLibraryEntry,
  'subjectId' | 'revision' | 'incarnationId' | 'removeKey'
> & {
  subject: Readonly<{ id: string }> | null;
};

type KernelRoutes = Kernel['~Routes']['v1'];
type OperationRoute = KernelRoutes['libraryOperations'][':operationId'];
export type BulkLibraryRemovalOperation = OperationRoute['get']['response'][200]['operation'];
export type BulkLibraryRemovalTargetOutcome = OperationRoute['outcomes']['get']['response'][200]['outcomes'][number] & {
  subjectId: string;
};
export type BulkLibraryRemovalOutcomes = OperationRoute['outcomes']['get']['response'][200];
export type BulkLibraryRemovalReadResult = Readonly<{
  operation: BulkLibraryRemovalOperation;
  outcomes: readonly BulkLibraryRemovalTargetOutcome[];
}>;

export type BulkLibraryRemovalPreviewCapture =
  | Readonly<{
      ok: true;
      request: BulkLibraryRemovalPreviewRequest;
      body: string;
      byteLength: number;
      subjectIds: readonly string[];
      signature: string;
      versions: string;
    }>
  | Readonly<{
      ok: false;
      reason:
        | 'empty_selection'
        | 'unsupported_selection'
        | 'duplicate_target'
        | 'too_many_targets'
        | 'command_too_large';
    }>;

// Reject the whole loaded selection when it exceeds native limits; never submit a truncated target list.
export function captureBulkLibraryRemovalPreview(
  entries: readonly BulkLibraryRemovalCandidate[],
): BulkLibraryRemovalPreviewCapture {
  if (!entries.length) return { ok: false, reason: 'empty_selection' };
  if (entries.some(({ subjectId, subject }) => !subjectId || !subject || subject.id !== subjectId))
    return { ok: false, reason: 'unsupported_selection' };

  const subjectIds = entries.map(({ subject }) => subject!.id);
  if (new Set(subjectIds).size !== subjectIds.length) return { ok: false, reason: 'duplicate_target' };
  if (subjectIds.length > bulkLibraryRemovalTargetLimit) return { ok: false, reason: 'too_many_targets' };

  const request: BulkLibraryRemovalPreviewRequest = Object.freeze({
    action: 'remove_from_library',
    selection: Object.freeze({
      kind: 'explicit',
      targets: Object.freeze(subjectIds.map((subjectId) => Object.freeze({ subjectId }))),
    }),
  });
  const body = JSON.stringify(request);
  const byteLength = new TextEncoder().encode(body).byteLength;
  // Reserve the exact wire bytes of the digest added by the server function.
  if (byteLength + ',"expectedEntriesDigest":""'.length + 64 > bulkLibraryRemovalCommandByteLimit)
    return { ok: false, reason: 'command_too_large' };

  return Object.freeze({
    ok: true,
    request,
    body,
    byteLength,
    subjectIds: Object.freeze(subjectIds),
    signature: shelfRemovalSelectionSignature(entries),
    versions: JSON.stringify(
      entries.map(({ subjectId, revision, incarnationId }) => [subjectId, revision, incarnationId]),
    ),
  });
}

export type BulkLibraryRemovalPreviewCall = Readonly<{
  versions: string;
  request: BulkLibraryRemovalPreviewRequest;
  body: string;
  headers: Readonly<Record<string, string>>;
  idempotencyKey: string;
}>;
export type BulkLibraryRemovalConfirmCall = Readonly<{
  body: object;
  headers: Readonly<Record<string, string>>;
  idempotencyKey: string;
  operationId: string;
}>;
export type BulkLibraryRemovalReadCall = Readonly<{
  headers: Readonly<Record<string, string>>;
  operationId: string;
}>;

export type BulkLibraryRemovalSender = Readonly<{
  preview: (call: BulkLibraryRemovalPreviewCall) => Promise<BulkLibraryRemovalOperation | RemovalConflict | null>;
  confirm: (call: BulkLibraryRemovalConfirmCall) => Promise<BulkLibraryRemovalOperation>;
  read: (call: BulkLibraryRemovalReadCall) => Promise<BulkLibraryRemovalReadResult>;
}>;

export type BulkLibraryRemovalManifest = Readonly<{
  preview: BulkLibraryRemovalPreviewCall;
  confirm: Omit<BulkLibraryRemovalConfirmCall, 'operationId'>;
  readHeaders: Readonly<Record<string, string>>;
  sender: BulkLibraryRemovalSender;
}>;

export function createBulkLibraryRemovalManifest(
  captured: Extract<BulkLibraryRemovalPreviewCapture, { ok: true }>,
  headers: Readonly<Record<string, string>>,
  sender: BulkLibraryRemovalSender = bulkLibraryRemovalSender,
): BulkLibraryRemovalManifest {
  const capturedHeaders = Object.freeze({ ...headers });
  const confirmBody: object = Object.freeze({});
  return Object.freeze({
    preview: Object.freeze({
      request: captured.request,
      versions: captured.versions,
      body: captured.body,
      headers: capturedHeaders,
      idempotencyKey: crypto.randomUUID(),
    }),
    confirm: Object.freeze({
      body: confirmBody,
      headers: capturedHeaders,
      idempotencyKey: crypto.randomUUID(),
    }),
    readHeaders: capturedHeaders,
    sender,
  });
}

export async function sendCapturedBulkLibraryRemovalConfirmation(
  manifest: BulkLibraryRemovalManifest,
  operationId: string,
  allowed: () => boolean,
): Promise<BulkLibraryRemovalOperation | null> {
  if (!allowed()) return null;
  return manifest.sender.confirm({ ...manifest.confirm, operationId });
}

export async function readCapturedBulkLibraryRemoval(
  manifest: BulkLibraryRemovalManifest,
  operationId: string,
  allowed: () => boolean,
): Promise<BulkLibraryRemovalReadResult | null> {
  if (!allowed()) return null;
  const result = await manifest.sender.read({ operationId, headers: manifest.readHeaders });
  return allowed() ? result : null;
}

export function bulkLibraryRemovalReviewMatches(
  expectedSignature: string,
  entries: readonly ShelfRemovalIdentity[],
  reviewLocale: string,
  currentLocale: string,
  current: boolean,
): boolean {
  return current && reviewLocale === currentLocale && expectedSignature === shelfRemovalSelectionSignature(entries);
}

export function outcomesForBulkLibraryRemovalTargets(
  targets: readonly Readonly<{ subjectId: string }>[],
  outcomes: readonly BulkLibraryRemovalTargetOutcome[],
): readonly BulkLibraryRemovalTargetOutcome[] {
  const expected = new Set(targets.map(({ subjectId }) => subjectId));
  return outcomes.filter(({ subjectId }) => expected.has(subjectId));
}

export function landedBulkLibraryRemovalEntries<Target extends ShelfRemovalIdentity>(
  targets: readonly Target[],
  outcomes: readonly BulkLibraryRemovalTargetOutcome[],
): readonly Target[] {
  const landed = new Set(
    outcomes
      .filter(({ state, reason }) => state === 'applied' || (state === 'no_effect' && reason === 'missing_target'))
      .map(({ subjectId }) => subjectId),
  );
  return targets.filter(({ subjectId }) => landed.has(subjectId));
}

async function nativeClient(headers: Readonly<Record<string, string>>) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  if (await prepareSession(request, env as Partial<SessionEnv>)) throw new Error('Sign in to use Shelf operations');
  const csrf = headers['x-csrf-token'];
  if (!csrf || csrf !== request.headers.get('x-csrf-token') || csrf !== requestCsrfToken(request))
    throw new Error('Shelf operation request headers changed');
  const authorization = viewerCredential(request);
  if (!authorization) throw new Error('Sign in to use Shelf operations');
  const origin = (env as { KERNEL_ORIGIN?: string }).KERNEL_ORIGIN;
  if (!origin) throw new Error('KERNEL_ORIGIN is required for Shelf operations');
  return { client: createKernelClient(origin, { headers: { authorization } }) };
}

function responseData<T>(result: { data: T | null; error: unknown }): T {
  if (result.error || result.data === null) throw new Error('The native library removal operation could not be read.');
  return result.data;
}

export type RemovalConflict = { changedIds: string[]; sampled: number };

/** Optional conflict detail only. Neither a missing nor an unchanged read authorizes a deletion. */
export async function removalConflictDetails(
  call: BulkLibraryRemovalPreviewCall,
  read: (
    subjectId: string,
  ) => Promise<Pick<BulkLibraryRemovalCandidate, 'subjectId' | 'incarnationId' | 'revision'> | null | undefined>,
): Promise<RemovalConflict> {
  const sample = call.request.selection.targets.slice(0, 8);
  const changedIds: string[] = [];
  try {
    const versions: unknown = JSON.parse(call.versions);
    if (!Array.isArray(versions)) return { changedIds, sampled: 0 };
    for (let offset = 0; offset < sample.length; offset += 4) {
      const batch = sample.slice(offset, offset + 4);
      const observed = await Promise.allSettled(batch.map(({ subjectId }) => read(subjectId)));
      for (const [index, result] of observed.entries()) {
        const { subjectId } = batch[index]!;
        const previous = versions[offset + index];
        if (
          result.status !== 'fulfilled' ||
          result.value === undefined ||
          !Array.isArray(previous) ||
          previous[0] !== subjectId
        )
          continue;
        const entry = result.value;
        if (
          !entry ||
          entry.subjectId !== subjectId ||
          entry.revision !== previous[1] ||
          (entry.incarnationId !== undefined && entry.incarnationId !== previous[2])
        )
          changedIds.push(subjectId);
      }
    }
  } catch {
    // The original conflict is definitive even if optional detail could not be read.
  }
  return { changedIds, sampled: sample.length };
}

const previewNativeBulkLibraryRemoval = createServerFn({ method: 'POST', strict: false })
  .validator((data: BulkLibraryRemovalPreviewCall) => data)
  .handler(async ({ data }) => {
    const { client } = await nativeClient(data.headers);
    const { action, selection } = data.request;
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data.versions));
    const expectedEntriesDigest = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
    const result = await client.libraryOperations.post(
      {
        action,
        selection: { kind: selection.kind, targets: [...selection.targets], expectedEntriesDigest },
      },
      {
        headers: { 'idempotency-key': JSON.stringify(data.idempotencyKey) },
        fetch: { cache: 'no-store', redirect: 'manual' },
      },
    );
    if (result.status === 409 || result.status === 404)
      return removalConflictDetails(data, async (subjectId) => {
        const current = await client
          .libraryEntries({ subjectId })
          .get({ query: { view: 'BASIC' }, fetch: { cache: 'no-store', redirect: 'manual' } });
        if (current.status === 404) return null;
        return current.error ? undefined : current.data?.libraryEntry;
      });
    const preview = responseData(result);
    if (!('operation' in preview)) throw new Error('The native Library removal is still preparing.');
    return preview.operation;
  });

const confirmNativeBulkLibraryRemoval = createServerFn({ method: 'POST', strict: false })
  .validator((data: BulkLibraryRemovalConfirmCall) => data)
  .handler(async ({ data }) => {
    const { client } = await nativeClient(data.headers);
    const result = await client.libraryOperations({ operationId: data.operationId }).$confirm.post(data.body, {
      headers: { 'idempotency-key': JSON.stringify(data.idempotencyKey) },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
    return responseData(result).operation;
  });

// Keep the admission headers and the private operation reference out of the browser URL.
const readNativeBulkLibraryRemoval = createServerFn({ method: 'POST', strict: false })
  .validator((data: BulkLibraryRemovalReadCall) => data)
  .handler(async ({ data }): Promise<BulkLibraryRemovalReadResult> => {
    const { client } = await nativeClient(data.headers);
    const operation = responseData(
      await client.libraryOperations({ operationId: data.operationId }).get({
        fetch: { cache: 'no-store', redirect: 'manual' },
      }),
    ).operation;
    if (
      operation.id !== data.operationId ||
      operation.action !== 'remove_from_library' ||
      operation.selectionKind !== 'explicit'
    )
      throw new Error('Unexpected Shelf removal');
    if (bulkWorkPending(operation)) return { operation, outcomes: [] };
    const outcomes: BulkLibraryRemovalTargetOutcome[] = [];
    const seen = new Set<string>();
    let cursor: string | null | undefined;
    do {
      const page = responseData(
        await client.libraryOperations({ operationId: data.operationId }).outcomes.get({
          query: cursor ? { limit: 20, cursor } : { limit: 20 },
          fetch: { cache: 'no-store', redirect: 'manual' },
        }),
      );
      if (page.outcomes.length > 20) throw new Error('Oversized Shelf outcome page');
      for (const outcome of page.outcomes) {
        if (!outcome.subjectId) throw new Error('Expected a Subject outcome');
        outcomes.push({ ...outcome, subjectId: outcome.subjectId });
      }
      cursor = page.next;
      if (!cursor) break;
      if (seen.has(cursor) || seen.size >= bulkLibraryRemovalTargetLimit / 20 - 1 || cursor.length > 4096)
        throw new Error('Invalid Shelf removal page sequence');
      seen.add(cursor);
    } while (cursor);
    if (outcomes.length !== operation.counts.targets) throw new Error('Incomplete Shelf removal outcomes');
    return { operation, outcomes };
  });

export const bulkLibraryRemovalSender: BulkLibraryRemovalSender = {
  preview: (call) => previewNativeBulkLibraryRemoval({ data: call, headers: new Headers(call.headers) }),
  confirm: (call) => confirmNativeBulkLibraryRemoval({ data: call, headers: new Headers(call.headers) }),
  read: (call) => readNativeBulkLibraryRemoval({ data: call, headers: new Headers(call.headers) }),
};
