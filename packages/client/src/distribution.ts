import type { KernelClient } from './index.ts';
import {
  catalogueLimits,
  packageTerms,
  visibleStatement,
  type CatalogueSource,
  type CatalogueRecord,
  type CatalogueStatement,
} from '@rezics/distribution/catalogue';

// Both Web and Launcher query the owner's Everything Collection with this native Type filter.
export const assetShelfTypes = [
  'rezics:CreativeAsset',
  'rezics:AssetVersion',
  'rezics:Package',
  'rezics:PackageRelease',
] as const;
export type AssetShelfType = (typeof assetShelfTypes)[number];

export function isAssetShelf(type: string | undefined): type is AssetShelfType {
  return assetShelfTypes.some((key) => type === key);
}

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
    async get(id, purpose) {
      if (!subjectIdPattern.test(id) || !spend()) return;
      const node = client.subjects({ id });
      const read = () =>
        node.get({ ...request, query: { ...query, includeDocuments: false, includeViewerActions: false } });
      const { status, data } = await read();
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
      // An empty or short Subject preview can have undisclosed positions. Keep the visit budget for
      // constraints while solving, then read the contents of the actual selection on manifest review.
      const properties =
        purpose !== 'manifest' && purpose !== 'files' && subject.type === 'rezics:PackageRelease'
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
      const bundle = subject.type === 'rezics:Package' || subject.type === 'rezics:PackageRelease';
      const asset = subject.type === 'rezics:CreativeAsset' || subject.type === 'rezics:AssetVersion';
      const contents = [
        ...(bundle && purpose !== 'files' ? ['rezics:includesPackage', 'rezics:includesAsset'] : []),
        ...((bundle || asset) && purpose !== 'files' ? ['rezics:distributedOn'] : []),
        // Direct file inspection also accepts other holders such as Software releases.
        ...(subject.type === 'schema:MediaObject' ? [] : ['rezics:hasFile']),
      ];
      for (const property of contents) {
        if (purpose === 'solve') incomplete.add(property);
        else properties.push(property);
      }
      for (let offset = 0; offset < properties.length; offset += 4) {
        await Promise.all(
          properties.slice(offset, offset + 4).map(async (property) => {
            const current: CatalogueStatement[] = [];
            let cursor: string | undefined;
            let limit = 100;
            const visited = new Set<string>();
            do {
              if (!spend()) {
                incomplete.add(property);
                break;
              }
              const page = await node.relations.get({
                ...request,
                query: { ...query, property, limit, ...(cursor && { cursor }) },
              });
              const body = page.data;
              if (
                page.status !== 200 ||
                !body ||
                !('relations' in body) ||
                !Array.isArray(body.relations) ||
                body.relations.length > limit ||
                ('partial' in body && body.partial)
              ) {
                incomplete.add(property);
                break;
              }
              if (body.freshness?.caught_up === false) incomplete.add(property);
              limit -= body.relations.length;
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
              if (body.next === null) break;
              if (
                typeof body.next !== 'string' ||
                !body.next ||
                body.next.length > 4096 ||
                visited.has(body.next) ||
                !limit
              ) {
                incomplete.add(property);
                break;
              }
              cursor = body.next;
              visited.add(cursor);
            } while (cursor);
            const actual = new Set(current.map((s) => s.id));
            if (actual.size !== current.length || statements[property]?.some((row) => !actual.has(row.id)))
              incomplete.add(property);
            statements[property] = current;
          }),
        );
      }
      // File relation pages have no holder revision. Recheck the selection before attributing members.
      if (purpose === 'files' && properties.length) {
        if (!spend()) return;
        const closing = await read();
        if (closing.status !== 200 || !closing.data || !('subject' in closing.data)) return;
        const current = closing.data.subject;
        if (
          current.id !== id ||
          current.context !== subject.context ||
          current.release !== subject.release ||
          current.revision !== subject.revision ||
          current.type !== subject.type
        )
          return;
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
      let partial = !!data.next || !!data.partial || data.freshness?.caught_up === false;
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
