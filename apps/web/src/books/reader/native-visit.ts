import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { recordPageReadCacheControl } from '../../security/page-cache';
import { m } from '../../paraglide/messages.js';
import { reportVerificationConfig } from '../../report/verification-config';
import type { SessionEnv } from '../../session/client';
import { carriesSession } from '../../session/csrf';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { readHostedDiscovery } from './discovery';
import { hostedBookSearch, hostedBookVisitSchema } from './address';
import { bookCatalogueReturn, withBookCatalogueReturn } from './catalogue-navigation';
import { createHostedCatalogueApi } from './native-api';
import type { ChapterPrintBinding } from './chapter-print-offer';
import { hostedEpubHref, hostedEpubOffer, type HostedEpubBinding } from './epub-offer';
import { observeHostedBookVisit, openingVisit, type HostedBookVisit } from './visit';
import { narrataEditions, narrataPlayHref, type NarrataBookBinding } from '../../narrata/book';

/** Resolve public publication selections with the installed session, never a credential from a route operand. */
export const readHostedBookVisit = createServerFn({ method: 'GET' })
  .validator((value: unknown) => v.parse(hostedBookVisitSchema, value))
  .handler(async ({ data }): Promise<HostedBookVisit> => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(request, 'private, no-store');
    // A published opening can precede the first release. Its reader owns session preparation and disclosure.
    if (data.search.view === 'opening') return openingVisit(data);
    if (await prepareSession(request, env as Partial<SessionEnv>)) return { state: 'denied' };
    const authorization = viewerCredential(request);
    const subject = sessionSubject(request);
    if (carriesSession(request) && (!authorization || !subject)) return { state: 'unavailable' };
    if (authorization && !subject) return { state: 'denied' };
    if (!hasKernelOrigin()) return { state: 'unavailable' };
    const client = kernelClient(data.locale, authorization ?? undefined);
    if (data.search.view === 'catalogues') {
      const result = await readHostedDiscovery(
        client,
        authorization,
        data.catalogueId,
        data.search.cursor,
        request.signal,
      );
      return result.state === 'ready'
        ? { state: 'catalogues', page: result.value, ...(subject && { sessionReader: subject }) }
        : result;
    }
    let visit = await observeHostedBookVisit(
      createHostedCatalogueApi(client, authorization, request.signal),
      data,
      subject ? { kind: 'session', subject } : { kind: 'anonymous' },
      m.book_reader_title({}, { locale: data.locale }),
      (env as ChapterPrintBinding).HOSTED_BOOK_PRINT_OFFER,
    );
    if (visit.state !== 'ready') {
      // Bind a possible Library exit. Failures must never set the shell's successful sessionReader marker.
      if (subject && data.search.subject && visit.state !== 'opening' && visit.state !== 'catalogues')
        return { ...visit, returnViewer: subject };
      return visit;
    }
    const release = visit.address.publication.releaseRevisionId;
    if (visit.address.kind === 'chapter' && 'documentId' in visit.address.selection.body) {
      const reportVerification = reportVerificationConfig(env as Parameters<typeof reportVerificationConfig>[0]);
      if (reportVerification.sitekey) visit = { ...visit, reportVerification };
    }
    const narrata = env as NarrataBookBinding;
    if (
      release &&
      narrata.NARRATA_READER_ORIGIN &&
      narrata.NARRATA_READER_TOKEN &&
      narrataEditions(narrata.NARRATA_BOOKS).some(
        (entry) => entry.catalogueId === data.catalogueId && entry.release === release,
      )
    ) {
      const play = narrataPlayHref(data.catalogueId, release, data.locale, {
        ...hostedBookSearch(visit.address, visit.contentsReturn),
        subject: visit.subjectId,
        workReturn: data.search.workReturn,
      });
      visit = { ...visit, narrataPlayHref: withBookCatalogueReturn(play, bookCatalogueReturn(data.search)) };
    }
    if (!subject) return visit;
    if (!release || release !== visit.admission.currentReleaseRevisionId) return visit;
    const offer = hostedEpubOffer(env as HostedEpubBinding, { catalogueId: data.catalogueId, release });
    return offer?.authorId === subject ? { ...visit, epubExportHref: hostedEpubHref(offer, data.locale) } : visit;
  });
