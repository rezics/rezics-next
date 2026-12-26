import { useQueryClient } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { useEffect, useMemo, useState } from 'react';
import { kernelClient } from '../kernel/client';
import { useOperationAdmission } from '../kernel/exposure';
import { viewerExposureQuery } from '../kernel/viewer-exposure';
import { collectionCursor } from '../library/subject-collection-journey';
import { privateReaderFingerprint, samePrivateReader } from '../moderation/private-reader-origin';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { SessionEnv } from '../session/client';
import type { FavoritesReader } from './current';
import { collectionTarget } from './contract';
import { loadSaveDestinationPage } from './destination-page';

const readSaveDestinations = createServerFn({ method: 'GET' })
  .validator((input: { subject: string; cursor?: string; subjectId?: string }) => {
    if (typeof input?.subject !== 'string' || !input.subject || input.subject.length > 256)
      throw new Error('Invalid save destination reader');
    const subjectId =
      input.subjectId === undefined ? undefined : collectionTarget({ family: 'subject', id: input.subjectId }).id;
    return { subject: input.subject, cursor: collectionCursor(input.cursor), subjectId };
  })
  .handler(async ({ data }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    return loadSaveDestinationPage(
      kernelClient(),
      getRequest(),
      env as Partial<SessionEnv>,
      data.subject,
      data.cursor,
      data.subjectId,
    );
  });

type Destinations = {
  destinations: { id: string; title: string; included?: true; visibility: 'private' | 'public' | 'unlisted' }[];
  loading: boolean;
  failed: boolean;
  retry: () => void;
  restart: () => void;
  next?: string;
  append?: () => void;
};
type Visit = { reader: FavoritesReader; locale: string; subjectId: string | undefined };
type Page = { visit: Visit; cursors: string[]; earlier: Destinations['destinations'] };
type Result = { page: Page; response: Awaited<ReturnType<typeof loadSaveDestinationPage>> };

/** Keep reviewed list objects stable across appends. Closing or restarting retires every choice. */
export function useSaveDestinations(
  reader: FavoritesReader | null,
  enabled: boolean,
  subjectId?: string,
): Destinations {
  const client = useQueryClient();
  const admission = useOperationAdmission('collection.list', undefined, true);
  const locale = getLocale();
  const currentReader = enabled && reader?.csrfToken && reader.current() ? reader : null;
  const active = admission === 'available' ? currentReader : null;
  const first = useMemo<Page | null>(
    () => (active ? { visit: { reader: active, locale, subjectId }, cursors: [], earlier: [] } : null),
    [active, locale, subjectId],
  );
  const [position, setPosition] = useState<Page | null>(null);
  const page = first && position?.visit === first.visit ? position : first;
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    setResult(null);
    if (page === first) setPosition(null);
    if (!page) return;
    const request = new AbortController();
    const { reader, subjectId } = page.visit;
    const current = () => !request.signal.aborted && reader.current();
    const cursor = page.cursors.at(-1);
    async function load(page: Page) {
      if (!current()) return;
      const response = await readSaveDestinations({
        data: { subject: reader.subject, ...(subjectId ? { subjectId } : {}), ...(cursor ? { cursor } : {}) },
        signal: request.signal,
      });
      if (!current()) return;
      if (response.state === 'loaded') {
        const csrfFingerprint = await privateReaderFingerprint(reader.csrfToken);
        if (!samePrivateReader(response.readerOrigin, { subject: reader.subject, csrfFingerprint }))
          throw new Error('Save destination reader changed');
      }
      if (current()) setResult({ page, response });
    }
    void load(page).catch(() => {
      if (current()) setResult({ page, response: { state: 'failed' } });
    });
    return () => request.abort();
  }, [first, page]);

  const response = result && result.page === page ? result.response : undefined;
  const loaded = response?.state === 'loaded' ? response : null;
  function go(cursors: string[], earlier: Destinations['destinations'] = []) {
    if (page?.visit.reader.current()) setPosition({ visit: page.visit, cursors, earlier });
  }
  const next = loaded?.next;
  const repeated = !!next && !!page?.cursors.includes(next);
  const destinations = useMemo(() => {
    const earlier = page?.earlier ?? [];
    if (!loaded) return earlier;
    const seen = new Set(earlier.map((row) => row.id));
    const rows = [...earlier];
    for (const row of loaded.destinations) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      rows.push({ ...row, title: row.title || m.library_archive_recovery_untitled() });
    }
    return rows;
  }, [page, loaded]);
  return {
    destinations,
    loading: page ? !response : !!currentReader && admission === 'unknown',
    failed: repeated || (!!currentReader && admission === 'unavailable') || (!!response && !loaded),
    restart: () => go([]),
    retry: () => {
      if (admission === 'unavailable' && currentReader?.current()) {
        void client.invalidateQueries({ queryKey: viewerExposureQuery(currentReader).queryKey });
      } else if (response?.state === 'expired' || repeated) go([]);
      else if (page) go(page.cursors, page.earlier);
    },
    ...(page && next && !repeated ? { next, append: () => go([...page.cursors, next], destinations) } : {}),
  };
}
