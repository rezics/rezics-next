import { readAssetFacets, readAssetMatch } from './asset-list-admission';
import type { SubjectSummary } from '../../media/summary';
import {
  isAssetList,
  parsePublicPageFilter,
  typeListFilter,
  typeListGeoMatch,
  typeListSearchOptions,
  type TypeListGeoMatch,
  type AssetFacets,
  type AssetMatch,
} from '@rezics/composition';
import { readGameGenreFilter } from '@rezics/filter';
import { isRecord } from './reading-values';
import { listSummaryForId, nativeId, nativeLabels, nativeType, positiveInteger } from './list-summary-admission';
import { catalogueRowContext, type CatalogueRowContext } from './catalogue-list-context/model';

export type NativeTypeListPage = {
  subjects: {
    id: string;
    type: string;
    labels: Record<string, string>;
    summary: SubjectSummary;
    catalogue: CatalogueRowContext;
    geo?: TypeListGeoMatch;
    asset?: AssetMatch;
  }[];
  next: string | null;
  assetFacets?: AssetFacets;
};

export function nativeSummary(value: unknown, id: string, type: string): value is Exclude<SubjectSummary, null> {
  return isRecord(value) && value.type === type && listSummaryForId(value, id);
}

function configuredTypes(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8 || !value.every(nativeType)) return undefined;
  const unique = new Set(value);
  return unique.size === value.length ? value : undefined;
}

function plannedTypes(filter: unknown): string[] | undefined {
  if (!isRecord(filter)) return undefined;
  // TypeList planning places its configured restriction first, then intersects any authored public filter.
  const first = Array.isArray(filter.and) ? filter.and[0] : filter;
  if (!isRecord(first) || !isRecord(first.type)) return undefined;
  return configuredTypes(first.type.in);
}

function sameTypes(left: readonly string[], right: readonly string[]): boolean {
  const rightSet = new Set(right);
  return left.length === right.length && left.every((type) => rightSet.has(type));
}

function plannedSearch(read: unknown, configuration: Record<string, unknown>) {
  if (!isRecord(read) || read.kind !== 'search' || !isRecord(read.body)) return;
  const types = configuredTypes(configuration.types);
  const selectedTypes = plannedTypes(read.body.filter);
  const sort = configuration.sort;
  const limit = configuration.limit;
  const paged = configuration.paged;
  if (
    !types ||
    !selectedTypes ||
    !sameTypes(types, selectedTypes) ||
    (paged !== undefined && typeof paged !== 'boolean') ||
    !positiveInteger(limit) ||
    limit > 24
  )
    return;
  try {
    // A Game row alone cannot prove which genre list produced it. Require the same exact
    // selector the server planned, including on subsequent windows of a release list.
    if (configuration.filter !== undefined || (isRecord(read.body.filter) && 'and' in read.body.filter)) {
      const genre = readGameGenreFilter(typeListFilter(types, configuration.filter));
      if (readGameGenreFilter(parsePublicPageFilter(read.body.filter)) !== genre) return;
    }
    const requested = typeListSearchOptions(read.body.sort, read.body.geo);
    const configured = typeListSearchOptions(sort, configuration.geo);
    if (JSON.stringify(requested) !== JSON.stringify(configured)) return;
  } catch {
    return;
  }
  const expectedLimit = paged === true ? Math.min(12, limit) : limit;
  if (read.body.limit !== expectedLimit) return;
  return { limit: expectedLimit, types: new Set(types), geographic: configuration.geo !== undefined };
}

/** Admit a complete native Search page only when its descriptor and every row match this TypeList. */
export function nativeTypeListPage(
  read: unknown,
  body: unknown,
  configuration: Record<string, unknown>,
): NativeTypeListPage | undefined {
  const plan = plannedSearch(read, configuration);
  if (!plan) return undefined;
  const limit = plan.limit;
  if (
    limit === undefined ||
    !isRecord(body) ||
    !Array.isArray(body.subjects) ||
    body.subjects.length > limit ||
    !(body.next === null || (typeof body.next === 'string' && body.next.trim().length > 0))
  )
    return undefined;

  const list = { type: 'TypeList', props: configuration };
  const discovery = isAssetList(list) ? list.props.discovery : undefined;
  if (configuration.discovery !== undefined && !discovery) return;
  const assetFacets = discovery ? readAssetFacets(body.assetFacets) : undefined;
  if (
    discovery &&
    (!assetFacets ||
      (assetFacets.total !== undefined && assetFacets.total < body.subjects.length) ||
      assetFacets.categories.some(({ id }) => !discovery.categories.some((choice) => choice.id === id)))
  )
    return;
  const seen = new Set<string>();
  const subjects: NativeTypeListPage['subjects'] = [];
  for (const row of body.subjects) {
    if (
      !isRecord(row) ||
      !nativeId(row.id) ||
      !nativeType(row.type) ||
      !plan.types.has(row.type) ||
      !nativeLabels(row.labels) ||
      !Object.hasOwn(row, 'summary') ||
      !(row.summary === null || nativeSummary(row.summary, row.id, row.type))
    )
      return undefined;
    const geo = plan.geographic ? typeListGeoMatch(row.geo) : undefined;
    if (plan.geographic && !geo) return;
    const asset = discovery ? readAssetMatch(row.asset) : undefined;
    if (discovery && (!asset || row.type !== 'rezics:CreativeAsset' || !row.summary || asset.version?.id === row.id))
      return;
    const identity = row.id.toLowerCase();
    if (seen.has(identity)) continue;
    seen.add(identity);
    subjects.push({
      id: row.id,
      type: row.type,
      labels: row.labels,
      summary: row.summary,
      ...(geo ? { geo } : {}),
      ...(asset ? { asset } : {}),
      catalogue: catalogueRowContext({
        id: row.id,
        facts: row.facts,
        listPresentation: row.listPresentation,
        catalogueContext: row.catalogueContext,
      }),
    });
  }
  return { subjects, next: body.next, ...(assetFacets ? { assetFacets } : {}) };
}
