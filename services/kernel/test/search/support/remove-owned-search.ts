import type { Pool } from 'pg';
import { discoveryIndexName, subjectGenerations, subjectIndexName } from '../../../src/search/indices.ts';
import { createOpenSearch, OpenSearchError, type OpenSearch } from '../../../src/search/opensearch.ts';
import {
  SEARCH_TEMPLATE,
  SUGGEST_TEMPLATE,
  FACET_TEMPLATE,
  HIT_TEMPLATE,
  SCOPE_HIT_TEMPLATE,
  EVIDENCE_SEARCH_TEMPLATE,
  EVIDENCE_HIT_TEMPLATE,
} from '../../../src/search/query-templates.ts';

async function remove(search: OpenSearch, path: string) {
  try {
    await search.request('DELETE', path);
  } catch (error) {
    // A worker may have stopped before installing all scripts and generations.
    if (!(error instanceof OpenSearchError && error.status === 404)) throw error;
  }
}

export const installationNames = [
  SEARCH_TEMPLATE,
  HIT_TEMPLATE,
  EVIDENCE_SEARCH_TEMPLATE,
  EVIDENCE_HIT_TEMPLATE,
  SCOPE_HIT_TEMPLATE,
  SUGGEST_TEMPLATE,
  'subjects-suggest-v2',
  FACET_TEMPLATE,
];

export async function removeOwnedTemplates(search: OpenSearch, prefix: string) {
  for (const template of installationNames) await remove(search, `/_scripts/${prefix}${template}`);
}

/** Only after the worker joined. Use this fixture's physical generations, never a wildcard. */
export async function removeOwnedWorkerSearch(url: string, pool: Pool, prefix: string) {
  const search = createOpenSearch(url);
  const { generations } = await subjectGenerations(search, prefix);
  for (const generation of generations) await remove(search, '/' + subjectIndexName(prefix, generation));
  const { rows } = await pool.query<{ generation: string }>(
    'SELECT generation::text FROM search.discovery_generation WHERE partition_no=0 AND prefix=$1',
    [prefix],
  );
  for (const { generation } of rows) await remove(search, '/' + discoveryIndexName(prefix, Number(generation)));
  await removeOwnedTemplates(search, prefix);
}
