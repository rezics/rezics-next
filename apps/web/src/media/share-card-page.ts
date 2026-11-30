import type { KernelClient } from '@rezics/client';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { pageContext } from '../features/pages/page-model';
import { publicPublicationStatements } from '../features/pages/subject-metadata';
import { loadSubjectPage, PageReadError, type SubjectPageLoad } from '../features/pages/subject-page-load';
import { subjectDisplayLabel } from '../features/pages/subject-page-summary';
import { subjectBody } from '../features/pages/subject-read';
import { pageText } from '../features/pages/shared';
import { originalLanguage } from '../subject/language';
import { subjectHref } from '../subject/subject-href';
import { publicCover } from './public-card';
import { shareCardId, shareCardTitle, type ShareCardProjection, type ShareCardTarget } from './share-card';

const concealed = (status: number) => [401, 403, 404, 410, 451].includes(status);

/** Reuses the page's actual planned subject read and display-label fallback; it resolves no canonical identity. */
export function projectShareCardPage(loaded: SubjectPageLoad, target: ShareCardTarget): ShareCardProjection {
  if (loaded.kind === 'missing') return { kind: 'missing' };
  // An alias/account redirect has no original page projection. Its canonical owner must bind that surface.
  if (loaded.kind !== 'page') return { kind: 'unavailable' };
  const page = loaded.page;
  if (page.requestedRealm || page.requestedBoard || page.context?.population.kind === 'realm')
    return { kind: 'unavailable' };
  if (page.subject !== target.id) return { kind: 'unavailable' };
  const read = subjectBody(page);
  if (!read) {
    const planned = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page)).reads;
    const subject = Object.entries(planned).find(([, read]) => read.kind === 'subject' && read.id === page.subject);
    const status = subject ? page.reads[subject[0]]?.status : undefined;
    return { kind: status !== undefined && concealed(status) ? 'missing' : 'unavailable' };
  }
  if (read.subject.id !== target.id) return { kind: 'unavailable' };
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
    projection.page.book = {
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
    return projectShareCardPage(await loadSubjectPage(client, target.id, undefined, target.locale), target);
  } catch (error) {
    return { kind: error instanceof PageReadError && concealed(error.status) ? 'missing' : 'unavailable' };
  }
}
