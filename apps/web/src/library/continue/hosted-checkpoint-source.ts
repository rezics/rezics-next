import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { checkpointAddressSchema, checkpointBody, readingAddressSchema } from '../../books/reader/checkpoint-api';
import {
  chapterTargetInBook,
  hostedBodySchema,
  hostedId as id,
  hostedTargetSchema,
} from '../../books/reader/native-api';
import { sameBookBody } from '../../books/reader/source';
import type { Locale } from '../../paraglide/runtime.js';

export const HOSTED_CHECKPOINT_LIMIT = 20;
export const HOSTED_CHECKPOINT_PREVIEW = 3;
export const HOSTED_CHECKPOINT_PREDECESSORS = 8;
type HostedCheckpointGet = KernelClient['libraryHostedReading']['checkpoints']['get'];
type HostedCheckpointQuery = NonNullable<NonNullable<Parameters<HostedCheckpointGet>[0]>['query']>;
export type HostedCheckpointPage = NonNullable<Awaited<ReturnType<HostedCheckpointGet>>['data']>;

const cursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
export const hostedCheckpointRevisionSchema = v.pipe(v.string(), v.regex(/^[1-9][0-9]{0,18}$/));
const bodyLanguage = v.pipe(
  v.string(),
  v.check((value) => canonicalLanguageKey(value) === value),
);
export const hostedLatestChapterSchema = v.strictObject({
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
  releasedAt: v.string(),
  occurrenceId: id,
  language: v.nullable(bodyLanguage),
  body: hostedBodySchema,
});

export const hostedProgressSourceSchema = readingAddressSchema({});
export type HostedProgressSource = v.InferOutput<typeof hostedProgressSourceSchema>;
const metadata = v.variant('availability', [
  v.strictObject({
    availability: v.literal('available'),
    occurrenceId: id,
    parentId: v.nullable(id),
    position: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
    kind: v.literal('chapter'),
    title: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
    bodyLanguage: v.exactOptional(bodyLanguage),
    target: hostedTargetSchema,
  }),
  v.strictObject({
    availability: v.literal('unavailable'),
    occurrenceId: id,
    kind: v.picklist(['chapter', 'part', 'unknown']),
  }),
]);
/** Decode the external response against the installed generated checkpoints operation. */
export const hostedCheckpointPageSchema = v.strictObject({
  items: v.pipe(
    v.array(
      v.strictObject({
        subjectId: id,
        revision: hostedCheckpointRevisionSchema,
        address: checkpointAddressSchema,
        activityAt: v.string(),
        metadata,
      }),
    ),
    v.maxLength(HOSTED_CHECKPOINT_LIMIT),
  ),
  nextCursor: v.nullable(cursor),
}) satisfies v.GenericSchema<HostedCheckpointPage>;
export const hostedCheckpointViewerSchema = id;
export const hostedCheckpointCursorSchema = cursor;

export type CheckpointWork = { value: string; language: string; edition?: { value: string; language: string } };
export type HostedCheckpointItem =
  | { availability: 'unavailable' }
  | (HostedProgressSource & {
      availability: 'available';
      subjectId: string;
      revision: string;
      title: string;
      activityAt: string;
      hasSavedPosition?: true;
      resolvedLanguage?: string;
      work?: CheckpointWork;
    });
export type HostedCheckpointResult =
  | { state: 'loaded'; items: HostedCheckpointItem[]; nextCursor: string | null }
  | { state: 'signed-out' }
  | { state: 'denied' }
  | { state: 'stale' }
  | { state: 'unavailable' };
export type HostedCheckpointRequest = { viewer: string; locale: Locale; cursor?: string; preview?: true };
export type HostedCheckpointRead = (
  input: HostedCheckpointRequest,
  signal: AbortSignal,
) => Promise<HostedCheckpointResult>;
export type HostedCheckpointHref = (
  catalogueId: string,
  locale: Locale,
  search: {
    subject: string;
    release: string;
    occurrence: string;
    bodyLanguage?: string;
    bodyRevision: string;
    bodySha256: string;
    view: 'chapter';
    start?: 'chapter';
  } & ({ bodyPost: string } | { bodyDocument: string }),
) => string;

/** Withheld metadata drops address operands too: presentation cannot accidentally create an open action. */
export function presentHostedCheckpoints(data: unknown): HostedCheckpointResult {
  const parsed = v.safeParse(hostedCheckpointPageSchema, data);
  if (!parsed.success) return { state: 'unavailable' };
  const items: HostedCheckpointItem[] = [];
  for (const row of parsed.output.items) {
    const { metadata, address } = row;
    if (metadata.occurrenceId !== address.occurrenceId) return { state: 'unavailable' };
    if (metadata.availability === 'unavailable') {
      items.push({ availability: 'unavailable' });
    } else {
      if (
        (address.bodyLanguage !== undefined && metadata.bodyLanguage !== address.bodyLanguage) ||
        !chapterTargetInBook(metadata.target, address.catalogueId) ||
        !sameBookBody(metadata.target, checkpointBody(address))
      )
        return { state: 'unavailable' };
      const { documentPosition, ...source } = address;
      items.push({
        availability: 'available',
        subjectId: row.subjectId,
        revision: row.revision,
        title: metadata.title,
        activityAt: row.activityAt,
        ...source,
        // Tell the reader what they saved. Neither the private anchor nor a guessed translation enters a link.
        ...(documentPosition ? { hasSavedPosition: true } : {}),
        ...(!address.bodyLanguage && metadata.bodyLanguage ? { resolvedLanguage: metadata.bodyLanguage } : {}),
      });
    }
  }
  return { state: 'loaded', items, nextCursor: parsed.output.nextCursor };
}

export function hostedCheckpointHref(
  item: HostedProgressSource & { subjectId: string },
  locale: Locale,
  href: HostedCheckpointHref,
  start?: 'chapter',
) {
  return href(item.catalogueId, locale, {
    subject: item.subjectId,
    release: item.publicationRevisionId,
    occurrence: item.occurrenceId,
    ...(item.bodyLanguage === undefined ? {} : { bodyLanguage: item.bodyLanguage }),
    ...('targetDocumentId' in item ? { bodyDocument: item.targetDocumentId } : { bodyPost: item.targetPostId }),
    bodyRevision: item.targetRevisionId,
    bodySha256: item.targetSha256,
    view: 'chapter',
    ...(start ? { start } : {}),
  });
}

export type HostedCheckpointTransport = (
  client: KernelClient,
  options: {
    query: HostedCheckpointQuery;
    headers: { authorization: string };
    fetch: { signal: AbortSignal; cache: 'no-store'; redirect: 'manual' };
  },
) => Promise<{ status: number; error: unknown; data: unknown }>;

const nativeHostedCheckpointTransport: HostedCheckpointTransport = (client, options) =>
  client.libraryHostedReading.checkpoints.get(options);

/** One native list read; no per-Book resolution or fallback chapter reads. */
export async function readHostedCheckpointPage(
  client: KernelClient,
  authorization: string,
  input: Pick<HostedCheckpointRequest, 'cursor' | 'preview'>,
  signal: AbortSignal,
  transport: HostedCheckpointTransport = nativeHostedCheckpointTransport,
): Promise<HostedCheckpointResult> {
  signal.throwIfAborted();
  const limit = input.preview ? HOSTED_CHECKPOINT_PREVIEW : HOSTED_CHECKPOINT_LIMIT;
  const response = await transport(client, {
    query: { limit, ...(input.cursor === undefined ? {} : { cursor: input.cursor }) },
    headers: { authorization },
    fetch: { signal, cache: 'no-store', redirect: 'manual' },
  });
  signal.throwIfAborted();
  if (response.status === 401) return { state: 'signed-out' };
  if (response.status === 403) return { state: 'denied' };
  if (response.status === 400 || response.status === 409) return { state: 'stale' };
  if (response.status !== 200 || response.error) return { state: 'unavailable' };
  const page = presentHostedCheckpoints(response.data);
  return page.state === 'loaded' && page.items.length > limit ? { state: 'unavailable' } : page;
}
