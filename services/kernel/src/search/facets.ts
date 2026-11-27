import {
  admitFilter,
  FILTER_LIMITS,
  FilterError,
  walkFilter,
  type FilterDocument,
  type FilterRelease,
} from '@rezics/filter';
import { admitText } from './text.ts';
import { ProblemError, type FieldErrorCode } from '../http/problem-error.ts';
import { LIST_CURSOR_BOUNDS } from '../tokens/list-cursor.ts';
import type { FacetDiscoveryRequest, FacetDiscoveryScope } from './facet-discovery-contract.ts';
import type { CreditQualifierOperand } from './credit-search-query.ts';
import { RequestSourceLifetime } from './request-source-lifetime.ts';
import { REQUEST_SOURCE_KEYS, validateRequestSourceSnapshot } from './request-source-snapshot.ts';
import { subjectPartition, type IndexedSubject, type SubjectSource } from './source.ts';

export type FacetRequest = FacetDiscoveryRequest;

export type ScopedFacetRequest = Readonly<{
  scope: FacetDiscoveryScope;
  conditions?: unknown;
  text?: import('@rezics/search-text').SearchText;
  filter?: unknown;
  kinds?: string[];
  languages?: string[];
  facets: Facet[];
}>;

export type Facet = { property: string; size: number; cursor?: string };
export type FacetValue = { value: string; count: number; labels: Record<string, string> };

function ownField(input: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(input, key);
  if (!descriptor || !Object.hasOwn(descriptor, 'value')) return undefined;
  return descriptor.value;
}

function isRecord(value: unknown): value is object {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** A string facet whose definition declares `value.pattern`. Its values are codes, not subjects. */
export function codeFacet(release: FilterRelease, property: string): boolean {
  if (!isRecord(release)) return false;
  const properties = ownField(release, 'properties');
  if (!isRecord(properties)) return false;
  const definition = ownField(properties, property);
  if (!isRecord(definition) || ownField(definition, 'datatype') !== 'string') return false;
  const value = ownField(definition, 'value');
  if (!isRecord(value)) return false;
  const pattern = ownField(value, 'pattern');
  return typeof pattern === 'string' && pattern.length > 0;
}

/** Type definitions are public; their labels need no subject disclosure. */
export function typeFacetLabels(release: FilterRelease, type: string): Record<string, string> | undefined {
  const definition = ownField(release.types, type);
  if (!isRecord(definition)) return undefined;
  const labels = ownField(definition, 'labels');
  // FilterRelease only describes fields used for admission; definition releases also carry label maps.
  return isRecord(labels) ? (labels as Record<string, string>) : {};
}

function invalid(pointer: string, code: FieldErrorCode): never {
  throw new ProblemError('invalid_request', { errors: [{ pointer, code }] });
}

function closed(input: unknown, fields: string[], pointer: string): Record<string, unknown> {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) invalid(pointer, 'invalid_type');
  for (const key of Object.keys(input)) {
    if (!fields.includes(key)) invalid(`${pointer}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`, 'unknown_field');
  }
  return input as Record<string, unknown>;
}

export function validateFacets(request: FacetRequest): Facet[] {
  const body = closed(request, ['text', 'textField', 'creditQualifiers', 'filter', 'kinds', 'facets'], '');
  if (body.textField !== undefined && body.textField !== 'credited_creator') invalid('/textField', 'invalid_format');
  if (body.textField !== undefined && (body.text === undefined || body.text === '')) invalid('/text', 'required');
  if (body.creditQualifiers !== undefined && body.textField === undefined)
    invalid('/creditQualifiers', 'invalid_format');
  if (body.creditQualifiers !== undefined) {
    if (!Array.isArray(body.creditQualifiers) || body.creditQualifiers.length < 1 || body.creditQualifiers.length > 4)
      invalid('/creditQualifiers', 'out_of_range');
    const seen = new Set<string>();
    body.creditQualifiers.forEach((value: unknown, index: number) => {
      const pointer = `/creditQualifiers/${index}`;
      const qualifier = closed(value, ['property', 'value'], pointer);
      if (
        typeof qualifier.property !== 'string' ||
        !qualifier.property.length ||
        qualifier.property.length > 256 ||
        !qualifier.property.isWellFormed()
      )
        invalid(`${pointer}/property`, 'invalid_format');
      if (
        typeof qualifier.value !== 'string' ||
        !qualifier.value.length ||
        qualifier.value.length > 256 ||
        !qualifier.value.isWellFormed()
      )
        invalid(`${pointer}/value`, 'invalid_format');
      const key = `${qualifier.property}\0${qualifier.value}`;
      if (seen.has(key)) invalid(pointer, 'invalid_format');
      seen.add(key);
    });
  }
  if (body.kinds !== undefined) validateFacetKinds(body.kinds, '/kinds');
  if (body.facets === undefined) invalid('/facets', 'required');
  if (!Array.isArray(body.facets)) invalid('/facets', 'invalid_type');
  if (body.facets.length < 1 || body.facets.length > 8) invalid('/facets', 'out_of_range');
  const properties = new Set<string>();
  return Array.from(body.facets, (entry: unknown, index) => {
    const pointer = `/facets/${index}`;
    const facet = closed(entry, ['property', 'size', 'cursor'], pointer);
    if (facet.property === undefined) invalid(`${pointer}/property`, 'required');
    if (typeof facet.property !== 'string') invalid(`${pointer}/property`, 'invalid_type');
    if (properties.has(facet.property)) invalid(`${pointer}/property`, 'invalid_format');
    properties.add(facet.property);
    const size = facet.size === undefined ? 10 : facet.size;
    if (typeof size !== 'number' || !Number.isInteger(size) || size < 1 || size > 20)
      invalid(`${pointer}/size`, 'out_of_range');
    if (facet.cursor !== undefined) {
      if (typeof facet.cursor !== 'string') invalid(`${pointer}/cursor`, 'invalid_type');
      if (!facet.cursor.length || facet.cursor.length > LIST_CURSOR_BOUNDS.search.maxTokenLength)
        invalid(`${pointer}/cursor`, 'invalid_format');
    }
    return { property: facet.property, size, ...(facet.cursor === undefined ? {} : { cursor: facet.cursor }) };
  });
}

function validateFacetKinds(value: unknown, pointer: string): string[] {
  if (value === undefined) invalid(pointer, 'invalid_type');
  if (!Array.isArray(value)) invalid(pointer, 'invalid_type');
  if (value.length < 1 || value.length > FILTER_LIMITS.in) invalid(pointer, 'out_of_range');
  if (value.some((entry) => typeof entry !== 'string' || entry.length < 1 || entry.length > 128))
    invalid(pointer, 'invalid_format');
  return value as string[];
}

/** Validate the additive scoped wire while leaving semantic conditions to shared Search admission. */
export function validateScopedFacetRequest(request: unknown): ScopedFacetRequest {
  const body = closed(request, ['text', 'filter', 'kinds', 'languages', 'scope', 'conditions', 'facets'], '');
  if (body.scope === undefined) invalid('/scope', 'required');
  const scope = closed(body.scope, ['kind', 'id'], '/scope');
  if (scope.kind !== 'realm' && scope.kind !== 'collection') invalid('/scope/kind', 'invalid_format');
  if (typeof scope.id !== 'string' || !scope.id || !scope.id.isWellFormed()) invalid('/scope/id', 'invalid_format');
  try {
    subjectPartition(scope.id);
  } catch {
    invalid('/scope/id', 'invalid_format');
  }
  if (body.text !== undefined) admitText(body.text);
  if (
    body.languages !== undefined &&
    (!Array.isArray(body.languages) || body.languages.some((v) => typeof v !== 'string'))
  )
    invalid('/languages', 'invalid_type');
  const kinds = body.kinds === undefined ? undefined : validateFacetKinds(body.kinds, '/kinds');
  const facets = validateFacets({
    ...(body.text === undefined ? {} : { text: body.text as NonNullable<FacetRequest['text']> }),
    ...(body.filter === undefined ? {} : { filter: body.filter }),
    ...(kinds === undefined ? {} : { kinds }),
    facets: body.facets as FacetRequest['facets'],
  });
  return {
    scope: { kind: scope.kind, id: scope.id.toLowerCase() },
    ...(body.conditions === undefined ? {} : { conditions: body.conditions }),
    ...(body.text === undefined ? {} : { text: body.text as NonNullable<FacetRequest['text']> }),
    ...(body.filter === undefined ? {} : { filter: body.filter }),
    ...(kinds === undefined ? {} : { kinds }),
    ...(body.languages === undefined ? {} : { languages: body.languages as string[] }),
    facets,
  };
}

const WIKIBASE_ITEM_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function admitReleasedCreditQualifiers(value: unknown, release: FilterRelease): CreditQualifierOperand[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 4) invalid('/creditQualifiers', 'out_of_range');
  const seen = new Set<string>();
  return value.map((item: unknown, index: number) => {
    const pointer = `/creditQualifiers/${index}`;
    if (
      item === null ||
      typeof item !== 'object' ||
      Array.isArray(item) ||
      Object.keys(item).some((key) => key !== 'property' && key !== 'value')
    )
      invalid(pointer, 'invalid_format');
    const { property, value: operand } = item as Record<string, unknown>;
    if (typeof property !== 'string' || property.length === 0 || property.length > 256 || !property.isWellFormed())
      invalid(`${pointer}/property`, 'invalid_format');
    const definition = release.properties[property] as FilterRelease['properties'][string] | undefined;
    if (!definition)
      throw new ProblemError('unsupported_query', {
        errors: [{ pointer: `${pointer}/property`, code: 'unsupported' }],
      });
    if (typeof operand !== 'string' || operand.length === 0 || operand.length > 256 || !operand.isWellFormed())
      invalid(`${pointer}/value`, 'invalid_format');
    if (definition.datatype === 'wikibase-item' && !WIKIBASE_ITEM_UUID.test(operand))
      invalid(`${pointer}/value`, 'invalid_format');
    const identity = `${property}\0${operand}`;
    if (seen.has(identity)) invalid(pointer, 'invalid_format');
    seen.add(identity);
    return { property, value: operand };
  });
}

/** Release-bound qualifier validation shared by facet request admission. */
export function admitFacetCreditQualifiers(request: FacetRequest, release: FilterRelease) {
  if (request.textField === undefined) {
    if (request.creditQualifiers !== undefined) invalid('/creditQualifiers', 'invalid_format');
    return undefined;
  }
  if (request.textField !== 'credited_creator') invalid('/textField', 'invalid_format');
  if (request.text === undefined || request.text === '') invalid('/text', 'required');
  return request.creditQualifiers === undefined ? [] : admitReleasedCreditQualifiers(request.creditQualifiers, release);
}

/** Probe admission with the same immediate type anchors, without spending the query's leaf/depth budget. */
export function admitFacets(facets: readonly Facet[], filter: FilterDocument | undefined, release: FilterRelease) {
  // A type-only facet request must not bypass rejection of private predicates, including under NOT.
  if (filter) {
    for (const node of walkFilter(filter)) {
      if ('owner' in node || 'saved' in node) {
        admitFilter(filter, release);
        break;
      }
    }
  }
  let types: string[] | undefined;
  for (const node of filter && 'and' in filter ? filter.and : filter ? [filter] : []) {
    const expanded = 'saved' in node ? admitFilter(node, release) : node;
    if ('type' in expanded)
      types = types === undefined ? [...expanded.type.in] : types.filter((type) => expanded.type.in.includes(type));
  }
  for (const [index, facet] of facets.entries()) {
    if (facet.property === 'type') continue;
    if (types?.length === 0)
      throw new ProblemError('unsupported_query', {
        errors: [{ pointer: `/facets/${index}/property`, code: 'unsupported' }],
      });
    try {
      admitFilter(
        {
          and: [
            ...(types ? [{ type: { in: types } }] : []),
            { statement: { property: facet.property, in: ['00000000-0000-0000-0000-000000000000'] } },
          ],
        },
        release,
      );
    } catch (error) {
      if (!(error instanceof FilterError)) throw error;
      // The item probe is not a code. A registered code facet rejects that probe as invalid_format.
      const codeProbe =
        codeFacet(release, facet.property) &&
        error.problem === 'invalid_request' &&
        error.errors.length > 0 &&
        error.errors.every((item) => item.code === 'invalid_format');
      if (codeProbe) continue;
      throw new ProblemError('unsupported_query', {
        errors: [{ pointer: `/facets/${index}/property`, code: 'unsupported' }],
      });
    }
  }
}

/** Read each value anchor once, grouping across all facets before applying disclosure. */
export async function discloseFacetValues(source: SubjectSource, values: readonly string[]) {
  const groups = new Map<number, Set<string>>();
  for (const value of values) {
    let partition: number;
    try {
      partition = subjectPartition(value);
    } catch {
      continue;
    }
    let ids = groups.get(partition);
    if (!ids) groups.set(partition, (ids = new Set()));
    ids.add(value);
  }
  const visible = new Map<string, IndexedSubject>();
  const partitions = [...groups].map(([partition, ids]) => ({ partition, ids: [...ids] }));
  const lifetime = new RequestSourceLifetime();
  let next = 0;
  async function worker() {
    try {
      while (!lifetime.stopped) {
        const home = partitions[next++];
        if (!home) return;
        for (let offset = 0; offset < home.ids.length; offset += REQUEST_SOURCE_KEYS) {
          if (lifetime.stopped) return;
          const chunk = home.ids.slice(offset, offset + REQUEST_SOURCE_KEYS);
          const read = await lifetime.start(async () =>
            validateRequestSourceSnapshot(await source.read(home.partition, chunk), home.partition, chunk),
          );
          if (!read.ok) return;
          for (const subject of read.value.values()) {
            if (subject.visibility === 'visible' && subject.redirect === null) visible.set(subject.id, subject);
          }
        }
      }
    } catch (error) {
      lifetime.fail(error);
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, partitions.length) }, () => worker()));
  lifetime.throwIfFailed();
  return new Map([...new Set(values)].filter((id) => visible.has(id)).map((id) => [id, visible.get(id)!]));
}
