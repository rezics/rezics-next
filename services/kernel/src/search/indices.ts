import { matchAtomIndexFormat } from './match-atoms.ts';
import discovery from '../../db/search/indices/discovery.json';
import subjects from '../../db/search/indices/subjects.json';
import { isDeepStrictEqual } from 'node:util';
import {
  INDEX_UUID_QUERY,
  OpenSearchError,
  SearchUnavailableError,
  type OpenSearch,
  type SearchRequestWork,
} from './opensearch.ts';
import {
  DISCOVERY_FORMAT_MAPPING_FIELDS,
  discoveryIndexDefinition as nativeDiscoveryDefinition,
  hasDiscoveryDocumentFormat,
} from './discovery-documents.ts';
import {
  CALENDAR_INDEX_FORMAT,
  LEGACY_CALENDAR_INDEX_FORMAT,
  calendarIndexDefinition,
  readCalendarIndexFormat,
} from './release-search-calendar.ts';
import { creditSearchIndexDefinition, hasCreditIndexFormat } from './credit-search-mapping.ts';
import { MAX_SUBJECT_GENERATIONS } from './generation-limit.ts';
import { treeByteLength } from './public-filter-codec.ts';

const PREFIX_PATTERN = /^[a-z0-9][a-z0-9-]{0,47}$/;

export const SUBJECT_SORT_FORMAT = 1;
export { MAX_SUBJECT_GENERATIONS };

type SubjectIndexDefinition = Record<string, unknown>;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export const BOOK_RANK_ANALYSIS_FIELDS =
  '*.settings.index.analysis,*.mappings.properties.**.copy_to,*.mappings.properties.search_text';

export function hasBookRankAnalysis(settings: Record<string, unknown>, input: unknown) {
  if (!isDeepStrictEqual(settings.analysis, discovery.settings.analysis)) return false;
  const analyzer = discovery.mappings.properties.search_text.analyzer;
  const copied = (field: unknown) =>
    record(field) &&
    (field.copy_to === 'search_text' ||
      (Array.isArray(field.copy_to) && field.copy_to.length === 1 && field.copy_to[0] === 'search_text'));
  if (!record(input) || !record(input.properties)) return false;
  const { names, descriptions, search_text } = input.properties;
  if (!copied(names) || !copied(descriptions)) return false;
  if (
    !record(search_text) ||
    search_text.type !== 'text' ||
    search_text.analyzer !== analyzer ||
    (search_text.search_analyzer ?? analyzer) !== analyzer
  )
    return false;
  // No other field (including a multi-field or nested field) can supply a missing token.
  function complete(value: unknown): boolean {
    if (!record(value)) return true;
    if (value !== names && value !== descriptions && 'copy_to' in value) {
      const copy = value.copy_to;
      if (!(Array.isArray(copy) ? copy : [copy]).every((to) => typeof to === 'string' && to !== 'search_text'))
        return false;
    }
    return Object.values(value).every(complete);
  }
  return complete(input.properties);
}

let definition: SubjectIndexDefinition | undefined;

function validatePrefix(prefix: string): void {
  if (!PREFIX_PATTERN.test(prefix)) throw new RangeError('Invalid subject index prefix');
}

function validateGeneration(generation: number): void {
  if (!Number.isSafeInteger(generation) || generation <= 0) throw new RangeError('Invalid subject index generation');
}

/** A write is never retried: only a fresh bounded native observation can resolve its effect. */
export async function observedWrite(
  write: () => Promise<unknown>,
  observe: () => Promise<boolean>,
  message: string,
): Promise<void> {
  let failure: unknown;
  try {
    const response = await write();
    if (
      !record(response) ||
      response.status !== 200 ||
      !record(response.body) ||
      response.body.acknowledged !== true ||
      Object.hasOwn(response.body, 'error')
    )
      failure = new SearchUnavailableError(message);
  } catch (error) {
    failure = error;
  }
  try {
    if (await observe()) return;
  } catch (error) {
    failure = error;
  }
  throw new SearchUnavailableError(message, { cause: failure });
}

export function subjectIndexName(prefix: string, generation: number): string {
  validatePrefix(prefix);
  validateGeneration(generation);
  return `${prefix}subjects-g${generation}`;
}

export function subjectAlias(prefix: string): string {
  validatePrefix(prefix);
  return `${prefix}subjects`;
}

export function subjectIndexDefinition(): SubjectIndexDefinition {
  return (definition ??= creditSearchIndexDefinition(calendarIndexDefinition(subjects)));
}

export async function createSubjectIndex(
  search: OpenSearch,
  prefix: string,
  generation: number,
  signal?: AbortSignal,
  primaryShards?: number,
): Promise<void> {
  const definition = subjectIndexDefinition();
  if (primaryShards === undefined) return createIndex(search, prefix, generation, definition, signal);
  const settings = definition.settings;
  if (!record(settings)) throw new TypeError('Subject index settings are unavailable');
  return createIndex(
    search,
    prefix,
    generation,
    { ...definition, settings: { ...settings, number_of_shards: primaryShards } },
    signal,
  );
}

/** Allocation only; source exhaustion, replay, exact-key reconciliation and custody precede activation. */
export async function createDiscoveryIndex(
  search: OpenSearch,
  prefix: string,
  generation: number,
  incarnation?: string,
  provisionBookRank = false,
  birthAttempt?: string,
  primaryShards?: number,
): Promise<void> {
  const index = discoveryIndexName(prefix, generation);
  const definition = nativeDiscoveryDefinition();
  if (provisionBookRank && (primaryShards ?? 1) !== 1)
    throw new RangeError('Book rank receiver requires one primary shard');
  if (primaryShards !== undefined) definition.settings.number_of_shards = primaryShards;
  if (provisionBookRank) definition.settings['index.search.concurrent_segment_search.mode'] = 'none';
  const response = await search.request<{ acknowledged?: boolean }>('PUT', `/${index}`, {
    ...definition,
    mappings: {
      ...definition.mappings,
      _meta: { ...definition.mappings._meta, incarnation, ...(birthAttempt && { book_rank_birth: birthAttempt }) },
    },
    aliases: { [`${index}-write`]: { is_write_index: true } },
  });
  if (response.body.acknowledged !== true)
    throw new SearchUnavailableError('Discovery allocation was not acknowledged');
}

/** Observe the final allocation setting on an exact physical index. */
export async function readIndexPrimaryShards(search: OpenSearch, index: string): Promise<number> {
  const { status, body } = await search.request<
    Record<string, { settings?: { index?: { number_of_shards?: string | number } } }>
  >('GET', `/${index}/_settings`, undefined, { query: { filter_path: '*.settings.index.number_of_shards' } });
  const raw = body?.[index]?.settings?.index?.number_of_shards;
  if (status !== 200 || !body || Object.keys(body).length !== 1)
    throw new SearchUnavailableError('Search primary shard count is unavailable');
  return primaryShardCount(raw);
}

function primaryShardCount(raw: unknown) {
  const count = typeof raw === 'string' && /^[1-9][0-9]*$/.test(raw) ? Number(raw) : raw;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1)
    throw new SearchUnavailableError('Search primary shard count is unavailable');
  return count;
}

/** Admit the canonical physical mapping; callers bind its persisted UUID separately. */
export async function requireDiscoveryIndexFormat(search: OpenSearch, index: string): Promise<void> {
  const response = await search.request('GET', `/${index}/_mapping`);
  const body = response.body;
  const entry = record(body) ? body[index] : undefined;
  const mappings = record(entry) ? entry.mappings : undefined;
  const valid = hasDiscoveryDocumentFormat(mappings);
  if (response.status !== 200 || !record(body) || Object.keys(body).length !== 1 || !valid)
    throw new SearchUnavailableError('Discovery physical mapping is not canonical');
}

export function discoveryIndexName(prefix: string, generation: number): string {
  validatePrefix(prefix);
  validateGeneration(generation);
  return `${prefix}discovery-g${generation}`;
}

export function discoveryAlias(prefix: string): string {
  validatePrefix(prefix);
  return `${prefix}discovery`;
}

export async function discoveryIndexUuid(search: OpenSearch, index: string, work?: SearchRequestWork): Promise<string> {
  const response = await search.request<unknown>('GET', `/${index}/_settings`, undefined, {
    query: INDEX_UUID_QUERY,
    ...(work && { work }),
  });
  const entry = record(response.body) ? response.body[index] : undefined;
  const settings = record(entry) ? entry.settings : undefined;
  const native = record(settings) ? settings.index : undefined;
  if (response.status !== 200 || !record(native) || typeof native.uuid !== 'string' || !native.uuid)
    throw new SearchUnavailableError('Discovery physical incarnation is missing');
  return native.uuid;
}

export type DiscoveryPhysicalIdentity = Readonly<{
  uuid: string;
  incarnation: string | null;
  calendarFormat: number | null;
  searchTextMapping?: unknown;
  oneServingCopy?: true;
  bookRankBirth?: string;
}>;

/** Read both native identity components from one physical index observation. */
async function readPhysicalSearchIdentity(
  search: OpenSearch,
  index: string,
  alias?: string,
  options?: {
    work?: SearchRequestWork;
    timeoutMs?: number;
    observeResponse?(body: unknown): void;
    lexical?: boolean;
    requireDiscoveryFormat?: true;
    strictAlias?: true;
    servingCopies?: true;
    bookRankBirth?: true;
    bookRankAnalysis?: true;
  },
): Promise<DiscoveryPhysicalIdentity | null> {
  let response: { status: number; body: unknown };
  try {
    // The alias, its sole physical target and both identity witnesses are observed together.
    const identity =
      '*.settings.index.uuid,*.mappings._meta.incarnation,*.mappings._meta.calendar_range_format,error,status';
    const identityFields = options?.requireDiscoveryFormat
      ? `*.settings.index.uuid,${DISCOVERY_FORMAT_MAPPING_FIELDS},error,status` +
        (options.lexical ? ',*.mappings.properties.search_text' : '')
      : options?.lexical
        ? identity +
          ',*.mappings.properties.search_text.type,*.mappings.properties.search_text.analyzer,*.mappings.properties.search_text.search_analyzer,*.mappings.properties.search_text.search_quote_analyzer'
        : identity;
    const fields =
      identityFields +
      (options?.servingCopies
        ? ',*.settings.index.number_of_shards,*.settings.index.number_of_replicas,*.settings.index.auto_expand_replicas'
        : '') +
      (options?.bookRankAnalysis ? ',' + BOOK_RANK_ANALYSIS_FIELDS : '') +
      (options?.bookRankBirth ? ',*.mappings._meta.book_rank_birth' : '');
    response = await search.request<unknown>('GET', `/${alias ?? index}`, undefined, {
      query: {
        filter_path: alias ? `*.aliases.${alias},${fields}` : fields,
        ...(options?.strictAlias && { expand_wildcards: 'all', ignore_unavailable: false, allow_no_indices: false }),
      },
      ...(options?.work && { work: options.work }),
      ...(options?.timeoutMs !== undefined && { timeoutMs: options.timeoutMs }),
    });
  } catch (error) {
    if (error instanceof OpenSearchError && error.status === 404) return null;
    throw error;
  }
  const { body } = response;
  options?.observeResponse?.(body);
  if (response.status === 404) return null;
  const entry = record(body) ? body[index] : undefined;
  if (response.status !== 200 || !record(body))
    throw new SearchUnavailableError('Discovery physical identity is unavailable');
  if (
    alias &&
    (Object.keys(body).length !== 1 || !record(entry) || !record(entry.aliases) || !Object.hasOwn(entry.aliases, alias))
  )
    return null;
  if (Object.keys(body).length !== 1 || !record(entry))
    throw new SearchUnavailableError('Discovery physical identity is unavailable');
  const settings = record(entry.settings) ? entry.settings.index : undefined;
  const mapping = record(entry.mappings) ? entry.mappings._meta : undefined;
  if (!record(settings) || typeof settings.uuid !== 'string' || !settings.uuid)
    throw new SearchUnavailableError('Discovery physical identity is malformed');
  if (options?.requireDiscoveryFormat && !hasDiscoveryDocumentFormat(entry.mappings)) return null;
  if (options?.bookRankAnalysis && !hasBookRankAnalysis(settings, entry.mappings)) return null;
  const properties = record(entry.mappings) ? entry.mappings.properties : undefined;
  return {
    ...(options?.lexical && { searchTextMapping: record(properties) ? properties.search_text : undefined }),
    ...(options?.bookRankBirth &&
      record(mapping) &&
      typeof mapping.book_rank_birth === 'string' && {
        bookRankBirth: mapping.book_rank_birth,
      }),
    ...(options?.servingCopies &&
      (settings.number_of_shards === '1' || settings.number_of_shards === 1) &&
      (settings.number_of_replicas === '0' || settings.number_of_replicas === 0) &&
      (settings.auto_expand_replicas === undefined ||
        settings.auto_expand_replicas === 'false' ||
        settings.auto_expand_replicas === false) && { oneServingCopy: true as const }),
    uuid: settings.uuid,
    incarnation: record(mapping) && typeof mapping.incarnation === 'string' ? mapping.incarnation : null,
    calendarFormat:
      record(mapping) && typeof mapping.calendar_range_format === 'number' ? mapping.calendar_range_format : null,
  };
}

export const readDiscoveryPhysicalIdentity = readPhysicalSearchIdentity;

/** Bind the calendar coordinate version to the same physical observation as the native UUID. */
export async function readCalendarPhysicalIndexUuid(search: OpenSearch, index: string, work?: SearchRequestWork) {
  const physical = await readPhysicalSearchIdentity(search, index, undefined, work ? { work } : undefined);
  if (physical?.calendarFormat !== CALENDAR_INDEX_FORMAT)
    throw new SearchUnavailableError('Search physical calendar coordinates require a rebuilt generation');
  return physical.uuid;
}

type DiscoveryPhysicalTarget = Readonly<{ prefix: string; generation: number; uuid: string; incarnation: string }>;

// The filtered reply includes each target's native UUID even if the alias has no metadata.
// Each serving checkpoint makes its own request, including a fresh one after owner disclosure.
export async function currentDiscoveryAliasMatches(search: OpenSearch, target: DiscoveryPhysicalTarget) {
  const physical = await readDiscoveryPhysicalIdentity(
    search,
    discoveryIndexName(target.prefix, target.generation),
    discoveryAlias(target.prefix),
    { strictAlias: true },
  );
  return matchingDiscoveryIdentity(physical, target, 'current') !== null;
}

export async function discoveryPhysicalTargetMatches(
  search: OpenSearch,
  target: DiscoveryPhysicalTarget,
  mode: 'current' | 'historical' | 'canonical' = 'current',
): Promise<boolean> {
  return (await matchDiscoveryPhysicalTarget(search, target, mode)) !== null;
}

export async function matchDiscoveryPhysicalTarget(
  search: OpenSearch,
  target: DiscoveryPhysicalTarget,
  mode: 'current' | 'historical' | 'canonical' = 'current',
  servingCopies?: true,
): Promise<DiscoveryPhysicalIdentity | null> {
  const physical = await readDiscoveryPhysicalIdentity(
    search,
    discoveryIndexName(target.prefix, target.generation),
    undefined,
    { ...(mode === 'canonical' && { requireDiscoveryFormat: true }), ...(servingCopies && { servingCopies }) },
  );
  return matchingDiscoveryIdentity(physical, target, mode);
}

function matchingDiscoveryIdentity(
  physical: DiscoveryPhysicalIdentity | null,
  target: DiscoveryPhysicalTarget,
  mode: 'current' | 'historical' | 'canonical',
): DiscoveryPhysicalIdentity | null {
  return physical?.uuid === target.uuid &&
    physical.incarnation === target.incarnation &&
    (physical.calendarFormat === CALENDAR_INDEX_FORMAT ||
      (mode === 'historical' && physical.calendarFormat === LEGACY_CALENDAR_INDEX_FORMAT))
    ? physical
    : null;
}

type BookPhysicalRead = Readonly<{ matches: boolean; bytes: number }>;
type BookPhysicalReader = Readonly<{
  deadline: number;
  answer: PromiseWithResolvers<BookPhysicalRead>;
}>;
const bookPhysicalReaders = new WeakMap<OpenSearch, Map<string, BookPhysicalReader[]>>();

/** Each rank or FINAL cohort gets an independent physical observation after its enrollment closes. */
export function observeBookPhysicalTarget(
  search: OpenSearch,
  target: DiscoveryPhysicalTarget,
  phase: 'rank' | 'seal',
  deadline: number,
): Promise<BookPhysicalRead> {
  const index = discoveryIndexName(target.prefix, target.generation);
  const key = JSON.stringify([phase, index, target.uuid, target.incarnation]);
  const waiting = bookPhysicalReaders.get(search) ?? new Map<string, BookPhysicalReader[]>();
  bookPhysicalReaders.set(search, waiting);
  const mode = phase === 'rank' ? 'canonical' : 'current';
  const read = async (until: number): Promise<BookPhysicalRead> => {
    const timeoutMs = until - Date.now();
    if (timeoutMs <= 0) throw new SearchUnavailableError('Book physical observation deadline');
    let bytes = 0;
    const physical = await readPhysicalSearchIdentity(search, index, undefined, {
      ...(mode === 'canonical' && { requireDiscoveryFormat: true }),
      ...(search.bookRankTerms && { bookRankAnalysis: true }),
      timeoutMs,
      observeResponse: (body) => {
        bytes = treeByteLength(body, 'value');
      },
    });
    return { matches: matchingDiscoveryIdentity(physical, target, mode) !== null, bytes };
  };
  const cohort = waiting.get(key) ?? [];
  if (cohort.length >= 16) return read(deadline);
  const answer = Promise.withResolvers<BookPhysicalRead>();
  cohort.push({ deadline, answer });
  if (cohort.length === 1) {
    waiting.set(key, cohort);
    setImmediate(() => {
      waiting.delete(key);
      const now = Date.now();
      const eligible = cohort.filter((member) => {
        if (member.deadline > now) return true;
        member.answer.reject(new SearchUnavailableError('Book physical observation deadline'));
        return false;
      });
      if (!eligible.length) return;
      const until = Math.min(...eligible.map((member) => member.deadline));
      const shared = read(until);
      for (const member of eligible) {
        member.answer.resolve(
          shared.catch((error: unknown) => {
            if (until <= Date.now() && member.deadline > Date.now()) return read(member.deadline);
            throw error;
          }),
        );
      }
    });
  }
  return answer.promise;
}

async function createIndex(
  search: OpenSearch,
  prefix: string,
  generation: number,
  body: SubjectIndexDefinition,
  signal?: AbortSignal,
): Promise<void> {
  const index = subjectIndexName(prefix, generation);
  const before = await readSubjectGenerationInventory(search, prefix, undefined, signal);
  if (before.generations.includes(generation)) return;

  // Allocated atomically with the physical index; never recreate this alias on another incarnation.
  const writeAlias = `${index}-writer-${crypto.randomUUID().replaceAll('-', '')}`;
  let alreadyAllocated = false;
  await observedWrite(
    async () => {
      try {
        return await search.request(
          'PUT',
          `/${index}`,
          {
            ...body,
            aliases: { [writeAlias]: { is_write_index: true } },
          },
          signal ? { signal } : undefined,
        );
      } catch (error) {
        if (error instanceof OpenSearchError && error.type === 'resource_already_exists_exception') {
          alreadyAllocated = true;
          return { status: 200, body: { acknowledged: true } };
        }
        throw error;
      }
    },
    async () => {
      const observed = await readSubjectGenerationInventory(search, prefix, undefined, signal);
      return (
        observed.generations.includes(generation) &&
        (alreadyAllocated || observed.writerAliases.get(generation) === writeAlias)
      );
    },
    'Subject generation allocation could not be established',
  );
}

/** Read the bounded name-sort writer format from one physical generation's native mapping metadata. */
export async function readSubjectSortFormat(
  search: OpenSearch,
  prefix: string,
  generation: number,
): Promise<number | null> {
  return (await readSubjectMapping(search, prefix, generation)).sortFormat;
}

type SubjectMappingObservation = {
  metadata: Record<string, unknown>;
  bookCharacterIndex: boolean;
  eventIndex: boolean;
  sortFormat: number | null;
  calendarFormat: NonNullable<ReturnType<typeof readCalendarIndexFormat>>;
  creditFormat: 1;
  matchAtoms: boolean;
  activatedAt: string | null;
  ratingCompatible: boolean;
  searchTextMapping: unknown;
};

function subjectIndexEntry(response: { status: number; body: unknown }, index: string) {
  if (
    !record(response) ||
    response.status !== 200 ||
    !record(response.body) ||
    Object.keys(response.body).length !== 1 ||
    !record(response.body[index])
  )
    throw new SearchUnavailableError('Subject generation mapping is missing or malformed');
  return response.body[index];
}

export async function readSubjectMapping(
  search: OpenSearch,
  prefix: string,
  generation: number,
  mode: 'current' | 'historical' = 'current',
): Promise<SubjectMappingObservation> {
  const index = subjectIndexName(prefix, generation);
  let response: { status: number; body: unknown };
  try {
    response = await search.request('GET', `/${index}/_mapping`);
  } catch (error) {
    if (error instanceof OpenSearchError)
      throw new SearchUnavailableError('Subject generation mapping is unavailable', { cause: error });
    throw error;
  }

  return decodeSubjectMapping(subjectIndexEntry(response, index).mappings, mode);
}

function decodeSubjectMapping(mappings: unknown, mode: 'current' | 'historical'): SubjectMappingObservation {
  const unavailable = () => new SearchUnavailableError('Subject generation mapping is missing or malformed');
  if (!record(mappings) || !record(mappings.properties)) throw unavailable();
  let metadata: Record<string, unknown> = {};
  if (Object.hasOwn(mappings, '_meta')) {
    if (!record(mappings._meta)) throw unavailable();
    metadata = mappings._meta;
  }

  const matchAtoms = matchAtomIndexFormat(mappings);
  if (matchAtoms === 'invalid') throw new SearchUnavailableError('Subject matched text mapping is inconsistent');
  const calendarFormat = readCalendarIndexFormat(mappings);
  if (
    calendarFormat === null ||
    (mode === 'current' && calendarFormat !== CALENDAR_INDEX_FORMAT) ||
    !hasCreditIndexFormat(mappings)
  )
    throw new SearchUnavailableError('Subject generation requires the canonical calendar and credited-name mapping');

  let sortFormat: number | null = null;
  if (Object.hasOwn(metadata, 'name_sort_format')) {
    const format = metadata.name_sort_format;
    if (typeof format !== 'number' || !Number.isSafeInteger(format) || format < 0) throw unavailable();
    if (format === SUBJECT_SORT_FORMAT) sortFormat = SUBJECT_SORT_FORMAT;
  }

  let activatedAt: string | null = null;
  if (Object.hasOwn(metadata, 'activated_at')) {
    const value = metadata.activated_at;
    if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw unavailable();
    activatedAt = value;
  }

  const properties = mappings.properties as Record<string, unknown>;
  const compatible = (value: unknown, type: string) =>
    record(value) && value.type === type && value.coerce === false && value.doc_values !== false;
  const coverage = properties.relation_facet_overflow;
  const event =
    record(properties.event) &&
    properties.event.enabled !== false &&
    (properties.event.type === undefined || properties.event.type === 'object')
      ? properties.event.properties
      : undefined;
  return {
    metadata,
    eventIndex:
      metadata.event_format === 1 &&
      record(event) &&
      Object.entries(subjects.mappings.properties.event.properties).every(([key, expected]) => {
        const field = event[key];
        return (
          record(field) &&
          field.type === expected.type &&
          field.index !== false &&
          field.doc_values !== false &&
          field.normalizer === undefined &&
          field.ignore_above === undefined &&
          (key !== 'reveal_at' || field.coerce === false)
        );
      }),
    bookCharacterIndex:
      metadata.book_character_format === 1 &&
      record(coverage) &&
      coverage.type === 'keyword' &&
      coverage.index !== false &&
      coverage.normalizer === undefined &&
      coverage.ignore_above === undefined,
    sortFormat,
    calendarFormat,
    creditFormat: 1,
    matchAtoms: matchAtoms === 'attributed',
    activatedAt,
    ratingCompatible:
      compatible(properties.rating_score, 'double') && compatible(properties.rating_prior_epoch, 'long'),
    searchTextMapping: properties.search_text,
  };
}

// Every input to the current sort admission, including optional markers and the
// whole match_atoms definition. A markerless malformed field must not look absent.
const subjectSortAllocationFields = [
  '*.settings.index.uuid',
  '*.mappings._meta.name_sort_format',
  '*.mappings._meta.activated_at',
  '*.mappings._meta.match_atom_format',
  '*.mappings._meta.calendar_range_format',
  '*.mappings._meta.credit_search_format',
  '*.mappings.properties.match_atoms',
  '*.mappings.properties.credited_names.type',
  '*.mappings.properties.credit_search_complete',
  '*.mappings.properties.facts.type',
  ...['year', 'month', 'day', 'time_lower', 'time_upper'].map(
    (field) => '*.mappings.properties.facts.properties.' + field,
  ),
  'error',
  'status',
].join(',');

function currentSortMapping(entry: Record<string, unknown>) {
  const mapping = decodeSubjectMapping(entry.mappings, 'current');
  if (mapping.sortFormat !== SUBJECT_SORT_FORMAT)
    throw new SearchUnavailableError('Subject generation requires the current sort format');
  return mapping;
}

/** One physical observation after independent alias inventory. The Collection
 * supplies its metered transport on both the opening and the closing read. */
export async function readSubjectSortAllocation(
  search: OpenSearch,
  prefix: string,
  generation: number,
): Promise<string> {
  const index = subjectIndexName(prefix, generation);
  let response: { status: number; body: unknown };
  try {
    response = await search.request('GET', `/${index}`, undefined, {
      query: { filter_path: subjectSortAllocationFields },
    });
  } catch (error) {
    if (error instanceof OpenSearchError)
      throw new SearchUnavailableError('Subject generation allocation is unavailable', { cause: error });
    throw error;
  }
  const entry = subjectIndexEntry(response, index);
  currentSortMapping(entry);
  const settings = record(entry.settings) ? entry.settings.index : undefined;
  if (!record(settings) || typeof settings.uuid !== 'string' || !settings.uuid)
    throw new SearchUnavailableError('Subject generation incarnation is missing or malformed');
  return settings.uuid;
}

/** Admit the ordinary Catalogue format and its analyzer on the terminal reader's physical allocation. */
export async function readSubjectTerminalTextMapping(
  search: OpenSearch,
  index: string,
  uuid: string,
  work: SearchRequestWork,
): Promise<unknown> {
  const entry = subjectIndexEntry(
    await search.request('GET', `/${index}`, undefined, {
      query: { filter_path: '*.settings.index.uuid,*.mappings,error,status' },
      work,
    }),
    index,
  );
  const settings = record(entry.settings) ? entry.settings.index : undefined;
  if (!record(settings) || settings.uuid !== uuid)
    throw new SearchUnavailableError('Terminal Subject mapping changed physical allocation');
  return currentSortMapping(entry).searchTextMapping;
}

/** An interrupted rebuild can reuse its checkpoints only for this physical writer format. */
export async function subjectRebuildFormatCurrent(
  search: OpenSearch,
  prefix: string,
  generation: number,
): Promise<boolean> {
  const mapping = await readSubjectMapping(search, prefix, generation, 'historical');
  return (
    mapping.calendarFormat === CALENDAR_INDEX_FORMAT &&
    mapping.sortFormat === SUBJECT_SORT_FORMAT &&
    mapping.matchAtoms &&
    mapping.bookCharacterIndex
  );
}

/** Admit the canonical calendar mapping, independently of population readiness. */
export async function readSubjectCalendarMappingFormat(
  search: OpenSearch,
  prefix: string,
  generation: number,
): Promise<typeof CALENDAR_INDEX_FORMAT> {
  await readSubjectMapping(search, prefix, generation);
  return CALENDAR_INDEX_FORMAT;
}

/** Admit the canonical credited-name mapping on the exact native target. */
export async function readSubjectCreditMappingFormat(
  search: OpenSearch,
  prefix: string,
  generation: number,
): Promise<1 | null> {
  return (await readSubjectMapping(search, prefix, generation)).creditFormat;
}

export async function readSubjectCalendarMappingFormatForIndex(
  search: OpenSearch,
  index: string,
): Promise<typeof CALENDAR_INDEX_FORMAT> {
  const match = /^([a-z0-9][a-z0-9-]{0,47})subjects-g([1-9][0-9]*)$/.exec(index);
  const generation = Number(match?.[2]);
  if (!match || !Number.isSafeInteger(generation))
    throw new SearchUnavailableError('Subject generation name is invalid');
  return readSubjectCalendarMappingFormat(search, match[1]!, generation);
}

/** Credit writes follow the immutable physical target mapping, never the mutable alias. */
export async function readSubjectCreditMappingFormatForIndex(search: OpenSearch, index: string): Promise<1 | null> {
  const match = /^([a-z0-9][a-z0-9-]{0,47})subjects-g([1-9][0-9]*)$/.exec(index);
  const generation = Number(match?.[2]);
  if (!match || !Number.isSafeInteger(generation))
    throw new SearchUnavailableError('Subject generation name is invalid');
  return readSubjectCreditMappingFormat(search, match[1]!, generation);
}

/** A calendar projection is searchable only after full population marked the exact physical UUID ready. */
export async function readSubjectCalendarFormat(
  search: OpenSearch,
  prefix: string,
  generation: number,
): Promise<typeof CALENDAR_INDEX_FORMAT | null> {
  const observed = await readSubjectMapping(search, prefix, generation);
  return (await readReadySubjectCalendarUuid(search, prefix, generation, observed)) === null
    ? null
    : CALENDAR_INDEX_FORMAT;
}

/** The sort and calendar checks can share the opening mapping. The calendar marker still owns a live UUID check. */
export async function readSubjectCalendarQueryFormat(
  search: OpenSearch,
  prefix: string,
  generation: number,
): Promise<{
  sortFormat: number | null;
  calendarFormat: typeof CALENDAR_INDEX_FORMAT | null;
  indexUuid: string | null;
}> {
  const observed = await readSubjectMapping(search, prefix, generation);
  const indexUuid =
    observed.sortFormat === SUBJECT_SORT_FORMAT
      ? await readReadySubjectCalendarUuid(search, prefix, generation, observed)
      : null;
  return {
    sortFormat: observed.sortFormat,
    calendarFormat: indexUuid === null ? null : CALENDAR_INDEX_FORMAT,
    indexUuid,
  };
}

async function readReadySubjectCalendarUuid(
  search: OpenSearch,
  prefix: string,
  generation: number,
  observed: SubjectMappingObservation,
): Promise<string | null> {
  if (
    observed.metadata.calendar_range_ready !== CALENDAR_INDEX_FORMAT ||
    typeof observed.metadata.calendar_range_incarnation !== 'string'
  )
    return null;
  const incarnation = await readSubjectIndexUuid(search, prefix, generation);
  return incarnation === observed.metadata.calendar_range_incarnation ? incarnation : null;
}

/** Called only after the generation owner has proved complete population and reconciliation. */
export async function markSubjectCalendarReady(
  search: OpenSearch,
  prefix: string,
  generation: number,
  expectedIncarnation?: string,
): Promise<string> {
  const index = subjectIndexName(prefix, generation);
  const before = await readSubjectMapping(search, prefix, generation);
  const incarnation = await readSubjectIndexUuid(search, prefix, generation);
  if (expectedIncarnation !== undefined && incarnation !== expectedIncarnation)
    throw new SearchUnavailableError('Subject calendar readiness requires the retained physical generation');
  const readyForIncarnation = (metadata: Record<string, unknown>) =>
    metadata.calendar_range_format === CALENDAR_INDEX_FORMAT &&
    metadata.calendar_range_ready === CALENDAR_INDEX_FORMAT &&
    metadata.calendar_range_incarnation === incarnation;
  if (readyForIncarnation(before.metadata)) return incarnation;
  const metadata = {
    ...before.metadata,
    calendar_range_ready: CALENDAR_INDEX_FORMAT,
    calendar_range_incarnation: incarnation,
  };
  await observedWrite(
    () => search.request('PUT', `/${index}/_mapping`, { _meta: metadata }),
    async () => {
      const observed = await readSubjectMapping(search, prefix, generation);
      return (
        readyForIncarnation(observed.metadata) &&
        (await readSubjectIndexUuid(search, prefix, generation)) === incarnation
      );
    },
    'Subject calendar readiness could not be established',
  );
  return incarnation;
}

async function readSubjectIndexSettings(
  search: OpenSearch,
  prefix: string,
  generation: number,
  query: { filter_path: string },
) {
  const index = subjectIndexName(prefix, generation);
  let response: { status: number; body: unknown };
  try {
    response = await search.request('GET', `/${index}/_settings`, undefined, { query });
  } catch (error) {
    if (error instanceof OpenSearchError)
      throw new SearchUnavailableError('Subject generation incarnation is unavailable', { cause: error });
    throw error;
  }
  const entry = record(response.body) && Object.keys(response.body).length === 1 ? response.body[index] : undefined;
  const settings = record(entry) ? entry.settings : undefined;
  const native = record(settings) ? settings.index : undefined;
  if (response.status !== 200 || !record(native) || typeof native.uuid !== 'string' || !native.uuid)
    throw new SearchUnavailableError('Subject generation incarnation is missing or malformed');
  return { uuid: native.uuid, sort: native.sort, primaries: native.number_of_shards };
}

/** Read the UUID of one immutable physical generation, never through its mutable alias. */
export async function readSubjectIndexUuid(search: OpenSearch, prefix: string, generation: number): Promise<string> {
  return (await readSubjectIndexSettings(search, prefix, generation, INDEX_UUID_QUERY)).uuid;
}

/** Historical generations retain their own layout until a new generation is published. */
export async function hasSubjectNameOrder(search: OpenSearch, prefix: string, generation: number): Promise<boolean> {
  const { sort } = await readSubjectIndexSettings(search, prefix, generation, {
    filter_path: '*.settings.index.uuid,*.settings.index.sort,error,status',
  });
  return subjectNameOrder(sort);
}

/** The immutable allocation, not the cluster default, defines the required PIT membership. */
export async function readSubjectScoreLayout(
  search: OpenSearch,
  prefix: string,
  generation: number,
  expectedUuid: string,
) {
  const { uuid, sort, primaries } = await readSubjectIndexSettings(search, prefix, generation, {
    filter_path: '*.settings.index.uuid,*.settings.index.sort,*.settings.index.number_of_shards,error,status',
  });
  if (uuid !== expectedUuid) throw new SearchUnavailableError('Catalogue score allocation changed');
  return { primaries: primaryShardCount(primaries), ordered: subjectNameOrder(sort) };
}

function subjectNameOrder(sort: unknown) {
  return (
    record(sort) &&
    isDeepStrictEqual(sort.field, ['name_sort', 'id']) &&
    isDeepStrictEqual(sort.order, ['asc', 'asc']) &&
    isDeepStrictEqual(sort.missing, ['_last', '_last'])
  );
}

export async function readSubjectActivationTime(
  search: OpenSearch,
  prefix: string,
  generation: number,
): Promise<number | null> {
  const activatedAt = (await readSubjectMapping(search, prefix, generation, 'historical')).activatedAt;
  return activatedAt === null ? null : Date.parse(activatedAt);
}

/** Set activation metadata once and admit it only after the exact complete mapping is observed. */
export async function ensureSubjectActivationMetadata(
  search: OpenSearch,
  prefix: string,
  generation: number,
): Promise<number> {
  const before = await readSubjectMapping(search, prefix, generation);
  if (before.activatedAt !== null) return Date.parse(before.activatedAt);

  const activatedAt = new Date().toISOString();
  const metadata = { ...before.metadata, activated_at: activatedAt };
  await observedWrite(
    () => search.request('PUT', `/${subjectIndexName(prefix, generation)}/_mapping`, { _meta: metadata }),
    async () => {
      const observed = await readSubjectMapping(search, prefix, generation);
      return observed.ratingCompatible && isDeepStrictEqual(observed.metadata, metadata);
    },
    'Subject generation activation mapping could not be established',
  );
  return Date.parse(activatedAt);
}

/** Upgrade the old allocation default when a relay adopts a live generation. */
export async function upgradeSearchRefreshInterval(
  search: OpenSearch,
  prefix: string,
  generation: number,
  family: 'subject' | 'discovery',
) {
  const index = family === 'subject' ? subjectIndexName(prefix, generation) : discoveryIndexName(prefix, generation);
  const definition = family === 'subject' ? subjects : discovery;
  const refresh_interval = definition.settings.refresh_interval;
  const path = `/${index}/_settings`;
  const interval = async () => {
    const { body } = await search.request<Record<string, { settings?: { index?: { refresh_interval?: string } } }>>(
      'GET',
      `${path}/index.refresh_interval`,
    );
    return body[index]?.settings?.index?.refresh_interval;
  };
  if ((await interval()) !== '1s') return;
  await observedWrite(
    () => search.request('PUT', path, { index: { refresh_interval } }),
    async () => (await interval()) === refresh_interval,
    family === 'subject'
      ? 'Subject refresh interval could not be established'
      : 'Discovery refresh interval could not be established',
  );
}

/** Scope the faster refresh to a cold publication and confirm its reset on the same physical allocation. */
export async function setSubjectPublicationRefresh(
  search: OpenSearch,
  index: string,
  incarnation: string,
  preparing: boolean,
): Promise<void> {
  const path = `/${index}/_settings`;
  const interval = async () => {
    const response = await search.request('GET', `${path}/index.uuid,index.refresh_interval`);
    const entry = record(response.body) ? response.body[index] : undefined;
    const settings = record(entry) ? entry.settings : undefined;
    const native = record(settings) ? settings.index : undefined;
    if (
      response.status !== 200 ||
      !record(native) ||
      native.uuid !== incarnation ||
      typeof native.refresh_interval !== 'string'
    )
      throw new SearchUnavailableError('Subject publication refresh setting is unavailable');
    return native.refresh_interval;
  };
  const standard = subjects.settings.refresh_interval;
  const temporary = '10ms';
  const current = await interval();
  if (current !== (preparing ? standard : temporary)) return;
  const refresh_interval = preparing ? temporary : standard;
  await observedWrite(
    () => search.request('PUT', path, { index: { refresh_interval } }),
    async () => (await interval()) === refresh_interval,
    'Subject publication refresh interval could not be established',
  );
}

/** Add rating sort fields to an existing generation without changing its analyzers or sort-key bounds. */
export async function ensureSubjectRatingMapping(
  search: OpenSearch,
  prefix: string,
  generation: number,
): Promise<void> {
  const index = subjectIndexName(prefix, generation);
  await observedWrite(
    () =>
      search.request('PUT', `/${index}/_mapping`, {
        properties: {
          rating_score: { type: 'double', doc_values: true, coerce: false },
          rating_prior_epoch: { type: 'long', doc_values: true, coerce: false },
        },
      }),
    async () => (await readSubjectMapping(search, prefix, generation)).ratingCompatible,
    'Subject rating mapping could not be established',
  );
}

type SubjectGenerationInventory = { generations: number[]; active: number | null; writerAliases: Map<number, string> };

async function readSubjectGenerationInventory(
  search: OpenSearch,
  prefix: string,
  work?: SearchRequestWork,
  signal?: AbortSignal,
): Promise<SubjectGenerationInventory> {
  validatePrefix(prefix);
  const alias = subjectAlias(prefix);
  const unavailable = () => new SearchUnavailableError('Subject generation metadata is missing or malformed');
  let response: { status: number; body: unknown };
  try {
    response = await search.request('GET', `/_resolve/index/${prefix}subjects*`, undefined, {
      query: { expand_wildcards: 'all' },
      ...(work ? { work } : {}),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (error instanceof OpenSearchError)
      throw new SearchUnavailableError('Subject generation metadata is unavailable', { cause: error });
    throw error;
  }
  if (!record(response) || response.status !== 200 || !record(response.body)) throw unavailable();
  if (Object.hasOwn(response.body, 'error')) throw unavailable();
  const { indices, aliases, data_streams: streams } = response.body;
  // Check cardinality before visiting records. The generation limit also bounds
  // duplicate/foreign receipts; deduplication must never hide an oversized set.
  // One public alias plus one allocator writer alias per observed generation.
  if (
    !Array.isArray(indices) ||
    indices.length > MAX_SUBJECT_GENERATIONS ||
    !Array.isArray(aliases) ||
    aliases.length > MAX_SUBJECT_GENERATIONS + 1 ||
    !Array.isArray(streams) ||
    streams.length !== 0
  )
    throw unavailable();
  const generationPattern = new RegExp(`^${prefix}subjects-g([1-9][0-9]*)$`);
  const writerPattern = new RegExp(`^${prefix}subjects-g([1-9][0-9]*)-writer-([a-f0-9]{32})$`);
  function generationOf(name: unknown): number {
    if (typeof name !== 'string' || name.length > alias.length + 2 + 16) throw unavailable();
    const match = generationPattern.exec(name);
    // `$` can match before a final line terminator; identity requires the whole name.
    if (!match?.[1] || match[0] !== name) throw unavailable();
    const generation = Number(match[1]);
    if (!Number.isSafeInteger(generation) || generation <= 0) throw unavailable();
    return generation;
  }
  function writerIndex(name: unknown): string | null {
    if (typeof name !== 'string' || name.length > alias.length + 2 + 16 + 8 + 32) return null;
    const match = writerPattern.exec(name);
    if (!match?.[1] || match[0] !== name) return null;
    const generation = Number(match[1]);
    if (!Number.isSafeInteger(generation) || generation <= 0) return null;
    return `${alias}-g${generation}`;
  }
  const generations = new Map<string, number>();
  const publicMembers = new Set<string>();
  const writerMembers = new Map<string, string>();
  for (const index of indices) {
    if (!record(index)) throw unavailable();
    const generation = generationOf(index.name);
    const name = index.name as string;
    if (generations.has(name)) throw unavailable();
    generations.set(name, generation);
    // OpenSearch emits attributes even when it omits an empty aliases field.
    // Hidden open indices remain readable; closed/frozen/data-stream indices
    // are not subject generations supported by this writer/query lifecycle.
    const attributes = index.attributes;
    if (
      !Array.isArray(attributes) ||
      attributes.length < 1 ||
      attributes.length > 2 ||
      !attributes.includes('open') ||
      (attributes.length === 2 && !attributes.includes('hidden')) ||
      Object.hasOwn(index, 'data_stream')
    )
      throw unavailable();
    if (Object.hasOwn(index, 'aliases')) {
      if (!Array.isArray(index.aliases) || index.aliases.length > 2) throw unavailable();
      const seen = new Set<string>();
      for (const entry of index.aliases) {
        if (typeof entry !== 'string' || seen.has(entry)) throw unavailable();
        seen.add(entry);
        if (entry === alias) {
          publicMembers.add(name);
          continue;
        }
        if (writerIndex(entry) === name && !writerMembers.has(name)) {
          writerMembers.set(name, entry);
          continue;
        }
        throw unavailable();
      }
    }
  }

  let active: number | null = null;
  const publicReceipts = new Set<string>();
  const writerReceipts = new Map<string, string>();
  const seenAliasNames = new Set<string>();
  for (const entry of aliases) {
    if (!record(entry) || typeof entry.name !== 'string' || seenAliasNames.has(entry.name)) throw unavailable();
    if (!Array.isArray(entry.indices) || entry.indices.length !== 1) throw unavailable();
    seenAliasNames.add(entry.name);
    const target: unknown = entry.indices[0];
    if (typeof target !== 'string' || !generations.has(target)) throw unavailable();
    if (entry.name === alias) {
      publicReceipts.add(target);
      continue;
    }
    if (writerIndex(entry.name) === target && writerMembers.get(target) === entry.name && !writerReceipts.has(target)) {
      writerReceipts.set(target, entry.name);
      continue;
    }
    throw unavailable();
  }
  if (publicReceipts.size !== publicMembers.size) throw unavailable();
  if (publicReceipts.size === 1) {
    const [target] = publicReceipts;
    if (!target || !publicMembers.has(target)) throw unavailable();
    active = generations.get(target)!;
  }
  if (writerReceipts.size !== writerMembers.size) throw unavailable();
  for (const [name, writer] of writerMembers) {
    if (writerReceipts.get(name) !== writer) throw unavailable();
  }

  const writerAliases = new Map<number, string>();
  for (const [name, writer] of writerMembers) {
    const generation = generations.get(name);
    if (generation !== undefined) writerAliases.set(generation, writer);
  }
  return { generations: [...generations.values()].sort((a, b) => a - b), active, writerAliases };
}

export async function subjectGenerations(
  search: OpenSearch,
  prefix: string,
  work?: SearchRequestWork,
  signal?: AbortSignal,
): Promise<{ generations: number[]; active: number | null }> {
  const { generations, active } = await readSubjectGenerationInventory(search, prefix, work, signal);
  return { generations, active };
}
