import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { hostedBookHref, hostedBookSearch } from '../../books/reader/address';
import { checkpointBody, readHostedCheckpoint } from '../../books/reader/checkpoint-api';
import { nativeBookPreference } from '../../books/reader/languages';
import {
  createHostedCatalogueApi,
  hostedId,
  type HostedFailure,
  type HostedOccurrence,
} from '../../books/reader/native-api';
import { bookPublicationFromNative, bookSelectionFromNative } from '../../books/reader/native-mapper';
import { sameBookBody, samePublication } from '../../books/reader/source';
import { locales } from '../../paraglide/runtime.js';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { chapterMarkTarget } from './chapter-marks';
import {
  hostedCheckpointCursorSchema,
  hostedCheckpointRevisionSchema,
  type CheckpointWork,
} from './hosted-checkpoint-source';
import { readWorkLabels } from './hosted-checkpoint-read';

const identity = {
  viewer: hostedId,
  subjectId: hostedId,
  locale: v.picklist(locales),
  withWork: v.exactOptional(v.literal(true)),
};
const publicationKey = v.strictObject({ release: hostedId, structure: hostedId });
const input = v.union([
  v.strictObject({
    ...identity,
    revision: hostedCheckpointRevisionSchema,
    expected: v.exactOptional(publicationKey),
    direction: v.picklist(['previous', 'next']),
    cursor: v.exactOptional(hostedCheckpointCursorSchema),
  }),
  v.strictObject({
    ...identity,
    direction: v.literal('exact'),
    expected: publicationKey,
    occurrence: hostedId,
  }),
]);

export type QueueChapter = { occurrence: string; body: string; title: string; href: string };
export type ChapterWindow =
  | HostedFailure
  | { state: 'stale' | 'language' }
  | {
      state: 'ready';
      edition: { release: string; structure: string };
      catalogueId: string;
      language?: string;
      work?: CheckpointWork;
      saved: QueueChapter;
      revised: boolean;
      items: (QueueChapter | null)[];
      nextCursor: string | null;
    };

/** The reader's private save supplies the catalogue and language even for an exact device choice. */
export const readChapterWindow = createServerFn({ method: 'POST' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<ChapterWindow> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    const { hasKernelOrigin, kernelClient } = await import('../../kernel/client');
    if (await prepareSession(request, env as Partial<SessionEnv>, { refresh: false })) return { state: 'denied' };
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== data.viewer) return { state: 'denied' };
    if (!hasKernelOrigin()) return { state: 'unavailable' };
    const { subjectId, locale, direction } = data;
    const client = kernelClient(locale, authorization);
    const result = await readHostedCheckpoint(client, authorization, subjectId, request.signal);
    if (result.state !== 'ready') return { state: result.state };
    const checkpoint = result.value;
    if (
      checkpoint.state !== 'saved' ||
      checkpoint.subjectId !== subjectId ||
      (direction !== 'exact' && checkpoint.revision !== data.revision)
    )
      return { state: 'stale' };
    if (checkpoint.resume.availability !== 'available') return { state: 'denied' };
    const { catalogueId, occurrenceId, bodyLanguage, publicationRevisionId } = checkpoint.address;
    const language = bodyLanguage ?? checkpoint.resume.canonicalLanguage;
    const preference = language ? { language, preferredLanguages: [] } : undefined;
    const query = { kind: 'publication' as const, ...nativeBookPreference(preference) };
    const api = createHostedCatalogueApi(client, authorization, request.signal);
    const current = await api.metadata(catalogueId, occurrenceId, query);
    if (current.state !== 'ready') return current;
    const publication = bookPublicationFromNative(current.value);
    const origin = current.value.occurrence;
    if (publication?.id !== catalogueId || origin.occurrenceId !== occurrenceId) return { state: 'changed' };

    // A retained cursor is meaningful only in the publication that offered it.
    const edition = { release: current.value.revisionId, structure: publication.structureRevisionId };
    if (data.expected && (edition.release !== data.expected.release || edition.structure !== data.expected.structure))
      return { state: 'changed' };

    const chapter = (row: HostedOccurrence): QueueChapter | null => {
      if (row.availability !== 'available' || row.parentId === row.occurrenceId) return null;
      const selection = bookSelectionFromNative(row, catalogueId);
      if (!selection || selection.bodyLanguage !== language) return null;
      const address = { publication, selection, ...(preference && { languagePreference: preference }) };
      return {
        ...chapterMarkTarget(selection),
        title: row.title,
        href: hostedBookHref(catalogueId, locale, {
          ...hostedBookSearch(
            { ...address, kind: 'chapter' },
            { ...address, kind: 'contents', parentOccurrenceId: row.parentId, cursor: null },
          ),
          subject: subjectId,
          start: 'chapter',
        }),
      };
    };
    const selected = bookSelectionFromNative(origin, catalogueId);
    if (!selected) return { state: 'denied' };
    const saved = chapter(origin);
    if (!saved) return { state: 'language' };
    const revised = !sameBookBody(selected.body, checkpointBody(checkpoint.address));
    if (revised && publication.releaseRevisionId === publicationRevisionId) return { state: 'changed' };

    let items: HostedOccurrence[] = [];
    let nextCursor: string | null = null;
    if (direction === 'exact') {
      // A device order never retains a cursor. Both the anchor and this placement must still be admitted.
      if (data.occurrence !== occurrenceId) {
        const result = await api.metadata(catalogueId, data.occurrence, {
          ...query,
          revisionId: current.value.revisionId,
        });
        if (result.state !== 'ready') return result;
        const version = bookPublicationFromNative(result.value);
        const row = result.value.occurrence;
        if (
          !version ||
          !samePublication(publication, version) ||
          row.occurrenceId !== data.occurrence ||
          row.kind !== 'chapter' ||
          row.parentId === occurrenceId ||
          origin.parentId === row.occurrenceId
        )
          return { state: 'changed' };
        if (!chapter(row)) return { state: 'denied' };
        items = [row];
      }
    } else {
      const { cursor } = data;
      const page = await api.navigate(catalogueId, occurrenceId, {
        ...query,
        revisionId: current.value.revisionId,
        direction,
        limit: '5',
        ...(cursor && { cursor }),
      });
      if (page.state !== 'ready') return page;
      const version = bookPublicationFromNative(page.value);
      ({ items, nextCursor } = page.value);
      const seen = new Set([occurrenceId]);
      if (
        !version ||
        !samePublication(publication, version) ||
        items.length > 5 ||
        nextCursor === cursor ||
        nextCursor === ''
      )
        return { state: 'changed' };
      for (const row of items) {
        if (
          row.kind !== 'chapter' ||
          seen.has(row.occurrenceId) ||
          row.parentId === occurrenceId ||
          row.occurrenceId === origin.parentId
        )
          return { state: 'changed' };
        seen.add(row.occurrenceId);
      }
    }
    const head = await api.catalogue(catalogueId, { kind: 'publication' });
    if (head.state !== 'ready') return head;
    const latest = bookPublicationFromNative(head.value);
    if (!latest || !samePublication(publication, latest)) return { state: 'changed' };
    // An order can span saved pages. Resolve its label only after disclosing this checkpoint again.
    const work =
      data.withWork &&
      (await readWorkLabels(client, authorization, new Set([subjectId]), request.signal)).get(subjectId);
    return {
      state: 'ready',
      edition,
      catalogueId,
      ...(language && { language }),
      ...(work && { work }),
      saved,
      revised,
      items: items.map(chapter),
      nextCursor,
    };
  });
