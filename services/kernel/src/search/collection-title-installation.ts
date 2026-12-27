import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import canonicalize from 'canonicalize';
import subjects from '../../db/search/indices/subjects.json';
import { MAX_NAME_SORT_CHARACTERS } from './document.ts';
import { ANALYSIS_ICU_PLUGIN, ENGINE_ANALYSIS_LIMITS, NAME_KEY_NORMALIZER } from './engine-analysis.ts';
import { SUBJECT_SORT_FORMAT, subjectAlias, subjectIndexName } from './indices.ts';
import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';

// Keep in step with db/search/opensearch/Dockerfile. The base digest does not
// attest a running container. Deployment must pin the complete plugin image.
const engine = '3.10.1';
const base = 'sha256:02358b2be62b268a404a54581184d027ac0dfa8f875be15fe4c4fa3f8884f464';
const analysis = subjects.settings.analysis;
const nameSort = subjects.mappings.properties.name_sort;
const normalizer = analysis.normalizer[NAME_KEY_NORMALIZER];
type Release = { head: number; digest: string };

function unavailable(): never {
  throw new SearchUnavailableError('Collection title installation is unavailable');
}

function digest(values: readonly unknown[]) {
  return createHash('sha256').update(canonicalize(values) ?? unavailable()).digest('hex');
}

/** Version the meaning independently of the physical allocation. Rotate for
 * any change to the worker, ICU data, selection, proof or encoding rules. */
export function collectionTitleFormat(prefix: string, release: Release): string {
  const { head, digest: body } = release;
  if (!Number.isSafeInteger(head) || head < 1 || typeof body !== 'string' || !body) unavailable();
  return digest([
    'collection-title-v2',
    subjectAlias(prefix),
    head,
    body,
    'first-language/utf16-limit/s-utf8-z/collection-title-input-v2',
    engine,
    base,
    ANALYSIS_ICU_PLUGIN,
    SUBJECT_SORT_FORMAT,
    MAX_NAME_SORT_CHARACTERS,
    nameSort,
    NAME_KEY_NORMALIZER,
    normalizer,
    analysis.char_filter,
  ]);
}

export function collectionTitleInstallation(
  prefix: string,
  physical: { generation: number; indexUuid: string },
  release: Release,
): string {
  const { generation, indexUuid } = physical;
  if (typeof indexUuid !== 'string' || !indexUuid) unavailable();
  return digest([
    'collection-title-installation-v2',
    collectionTitleFormat(prefix, release),
    subjectIndexName(prefix, generation),
    indexUuid,
  ]);
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

async function observe(search: OpenSearch, path: string, fields: string) {
  const { status, body } = await search.request('GET', path, undefined, {
    query: { filter_path: fields + ',error,status' },
    maxResponseBytes: 64 * 1024,
  });
  if (status !== 200 || !record(body) || 'error' in body) unavailable();
  return body;
}

/** Read complete definitions of the two installed components. A projection of
 * their required fields alone could hide an additional filter or Unicode set. */
export async function observeTitleAnalyzer(search: OpenSearch, index: string, indexUuid: string) {
  const settings = '*.settings.index.';
  const body = await observe(
    search,
    '/' + index,
    [
      settings + 'uuid',
      settings + 'analysis.normalizer.' + NAME_KEY_NORMALIZER,
      settings + 'analysis.char_filter',
      '*.mappings.properties.name_sort',
    ].join(','),
  );
  const entry = body[index];
  if (Object.keys(body).length !== 1 || !record(entry) || !record(entry.settings) || !record(entry.mappings))
    unavailable();
  const installed = entry.settings.index;
  const properties = entry.mappings.properties;
  if (
    !record(installed) ||
    installed.uuid !== indexUuid ||
    !record(installed.analysis) ||
    !record(installed.analysis.normalizer) ||
    !isDeepStrictEqual(installed.analysis.normalizer[NAME_KEY_NORMALIZER], normalizer) ||
    !isDeepStrictEqual(installed.analysis.char_filter, analysis.char_filter) ||
    !record(properties) ||
    !isDeepStrictEqual(properties.name_sort, nameSort)
  )
    unavailable();

  // A single answering coordinator or a flat list of plugin names cannot
  // establish that every node running _analyze has the same plugin.
  const { _nodes, nodes } = await observe(
    search,
    '/_nodes/plugins',
    '_nodes,nodes.*.version,nodes.*.build_hash,nodes.*.plugins.name,nodes.*.plugins.version',
  );
  if (!record(_nodes) || !record(nodes)) unavailable();
  const ids = Object.keys(nodes).sort();
  if (!ids.length || _nodes.total !== ids.length || _nodes.successful !== ids.length || _nodes.failed !== 0)
    unavailable();
  let build: string | undefined;
  let plugins = 0;
  for (const id of ids) {
    const node = nodes[id];
    if (
      !id ||
      !record(node) ||
      node.version !== engine ||
      typeof node.build_hash !== 'string' ||
      !node.build_hash ||
      (build !== undefined && build !== node.build_hash) ||
      !Array.isArray(node.plugins)
    )
      unavailable();
    build = node.build_hash;
    plugins += node.plugins.length;
    if (plugins > ENGINE_ANALYSIS_LIMITS.plugins) unavailable();
    let found = false;
    for (const plugin of node.plugins) {
      if (!record(plugin) || typeof plugin.name !== 'string') unavailable();
      if (plugin.name !== ANALYSIS_ICU_PLUGIN) continue;
      if (found || plugin.version !== engine) unavailable();
      found = true;
    }
    if (!found) unavailable();
  }
  return digest([build, ids]);
}
