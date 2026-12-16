import type { KernelClient } from '@rezics/client';
import {
  catalogueLimits,
  packageTerms,
  visibleStatement,
  type CatalogueSource,
  type CatalogueRecord,
  type CatalogueStatement,
} from './catalogue.ts';

export const subjectIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const relevant = new Set([
  'schema:contentUrl',
  'schema:encodingFormat',
  'wdt:P4092',
  'wdt:P3575',
  'rezics:licenseName',
  'schema:license',
  'schema:acquireLicensePage',
  'rezics:versionLabel',
  'rezics:hasFile',
  'rezics:releaseOfPackage',
  'rezics:includesAsset',
  'rezics:includesPackage',
  'rezics:distributedOn',
  ...packageTerms.map((k) => 'rezics:' + k),
]);

export type CatalogueReadOptions = {
  language?: string;
  context?: string;
  release?: string;
  signal?: AbortSignal;
  authorization?: string;
  optional?: 'none' | 'recommended' | 'all';
};

/** One finite visit to the caller's Kernel. Source URLs are data and never enter this transport. */
export function kernelCatalogue(client: KernelClient, options: CatalogueReadOptions = {}): CatalogueSource {
  const { language = 'en', context, authorization, signal } = options;
  const request = {
    fetch: {
      cache: 'no-store' as const,
      redirect: 'manual' as const,
      credentials: 'omit' as const,
      ...(signal ? { signal } : {}),
    },
    ...(authorization ? { headers: { authorization } } : {}),
  };
  const query = { language, ...(context ? { context } : {}) };
  let remaining = 160;
  const spend = () => {
    signal?.throwIfAborted();
    return remaining-- > 0;
  };
  return {
    async get(id) {
      if (!subjectIdPattern.test(id) || !spend()) return;
      const node = client.subjects({ id });
      const { status, data } = await node.get({ ...request, query });
      if (status !== 200 || !data || !('subject' in data) || data.subject.id !== id) return;
      const { subject, summary } = data;
      if ((context && subject.context !== context) || (options.release && subject.release !== options.release)) return;
      const incomplete = new Set<string>();
      const statements: Record<string, CatalogueStatement[]> = {};
      for (const key of relevant) {
        if (subject.resolution?.[key] === 'unresolved') incomplete.add(key);
        const rows = subject.statements[key] ?? [];
        if (!rows.length) continue;
        statements[key] = rows.filter((row) => {
          if (row.rank === 'deprecated') return false;
          if (row.rezics?.release !== subject.release || !visibleStatement(row)) {
            incomplete.add(key);
            return false;
          }
          return true;
        });
      }
      // A Subject detail has only a preview of each relation. Read the complete current constraint
      // rows even when the preview is empty. Unfinished pages cannot certify a candidate.
      const properties =
        subject.type === 'rezics:PackageRelease'
          ? [
              'rezics:releaseOfPackage',
              ...packageTerms
                .map((term) => 'rezics:' + term)
                .filter(
                  (property) =>
                    (property !== 'rezics:recommends' ||
                      options.optional === 'recommended' ||
                      options.optional === 'all') &&
                    (property !== 'rezics:suggests' || options.optional === 'all'),
                ),
            ]
          : [];
      for (const key of ['rezics:includesPackage', 'rezics:includesAsset', 'rezics:hasFile']) {
        if (
          (statements[key]?.length ?? 0) >= 12 ||
          (subject.relationCounts?.[key] ?? 0) > (statements[key]?.length ?? 0)
        )
          properties.push(key);
      }
      for (let offset = 0; offset < properties.length; offset += 4) {
        await Promise.all(
          properties.slice(offset, offset + 4).map(async (property) => {
            if (!spend()) {
              incomplete.add(property);
              return;
            }
            const page = await node.relations.get({ ...request, query: { ...query, property, limit: 100 } });
            const body = page.data;
            if (
              page.status !== 200 ||
              !body ||
              !('relations' in body) ||
              body.next ||
              ('partial' in body && body.partial)
            ) {
              incomplete.add(property);
              return;
            }
            const current: CatalogueStatement[] = [];
            for (const { target, summary: related, statement } of body.relations) {
              if (statement.rank === 'deprecated') continue;
              if (
                !target ||
                related?.id !== target ||
                statement.property.id !== property ||
                statement.value.type !== 'value' ||
                statement.value.content !== target ||
                statement.rezics?.release !== subject.release ||
                !visibleStatement(statement)
              ) {
                incomplete.add(property);
                continue;
              }
              current.push(statement);
            }
            const actual = new Set(current.map((s) => s.id));
            if (statements[property]?.some((row) => !actual.has(row.id))) incomplete.add(property);
            statements[property] = current;
          }),
        );
      }
      const record: CatalogueRecord = {
        id,
        type: subject.type,
        context: subject.context,
        release: subject.release,
        revision: subject.revision,
        label: (
          summary?.label?.value ||
          subject.labels[language] ||
          subject.labels.en ||
          Object.values(subject.labels)[0] ||
          id
        ).slice(0, 256),
        statements,
        incomplete: [...incomplete],
      };
      return record;
    },
    async incoming(id, term) {
      if (!subjectIdPattern.test(id) || !spend()) return { ids: [], partial: true };
      const property = 'rezics:' + term;
      const { status, data } = await client
        .subjects({ id })
        .links.get({ ...request, query: { ...query, property, limit: catalogueLimits.pool } });
      if (status !== 200 || !data || !('links' in data)) return { ids: [], partial: true };
      const ids: string[] = [];
      let partial = !!data.next || !!data.partial;
      for (const { subject, summary, statement, assertion } of data.links) {
        if (
          !assertion ||
          assertion.id !== statement ||
          summary?.id !== subject ||
          assertion.property.id !== property ||
          !visibleStatement(assertion) ||
          assertion.value.type !== 'value' ||
          assertion.value.content !== id
        ) {
          partial = true;
          continue;
        }
        if (term !== 'versionOfAsset' && summary.type !== 'rezics:PackageRelease') continue;
        ids.push(subject);
      }
      return { ids, partial };
    },
  };
}
