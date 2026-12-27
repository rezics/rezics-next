import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { readNativeSpoilerLevel } from '@rezics/filter';
import type { ArtworkRole } from '@rezics/composition/display';
import type { CoverSummary } from '@rezics/ui/cover';
import { m } from '../paraglide/messages.js';
import { getLocale, isLocale } from '../paraglide/runtime.js';
import { browserSessionOwner, cachedBrowserSession } from '../reader/lifetime/index';

export type SubjectPreviewRecord = {
  id: string;
  title: string;
  unlabelled?: true;
  types: readonly string[];
  cover: CoverSummary | null;
  artwork: readonly {
    role: ArtworkRole;
    cover: CoverSummary & { statement: string };
  }[];
  typeLabel?: string;
  description?: string;
};

type Reader = { locale: string; expectedReader: string | null };
type PreviewEntry = { original: string; record: SubjectPreviewRecord };
type CharacterPage = { ids: string[]; next: string | null; caughtUp: boolean };
export const previewSubjectsLimit = 32;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function validReader(input: Reader) {
  return (
    input &&
    isLocale(input.locale) &&
    (input.expectedReader === null ||
      (typeof input.expectedReader === 'string' &&
        input.expectedReader.length > 0 &&
        input.expectedReader.length <= 128))
  );
}

function currentReader(): Reader {
  const owner = browserSessionOwner.getSnapshot();
  const session = owner.client ? cachedBrowserSession(owner.client) : null;
  return { locale: getLocale(), expectedReader: session?.state === 'signed-in' ? (session.subject ?? null) : null };
}

// A Kernel route proxy accepts arbitrary properties, including "then". Keep the proxy out of promise resolution.
async function previewClient({ locale, expectedReader }: Reader) {
  const { kernelClient, prepareSession, viewerCredential } = await import('../kernel/client');
  setResponseHeader('cache-control', 'private, no-store');
  if (expectedReader === null) return { client: kernelClient(locale) };
  const { env } = await import('cloudflare:workers');
  const { sessionSubject } = await import('../session/request');
  const request = getRequest();
  await prepareSession(request, env);
  const authorization = viewerCredential(request);
  if (!authorization || sessionSubject(request) !== expectedReader) throw new Error('Preview reader changed');
  return { client: kernelClient(locale, authorization) };
}

const readPreviews = createServerFn({ method: 'GET', strict: false })
  .validator((input: Reader & { ids: string[]; artworkStatement?: string; originalsOnly?: true }) => {
    if (
      !validReader(input) ||
      !Array.isArray(input.ids) ||
      !input.ids.length ||
      input.ids.length > previewSubjectsLimit ||
      (input.artworkStatement !== undefined &&
        (input.ids.length !== 1 || typeof input.artworkStatement !== 'string' || !uuid.test(input.artworkStatement))) ||
      input.ids.some((id) => typeof id !== 'string' || !uuid.test(id))
    )
      throw new Error('Invalid preview request');
    return input;
  })
  .handler(async ({ data }): Promise<PreviewEntry[]> => {
    const { client } = await previewClient(data);
    const page = await client.subjects.previews.get({
      query: { ids: data.ids.join(','), ...(data.artworkStatement ? { artworkStatement: data.artworkStatement } : {}) },
      fetch: { cache: 'no-store' },
    });
    if (page.status !== 200 || !page.data) throw new Error('Subject previews unavailable');
    const previews = data.originalsOnly
      ? page.data.previews.filter(({ original, summary }) => data.ids.includes(original) && original === summary.id)
      : page.data.previews;
    return previews.map(({ original, summary, artwork, typeLabel }) => ({
      original,
      record: {
        id: summary.id,
        title: summary.label?.value || m.subject_value_unlabelled({}, { locale: data.locale as never }),
        ...(!summary.label?.value.trim() ? { unlabelled: true as const } : {}),
        types: summary.types,
        cover: summary.cover,
        artwork,
        ...(typeLabel ? { typeLabel } : {}),
        ...(data.originalsOnly && data.expectedReader === null && summary.description?.value
          ? { description: summary.description.value }
          : {}),
      },
    }));
  });

const readCharacters = createServerFn({ method: 'GET', strict: false })
  .validator((input: Reader & { id: string; cursor?: string }) => {
    if (
      !validReader(input) ||
      typeof input.id !== 'string' ||
      !uuid.test(input.id) ||
      (input.cursor !== undefined && (typeof input.cursor !== 'string' || !input.cursor || input.cursor.length > 4096))
    )
      throw new Error('Invalid character request');
    return input;
  })
  .handler(async ({ data }): Promise<CharacterPage> => {
    const { client } = await previewClient(data);
    const page = await client.subjects({ id: data.id }).relations.get({
      query: {
        property: 'schema:character',
        limit: 100,
        language: data.locale,
        ...(data.cursor ? { cursor: data.cursor } : {}),
      },
      fetch: { cache: 'no-store' },
    });
    if (page.status !== 200 || !page.data || !('relations' in page.data)) throw new Error('Character list unavailable');
    const ids = page.data.relations.flatMap(({ target, summary, statement }) => {
      if (
        !target ||
        !summary?.types.includes('wd:Q95074') ||
        statement.rank === 'deprecated' ||
        statement.property.id !== 'schema:character' ||
        statement.qualifiers.some(
          ({ property, value }) =>
            property.id === 'rezics:spoilerLevel' &&
            (value.type !== 'value' || readNativeSpoilerLevel(value.content) !== '0'),
        )
      )
        return [];
      return [target];
    });
    return { ids: [...new Set(ids)], next: page.data.next, caughtUp: page.data.freshness.caught_up };
  });

/** One editor window, public or bound to the author. A redirect never supplies the label of a saved link. */
export async function readOriginalSubjectWindow(ids: string[], expectedReader: string | null, signal: AbortSignal) {
  signal.throwIfAborted();
  const locale = getLocale();
  const page = await readPreviews({ data: { ids, expectedReader, locale, originalsOnly: true }, signal });
  signal.throwIfAborted();
  if (locale !== getLocale()) throw new Error('Preview locale changed');
  const originals = new Map<string, SubjectPreviewRecord>();
  for (const { original, record } of page) {
    if (record.id === original && !record.unlabelled && record.title.trim()) originals.set(original, record);
  }
  return originals;
}

/** Keyed by the saved identity. A visible redirect can supply a different destination in record.id. */
export async function lookupSubjectPreviews(
  ids: readonly string[],
  signal: AbortSignal,
  artworkStatement?: string,
): Promise<Map<string, SubjectPreviewRecord>> {
  signal.throwIfAborted();
  const reader = currentReader();
  const keys = [...new Set(ids.filter((id) => uuid.test(id)))];
  if (artworkStatement && keys.length !== 1) throw new Error('An artwork selection requires one Subject');
  const records = new Map<string, SubjectPreviewRecord>();
  // Bounded pages and concurrency even for a full ranking. No module-level cache of a viewer's data.
  for (let i = 0; i < keys.length; i += 2 * previewSubjectsLimit) {
    const next = i + previewSubjectsLimit;
    const pages = await Promise.all(
      [keys.slice(i, next), keys.slice(next, next + previewSubjectsLimit)]
        .filter((batch) => batch.length)
        .map((batch) =>
          readPreviews({ data: { ...reader, ids: batch, ...(artworkStatement ? { artworkStatement } : {}) }, signal }),
        ),
    );
    signal.throwIfAborted();
    if (reader.expectedReader !== null && currentReader().expectedReader !== reader.expectedReader)
      throw new Error('Preview reader changed');
    for (const page of pages) for (const { original, record } of page) records.set(original, record);
  }
  return records;
}

export async function lookupSubjectCharacters(
  id: string,
  signal: AbortSignal,
  cursor?: string,
): Promise<CharacterPage> {
  signal.throwIfAborted();
  const reader = currentReader();
  const page = await readCharacters({ data: { ...reader, id, ...(cursor ? { cursor } : {}) }, signal });
  signal.throwIfAborted();
  if (reader.expectedReader !== null && currentReader().expectedReader !== reader.expectedReader)
    throw new Error('Preview reader changed');
  return page;
}
