import { useQueryClient } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { useEffect, useMemo, useState } from 'react';
import { kernelClient } from '../kernel/client';
import { useOperationAdmission } from '../kernel/exposure';
import { viewerExposureQuery } from '../kernel/viewer-exposure';
import {
  firstCollectionVisit,
  nextCollectionVisit,
  previousCollectionVisit,
  type SubjectCollectionVisit,
} from '../library/subject-collection-journey/visit';
import { admitMineCollectionsAddress } from '../library/collections/directory/mine-collections-address';
import { privateReaderFingerprint, samePrivateReader } from '../moderation/private-reader-origin';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { SessionEnv } from '../session/client';
import type { FavoritesReader } from './current';
import { collectionTarget } from './contract';
import { loadSaveDestinationPage } from '../library/save-destination-page';

const readSaveDestinations = createServerFn({ method: 'POST' })
  .validator((input: { subject: string; cursor?: string; subjectId?: string; title?: string }) => {
    if (typeof input?.subject !== 'string' || !input.subject || input.subject.length > 256)
      throw new Error('Invalid save destination reader');
    const subjectId =
      input.subjectId === undefined ? undefined : collectionTarget({ family: 'subject', id: input.subjectId }).id;
    const address = admitMineCollectionsAddress(input);
    if (address.addressError) throw new Error('Invalid destination address');
    return { subject: input.subject, cursor: address.cursor, title: address.title, subjectId };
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
      data.title,
    );
  });

type Destinations = {
  destinations: { id: string; title: string; included?: true; visibility: 'private' | 'public' | 'unlisted' }[];
  loading: boolean;
  failed: boolean;
  retry: () => void;
  restart: () => void;
  title: string;
  search: (title: string) => void;
  next?: () => void;
  previous?: () => void;
  first?: () => void;
};
type Visit = { reader: FavoritesReader; locale: string; subjectId: string | undefined };
type Page = { visit: Visit; position: SubjectCollectionVisit; title: string };
type Result = { page: Page; response: Awaited<ReturnType<typeof loadSaveDestinationPage>> };

/** One owner page. A different reader, search or position retires the reviewed choices. */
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
    () =>
      active ? { visit: { reader: active, locale, subjectId }, position: firstCollectionVisit(), title: '' } : null,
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
    const { cursor } = page.position;
    async function load(page: Page) {
      if (!current()) return;
      const response = await readSaveDestinations({
        data: {
          subject: reader.subject,
          ...(subjectId ? { subjectId } : {}),
          ...(cursor ? { cursor } : {}),
          ...(page.title ? { title: page.title } : {}),
        },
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
  function go(position: SubjectCollectionVisit, title = page?.title ?? '') {
    if (page?.visit.reader.current()) setPosition({ visit: page.visit, position, title });
  }
  const next = loaded?.next;
  const repeated = !!next && next === page?.position.previousCursor;
  const previous = page && previousCollectionVisit(page.position);
  const destinations = useMemo(
    () =>
      (loaded?.destinations ?? []).map((row) => ({
        ...row,
        title: row.title || m.library_archive_recovery_untitled(),
      })),
    [loaded],
  );
  return {
    destinations,
    loading: page ? !response : !!currentReader && admission === 'unknown',
    failed: repeated || (!!currentReader && admission === 'unavailable') || (!!response && !loaded),
    title: page?.title ?? '',
    restart: () => go(firstCollectionVisit(), ''),
    search: (title) => go(firstCollectionVisit(), title),
    ...(page?.position.cursor ? { first: () => go(firstCollectionVisit()) } : {}),
    ...(previous ? { previous: () => go(previous) } : {}),
    retry: () => {
      if (admission === 'unavailable' && currentReader?.current()) {
        void client.invalidateQueries({ queryKey: viewerExposureQuery(currentReader).queryKey });
      } else if (response?.state === 'expired' || repeated) go(firstCollectionVisit());
      else if (page) go(page.position);
    },
    ...(page && next && !repeated ? { next: () => go(nextCollectionVisit(page.position, next)) } : {}),
  };
}
