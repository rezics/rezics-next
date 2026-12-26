import { pickText, subjectOriginalLanguage } from '@rezics/composition';
import type { KernelClient } from '@rezics/client';
import { isLocale } from '../../paraglide/runtime.js';
import { concealedPublicSubjectStatus, publicSubjectReading } from './public-subject-reading';
import { loadSubjectPage, PageReadError } from './subject-page-load';

export const publicSubjectAdmissionPrefix = '/_desktop/public-subject/';

/** The Desktop shell may use this response only for the exact identity and locale it requested. */
export async function publicSubjectAdmission(request: Request, anonymousClient: (locale: string) => KernelClient) {
  const headers = new Headers({ 'cache-control': 'private, no-store' });
  if (request.method !== 'HEAD') {
    headers.set('allow', 'HEAD');
    return new Response(null, { status: 405, headers });
  }
  const url = new URL(request.url);
  const target = /^([^/]+)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u.exec(
    url.pathname.slice(publicSubjectAdmissionPrefix.length),
  );
  const locale = target?.[1];
  const id = target?.[2];
  if (!url.pathname.startsWith(publicSubjectAdmissionPrefix) || !isLocale(locale) || !id || url.search)
    return new Response(null, { status: 404, headers });

  const classified = (status: 204 | 404) => {
    headers.set('x-rezics-public-subject', id);
    headers.set('x-rezics-public-locale', locale);
    return new Response(null, { status, headers });
  };
  try {
    const loaded = await loadSubjectPage(anonymousClient(locale), id, undefined, locale, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(4_000)]),
      includeTermsAuthority: false,
    });
    if (loaded.kind === 'redirect' || (loaded.kind === 'page' && loaded.page.account)) return classified(404);
    const outcome = publicSubjectReading(loaded, id);
    if (outcome.kind === 'ready') {
      // The menu may use only the label from this admitted, anonymous read. State stays ID-only.
      const { labels, statements } = outcome.reading.subject;
      const text = pickText(labels, locale, subjectOriginalLanguage(statements)).text;
      if (typeof text === 'string' && text !== id) {
        const title = Array.from(
          text
            .toWellFormed()
            .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
            .trim(),
        );
        // 48 code points need at most 576 ASCII bytes, including percent escapes.
        if (title.length)
          headers.set(
            'x-rezics-public-title',
            encodeURIComponent(title.length > 48 ? title.slice(0, 47).join('') + '…' : title.join('')),
          );
      }
      return classified(204);
    }
    if (outcome.kind === 'missing') return classified(404);
  } catch (error) {
    if (error instanceof PageReadError && concealedPublicSubjectStatus(error.status)) return classified(404);
  }
  return new Response(null, { status: 503, headers });
}
