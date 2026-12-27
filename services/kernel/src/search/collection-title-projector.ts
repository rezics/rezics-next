import type { Pool } from 'pg';
import type { CollectionTitleProjector } from '../library/contract/index.ts';
import {
  CollectionTitlePointMissing,
  readCollectionTitlePoints,
  requireCollectionTitleRead,
} from '../semantic/collection-title-points.ts';
import { boundedActiveRelease } from '../semantic/definition-release-read.ts';
import { prepareBoundedSortKeys } from './bounded-sort-keys.ts';
import {
  collectionTitleFormat,
  collectionTitleInstallation,
  observeTitleAnalyzer,
} from './collection-title-installation.ts';
import { collectionTitleKey } from './collection-title-key.ts';
import { readSubjectSortAllocation, subjectGenerations, subjectIndexName } from './indices.ts';
import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import { searchBeforeDeadline } from './public-runtime.ts';

export { collectionTitleFormat, collectionTitleInstallation };
export { verifyCollectionTitleKey } from './collection-title-key.ts';

const unavailable = () => new SearchUnavailableError('Collection title order is unavailable');

/** Only the worker needs a live analyzer to publish a title order. No connection
 * may span external analysis or confirmation. */
export async function openTitleProjector(input: {
  pool: Pool;
  search: OpenSearch;
  prefix: string;
  deadline: number;
}): Promise<CollectionTitleProjector> {
  const { pool, prefix, deadline } = input;
  const search = searchBeforeDeadline(input.search, { deadline });
  async function observe() {
    requireCollectionTitleRead(pool, deadline);
    const release = await boundedActiveRelease(pool, deadline, unavailable);
    if (!release) throw unavailable();
    requireCollectionTitleRead(pool, deadline);
    const { active } = await subjectGenerations(search, prefix);
    if (active === null) throw unavailable();
    const index = subjectIndexName(prefix, active);
    const indexUuid = await readSubjectSortAllocation(search, prefix, active);
    const nodes = await observeTitleAnalyzer(search, index, indexUuid);
    requireCollectionTitleRead(pool, deadline);
    return {
      index,
      nodes,
      format: collectionTitleFormat(prefix, release),
      installation: collectionTitleInstallation(prefix, { generation: active, indexUuid }, release),
    };
  }
  const { index, nodes, format, installation } = await observe();
  return {
    format,
    installation,
    async keys(build, terminals) {
      if (terminals.length > 100) throw unavailable();
      const ids = [...terminals];
      const labels = await readCollectionTitlePoints(pool, ids, deadline).catch((error: unknown) => {
        if (error instanceof CollectionTitlePointMissing) return null;
        throw error;
      });
      if (!labels) return 'withdrawn' as const;
      const actions = labels.map((label) => ({
        op: 'index' as const,
        document: { name_sort: label.kind === 'visible' ? label.title : null },
      }));
      const prepared = await prepareBoundedSortKeys(search, index, actions);
      requireCollectionTitleRead(pool, deadline);
      if (prepared.length !== ids.length) throw unavailable();
      return prepared.map(({ document }, i) =>
        collectionTitleKey(format, build, ids[i]!, labels[i]!, document.name_sort),
      );
    },
    async confirm() {
      const current = await observe();
      if (current.installation !== installation || current.nodes !== nodes) throw unavailable();
    },
  };
}
