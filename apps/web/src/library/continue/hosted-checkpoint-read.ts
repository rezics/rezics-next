import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import type { KernelClient } from '@rezics/client';
import { readHostedCheckpoint } from '../../books/reader/checkpoint-api';
import { createHostedCatalogueApi } from '../../books/reader/native-api';
import { editionDescriptionLabel } from '../../features/pages/work-description';
import { readRelatedBooks } from './hosted-checkpoint-books-read';
import { compareHostedCheckpoint, type CheckpointUpdate } from './hosted-checkpoint-update';
import { locales } from '../../paraglide/runtime.js';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import {
  HOSTED_CHECKPOINT_LIMIT,
  hostedCheckpointCursorSchema,
  hostedCheckpointRevisionSchema,
  hostedCheckpointViewerSchema,
  readHostedCheckpointPage,
  type CheckpointWork,
  type HostedCheckpointResult,
  type HostedCheckpointRequest,
  type HostedCheckpointTransport,
} from './hosted-checkpoint-source';

const input = v.strictObject({
  viewer: hostedCheckpointViewerSchema,
  locale: v.picklist(locales),
  cursor: v.exactOptional(hostedCheckpointCursorSchema),
  preview: v.exactOptional(v.literal(true)),
});

/** Owner-private BFF only. Entry progress keeps its existing endpoint and independent cursor. */
export const readLibraryHostedCheckpoints = createServerFn({ method: 'GET' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<HostedCheckpointResult> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    const { hasKernelOrigin, kernelClient } = await import('../../kernel/client');
    return loadHostedCheckpointState(request, env as Partial<SessionEnv>, data, (authorization) =>
      hasKernelOrigin() ? kernelClient(data.locale, authorization) : null,
    );
  });

const updateInput = v.strictObject({
  viewer: hostedCheckpointViewerSchema,
  locale: v.picklist(locales),
  subjectId: hostedCheckpointViewerSchema,
  revision: hostedCheckpointRevisionSchema,
  readingNow: v.exactOptional(v.literal(true)),
});

/** Only the owner and saved work identify a comparison. Resolve the address from the private native read. */
export const checkLibraryHostedChapter = createServerFn({ method: 'POST' })
  .validator((value: unknown) => v.parse(updateInput, value))
  .handler(async ({ data }): Promise<CheckpointUpdate> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    const { hasKernelOrigin, kernelClient } = await import('../../kernel/client');
    if (await prepareSession(request, env as Partial<SessionEnv>, { refresh: false })) return { state: 'denied' };
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== data.viewer) return { state: 'denied' };
    if (!hasKernelOrigin()) return { state: 'unavailable' };
    const client = kernelClient(data.locale, authorization);
    const checkpoint = await readHostedCheckpoint(client, authorization, data.subjectId, request.signal);
    if (checkpoint.state !== 'ready') return checkpoint;
    const result = await compareHostedCheckpoint(
      createHostedCatalogueApi(client, authorization, request.signal),
      checkpoint.value,
      data.revision,
      data.locale,
    );
    // Reading now already has the window's labels. A chapter choice needs no follow or sequel lookup.
    if (result.state !== 'ready' || data.readingNow) return result;
    // A URL Subject is a hint. Only a disclosed save and its direct, labelled Subject can offer Follow.
    const subjects = await readWorkLabels(client, authorization, new Set([data.subjectId]), request.signal);
    const work = subjects.get(data.subjectId);
    if (!work?.kind) return result;
    const follow = {
      kind: work.kind,
      title: work.value,
      language: work.language,
      ...(work.edition && { edition: work.edition.value }),
    };
    if (result.next.state !== 'end' || work.kind === 'series') return { ...result, follow };
    // Catalogue discovery must not replace the confirmed chapter result on failure.
    const books = await readRelatedBooks(client, data.subjectId, work.kind, data.locale, request.signal).catch(() => {
      request.signal.throwIfAborted();
      return [];
    });
    return { ...result, follow, next: { state: 'end', books } };
  });

/** Prepare once, before connecting or disclosing any checkpoint data to a claimed viewer. */
export async function loadHostedCheckpointState(
  request: Request,
  env: Partial<SessionEnv>,
  data: HostedCheckpointRequest,
  connect: (authorization: string) => KernelClient | null,
  transport?: HostedCheckpointTransport,
): Promise<HostedCheckpointResult> {
  if (await prepareSession(request, env, { refresh: false })) return { state: 'signed-out' };
  const authorization = viewerCredential(request);
  if (!authorization) return { state: 'signed-out' };
  if (sessionSubject(request) !== data.viewer) return { state: 'denied' };
  const client = connect(authorization);
  if (!client) return { state: 'unavailable' };
  const page = await readHostedCheckpointPage(client, authorization, data, request.signal, transport);
  if (page.state !== 'loaded') return page;
  const ids = new Set(page.items.flatMap((item) => (item.availability === 'available' ? [item.subjectId] : [])));
  if (!ids.size) return page;
  const labels = await readWorkLabels(client, authorization, ids, request.signal);
  request.signal.throwIfAborted();
  return {
    ...page,
    items: page.items.map((item) => {
      const work = item.availability === 'available' && labels.get(item.subjectId);
      if (!work) return item;
      const { kind: _, ...label } = work;
      return { ...item, work: label };
    }),
  };
}

const preview = v.object({
  original: hostedCheckpointViewerSchema,
  summary: v.object({
    id: hostedCheckpointViewerSchema,
    type: v.exactOptional(v.string()),
    types: v.exactOptional(v.array(v.string())),
    description: v.exactOptional(v.object({ value: v.string(), language: v.string() })),
    label: v.object({
      value: v.pipe(v.string(), v.trim(), v.minLength(1)),
      language: v.pipe(v.string(), v.minLength(1)),
    }),
  }),
});

/** One optional Subject read for the admitted page. Never substitute a redirect for a pinned work. */
export async function readWorkLabels(
  client: KernelClient,
  authorization: string,
  ids: Set<string>,
  signal: AbortSignal,
) {
  const labels = new Map<string, CheckpointWork & { kind?: 'book' | 'edition' | 'series' }>();
  try {
    const response = await client.subjects.previews.get({
      query: { ids: [...ids].join(',') },
      headers: { authorization },
      fetch: { signal, cache: 'no-store', redirect: 'manual' },
    });
    const rows = response.data?.previews;
    if (response.status !== 200 || response.error || !Array.isArray(rows) || rows.length > HOSTED_CHECKPOINT_LIMIT)
      return labels;
    const seen = new Set<string>();
    for (const row of rows) {
      const parsed = v.safeParse(preview, row);
      if (!parsed.success) continue;
      const { original, summary } = parsed.output;
      if (!ids.has(original)) continue;
      if (seen.has(original)) labels.delete(original);
      else if (summary.id === original) {
        const { label, description, type, types } = summary;
        const clue =
          (type === 'bf:Instance' || types?.includes('bf:Instance')) &&
          editionDescriptionLabel(description, label.value);
        const kind =
          type === 'schema:Book'
            ? 'book'
            : type === 'bf:Instance'
              ? 'edition'
              : type === 'schema:BookSeries'
                ? 'series'
                : null;
        labels.set(original, {
          ...label,
          ...(clue && description && { edition: { value: clue, language: description.language } }),
          ...(kind && { kind }),
        });
      }
      seen.add(original);
    }
  } catch {
    signal.throwIfAborted();
  }
  return labels;
}
