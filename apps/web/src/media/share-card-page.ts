import type { KernelClient } from '@rezics/client';
import { concealedPublicSubjectStatus, publicSubjectReading } from '../features/pages/public-subject-reading';
import { publicPublicationStatements } from '../features/pages/publication-statements';
import { loadSubjectPage, PageReadError, type SubjectPageLoad } from '../features/pages/subject-page-load';
import { subjectDisplayLabel } from '../features/pages/subject-page-summary';
import { pageText } from '../features/pages/shared';
import { m } from '../paraglide/messages.js';
import { originalLanguage } from '../subject/language';
import { subjectHref } from '../subject/subject-href';
import { publicCover, shareCardTitle } from './public-card';
import { shareCardId, type ShareCardProjection, type ShareCardTarget } from './share-card-projection';

/** Reuses the page's actual planned subject read and display-label fallback; it resolves no canonical identity. */
export function projectShareCardPage(loaded: SubjectPageLoad, target: ShareCardTarget): ShareCardProjection {
  const outcome = publicSubjectReading(loaded, target.id);
  if (outcome.kind !== 'ready') return outcome;
  const read = outcome.reading;
  const label = subjectDisplayLabel(read.subject.labels, target.locale, originalLanguage(read.subject));
  const title = shareCardTitle(label);
  if (!title) return { kind: 'unavailable' };
  const cover = publicCover(read.summary?.cover);
  const projection: ShareCardProjection = {
    kind: 'ready',
    page: { ...target, title, types: [read.subject.type], ...(cover ? { cover } : {}) },
  };
  const edition = read.subject.type === 'bf:Instance' || read.summary?.types?.includes('bf:Instance');
  if (read.subject.type === 'schema:Book' || edition) {
    const names = publicPublicationStatements(read.subject, 'schema:author', undefined, target.locale)
      .slice(0, 3)
      .flatMap(({ value, property }) => {
        if (property.data_type !== 'wikibase-item' || value.type !== 'value' || typeof value.content !== 'string')
          return [];
        const name = pageText(
          Object.hasOwn(read.related, value.content) ? read.related[value.content]?.labels : undefined,
          target.locale,
        ).text;
        return name ? [name] : [];
      });
    const author = shareCardTitle([...new Set(names)].join(' · '), 100);
    const isbn = edition
      ? publicPublicationStatements(read.subject, 'schema:isbn', undefined, target.locale)
          .flatMap(({ property, value }) =>
            property.data_type === 'external-id' && value.type === 'value' && typeof value.content === 'string'
              ? [value.content.replace(/[- ]/g, '')]
              : [],
          )
          .find((value) => /^(?:[0-9]{9}[0-9X]|[0-9]{13})$/i.test(value))
      : undefined;
    const kind = edition
      ? m.content_edition_heading({}, { locale: target.locale })
      : m.subject_work({}, { locale: target.locale });
    projection.page.book = {
      detail: isbn ? `${kind} · ISBN ${isbn}` : kind,
      href: subjectHref({ id: target.id, label }, target.locale).href,
      ...(author ? { author } : {}),
      ...(edition ? { edition: true as const } : {}),
    };
  }
  return projection;
}

/** Exactly one fresh public pages.read; no session, Realm, query cache, per-row reads or speculative native fields. */
export async function readShareCardPage(client: KernelClient, target: ShareCardTarget): Promise<ShareCardProjection> {
  if (!shareCardId.test(target.id)) return { kind: 'missing' };
  try {
    const loaded = await loadSubjectPage(client, target.id, undefined, target.locale, { includeTermsAuthority: false });
    return projectShareCardPage(loaded, target);
  } catch (error) {
    return {
      kind: error instanceof PageReadError && concealedPublicSubjectStatus(error.status) ? 'missing' : 'unavailable',
    };
  }
}
