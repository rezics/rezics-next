import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import subjects from '../../db/search/indices/subjects.json';
import type { CollectionTitleProjector } from '../library/contract/index.ts';
import {
  CollectionTitlePointMissing,
  readCollectionTitlePoints,
  requireCollectionTitleRead,
} from '../semantic/collection-title-points.ts';
import { boundedActiveRelease } from '../semantic/definition-release-read.ts';
import { prepareBoundedSortKeys } from './bounded-sort-keys.ts';
import { MAX_NAME_SORT_CHARACTERS } from './document.ts';
import { NAME_KEY_NORMALIZER } from './engine-analysis.ts';
import {
  readSubjectIndexUuid,
  readSubjectSortFormat,
  SUBJECT_SORT_FORMAT,
  subjectGenerations,
  subjectIndexName,
} from './indices.ts';
import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import { searchBeforeDeadline } from './public-runtime.ts';
import { scopeOrderedNameKey } from './scope-ordered.ts';

const unavailable = () => new SearchUnavailableError('Collection title order is unavailable');

/** This version fixes first-label choice and the s/z byte encoding. Any
 * analyzer replacement must also rotate the physical allocation or version. */
export function collectionTitleFormat(
  prefix: string,
  physical: { generation: number; indexUuid: string },
  release: { head: number; digest: string },
): string {
  const { generation, indexUuid } = physical;
  const { head, digest } = release;
  if (!Number.isSafeInteger(head) || head < 1 || !digest || !indexUuid) throw unavailable();
  const analysis = subjects.settings.analysis;
  const inputs = [
    'collection-title-v1',
    subjectIndexName(prefix, generation),
    indexUuid,
    head,
    digest,
    SUBJECT_SORT_FORMAT,
    MAX_NAME_SORT_CHARACTERS,
    NAME_KEY_NORMALIZER,
    analysis.normalizer[NAME_KEY_NORMALIZER],
    analysis.char_filter,
  ];
  return createHash('sha256').update(JSON.stringify(inputs)).digest('hex');
}

/** Observe the same live Subjects alias, sort capability and release as the
 * Collection reader. No connection may span external analysis or confirmation. */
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
    const { active } = await subjectGenerations(search, prefix);
    if (active === null || (await readSubjectSortFormat(search, prefix, active)) !== SUBJECT_SORT_FORMAT)
      throw unavailable();
    const indexUuid = await readSubjectIndexUuid(search, prefix, active);
    requireCollectionTitleRead(pool, deadline);
    return {
      index: subjectIndexName(prefix, active),
      format: collectionTitleFormat(prefix, { generation: active, indexUuid }, release),
    };
  }
  const { index, format } = await observe();
  return {
    format,
    async keys(terminals) {
      const labels = await readCollectionTitlePoints(pool, terminals, deadline).catch((error: unknown) => {
        if (error instanceof CollectionTitlePointMissing) return null;
        throw error;
      });
      if (!labels) return 'withdrawn' as const;
      const actions = labels.map((name_sort) => ({ op: 'index' as const, document: { name_sort } }));
      const prepared = await prepareBoundedSortKeys(search, index, actions);
      requireCollectionTitleRead(pool, deadline);
      return prepared.map(({ document }) => scopeOrderedNameKey(document.name_sort));
    },
    async confirm() {
      if ((await observe()).format !== format) throw unavailable();
    },
  };
}
