import canonicalize from 'canonicalize';
import { constructionValidator } from '../publication-construction.ts';
import { libraryProfileSemantics, libraryProgressSemantics } from '../library-profile.ts';
import {
  COLLECTION_MEMBER,
  COLLECTION_TYPE,
  isCollectionMembership,
  RELEASE_LIMITS,
  valueSchema,
  type Release,
  type ReleaseViolation,
  type ValueOptions,
} from '../portable.ts';
import type { CompilerFilterIssue, CompilerHost } from './contract.ts';

const UUID = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
const subjectIdPattern = new RegExp(UUID);
const INTEGER = '^[+-](?:0|[1-9][0-9]*)$';
const historicalTimeSchema = {
  type: 'object',
  required: ['time', 'precision', 'calendarmodel'],
  additionalProperties: false,
  properties: {
    time: { type: 'string', pattern: '^[+-][0-9]{4,}-[0-9]{2}-[0-9]{2}T00:00:00Z$' },
    precision: { enum: [9, 10, 11] },
    calendarmodel: { const: 'http://www.wikidata.org/entity/Q1985727' },
  },
};

const validator = constructionValidator;
const own = (value: object, key: string) => Object.hasOwn(value, key);
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A code facet is a string property whose release definition declares a pattern. */
function codeFacet(property: { datatype: string; value: object }): boolean {
  if (property.datatype !== 'string' || !record(property.value)) return false;
  const pattern = property.value.pattern;
  return typeof pattern === 'string' && pattern.length > 0;
}

function facetable(property: { datatype: string; value: object }): boolean {
  return (
    property.datatype === 'wikibase-item' ||
    property.datatype === 'time' ||
    property.datatype === 'quantity' ||
    codeFacet(property)
  );
}
const at = (pointer: string, key: string | number) =>
  `${pointer}/${String(key).replace(/~/g, '~0').replace(/\//g, '~1')}`;

function collectionLimits(value: unknown, add: (pointer: string, code: ReleaseViolation['code']) => void) {
  if (!record(value)) return;
  if (record(value.types)) {
    if (Object.keys(value.types).length > RELEASE_LIMITS.types) add('/types', 'limit');
    else
      for (const [key, type] of Object.entries(value.types)) {
        if (record(type) && Array.isArray(type.properties) && type.properties.length > RELEASE_LIMITS.propertiesPerType)
          add(at(at('/types', key), 'properties'), 'limit');
        if (record(type) && Array.isArray(type.facets) && type.facets.length > RELEASE_LIMITS.facetsPerType)
          add(at(at('/types', key), 'facets'), 'limit');
      }
  }
  if (record(value.properties) && Object.keys(value.properties).length > RELEASE_LIMITS.properties)
    add('/properties', 'limit');
  if (record(value.contexts)) {
    if (Object.keys(value.contexts).length > RELEASE_LIMITS.contexts) add('/contexts', 'limit');
    else
      for (const [key, settings] of Object.entries(value.contexts))
        if (
          record(settings) &&
          record(settings.defaults) &&
          Object.keys(settings.defaults).length > RELEASE_LIMITS.defaultsPerContext
        )
          add(at(at('/contexts', key), 'defaults'), 'limit');
  }
  if (record(value.filters)) {
    const keys = Object.keys(value.filters);
    if (keys.length > 1024) add('/filters', 'limit');
    else {
      const counts = new Map<string, number>();
      for (const key of keys) {
        const slash = key.indexOf('/');
        if (slash <= 0) continue;
        const group = key.slice(0, slash);
        counts.set(group, (counts.get(group) ?? 0) + 1);
      }
      for (const [group, count] of counts) if (count > 64) add(at('/filters', group), 'limit');
    }
  }
}

// Canonical ordering does not change byte length. Count JSON bytes before sorting
// keys or compiling schema errors, and stop as soon as the size bound is crossed.
function exceedsSize(value: unknown): boolean {
  const pending: { value: unknown; exit?: boolean }[] = [{ value }];
  const ancestors = new Set<object>();
  let bytes = 0;
  while (pending.length) {
    const entry = pending.pop()!;
    const item = entry.value;
    if (item !== null && typeof item === 'object') {
      if (entry.exit) {
        ancestors.delete(item);
        continue;
      }
      if (ancestors.has(item)) throw new TypeError('Expected acyclic JSON');
      ancestors.add(item);
      pending.push({ value: item, exit: true });
      const array = Array.isArray(item);
      const prototype = Object.getPrototypeOf(item);
      if (prototype !== (array ? Array.prototype : Object.prototype) && prototype !== null)
        throw new TypeError('Expected own JSON data');
      const keys = Reflect.ownKeys(item);
      if (array && keys.length !== item.length + 1) throw new TypeError('Expected dense JSON array');
      bytes += 2 + Math.max(0, keys.length - (array ? 2 : 1));
      for (const key of keys) {
        if (array && key === 'length') continue;
        if (typeof key !== 'string') throw new TypeError('Expected JSON key');
        const field = Object.getOwnPropertyDescriptor(item, key)!;
        if (!Object.hasOwn(field, 'value') || !field.enumerable) throw new TypeError('Expected own JSON data');
        if (array && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= item.length))
          throw new TypeError('Expected JSON array index');
        if (!array) bytes += Buffer.byteLength(JSON.stringify(key)) + 1;
        pending.push({ value: field.value });
      }
    } else {
      const json = JSON.stringify(item);
      if (json === undefined || (typeof item === 'number' && !Number.isFinite(item)))
        throw new TypeError('Expected JSON');
      bytes += Buffer.byteLength(json);
    }
    if (bytes > RELEASE_LIMITS.bytes) return true;
  }
  return false;
}

/** Validate profile meaning for both authored and imported releases. Inverse streams need a real writer. */
export function collectionProfileSemantics(
  release: Release,
  invalidType: (key: string) => void,
  reservedProperty: (key: string) => void,
) {
  const sources = new Set<string>();
  const inverses = new Map<string, number>();
  for (const [key, property] of Object.entries(release.properties)) {
    const inverse = property.relation?.inverse;
    if (key === COLLECTION_MEMBER || inverse === COLLECTION_MEMBER) reservedProperty(key);
    if (inverse) inverses.set(inverse, (inverses.get(inverse) ?? 0) + 1);
  }
  for (const [key, type] of Object.entries(release.types))
    if (key !== COLLECTION_TYPE) for (const property of type.properties) sources.add(property);
  for (const [key, type] of Object.entries(release.types)) {
    const profile = type.collection;
    if (!profile) {
      if (key === COLLECTION_TYPE) invalidType(key);
      continue;
    }
    const { property, direction } = profile;
    if (!isCollectionMembership(release, key, property, direction)) invalidType(key);
    else if (direction === 'inverse') {
      const inverse = release.properties[property]?.relation?.inverse;
      if (!sources.has(property) || !inverse || inverses.get(inverse) !== 1) invalidType(key);
    }
  }
}

function semantics(
  release: Release,
  host: CompilerHost,
  add: (pointer: string, code?: ReleaseViolation['code']) => void,
) {
  for (const [key, profile] of Object.entries(release.libraryProfiles ?? {})) {
    const pointer = at('/libraryProfiles', key);
    if (key !== profile.id) add(at(pointer, 'id'));
    libraryProfileSemantics(profile, (child) => add(pointer + child));
  }
  const expand = (curie: string): string | undefined => {
    const match = /^([a-z][a-z0-9_]*):([^\s]+)$(?![\s\S])/u.exec(curie);
    return match && own(release.prefixes, match[1]!) ? release.prefixes[match[1]!] + match[2]! : undefined;
  };
  const list = (items: string[], pointer: string, references?: object, curies = true) => {
    items.forEach((item, index) => {
      if (
        (index > 0 && items[index - 1]! >= item) ||
        (curies && expand(item) === undefined) ||
        (references && !own(references, item))
      )
        add(at(pointer, index));
    });
  };
  // Cache only within this validation, bounding memory across untrusted releases.
  const safety = new Map<string, boolean>();
  const patterns = (value: unknown, pointer: string) => {
    const pending = [{ value, pointer }];
    while (pending.length) {
      const current = pending.pop()!;
      if (!record(current.value)) continue;
      for (const [key, child] of Object.entries(current.value)) {
        const childPointer = at(current.pointer, key);
        if (key === 'pattern' && typeof child === 'string') {
          let safe = safety.get(child);
          if (safe === undefined) {
            safe = host.safePattern(child);
            safety.set(child, safe);
          }
          if (!safe) add(childPointer, 'unsafe_pattern');
        } else if (record(child)) pending.push({ value: child, pointer: childPointer });
      }
    }
  };
  for (const [collection, definitions] of [
    ['types', release.types],
    ['properties', release.properties],
  ] as const) {
    for (const [key, definition] of Object.entries(definitions)) {
      const pointer = at(`/${collection}`, key);
      const expanded = expand(key);
      if (expanded === undefined) add(pointer);
      else if (definition.iri !== expanded) add(at(pointer, 'iri'));
      list(definition.mappings, at(pointer, 'mappings'));
    }
  }
  collectionProfileSemantics(
    release,
    (key) => add(at(at('/types', key), 'collection')),
    (key) => add(at('/properties', key)),
  );
  for (const [key, type] of Object.entries(release.types)) {
    const pointer = at('/types', key);
    if (type.library && (!release.libraryProfiles || !own(release.libraryProfiles, type.library.profileId)))
      add(at(pointer, 'library'));
    list(type.properties, at(pointer, 'properties'), release.properties);
    type.bases.forEach((base, index) => {
      if (expand(base) === undefined) add(at(at(pointer, 'bases'), index));
    });
    const typeProperties = new Set(type.properties);
    if (type.cardFacetCount !== undefined && type.cardFacetCount > type.facets.length)
      add(at(pointer, 'cardFacetCount'));
    type.listPresentation?.keyFacts.forEach((key, index) => {
      const property = release.properties[key];
      if (expand(key) === undefined || !typeProperties.has(key) || !property || !facetable(property))
        add(at(at(at(pointer, 'listPresentation'), 'keyFacts'), index));
    });
    type.facets.forEach((facet, index) => {
      const facetPointer = at(at(pointer, 'facets'), index);
      const property = release.properties[facet];
      if (expand(facet) === undefined || !typeProperties.has(facet) || !property || !facetable(property))
        add(facetPointer);
    });
  }
  const targetNames = new Set(Object.keys(release.types));
  for (const type of Object.values(release.types)) for (const base of type.bases) targetNames.add(base);
  const filters = host.filterConstruction(release);
  const propertyIris = new Set(Object.values(release.properties).map((property) => property.iri));
  for (const [key, property] of Object.entries(release.properties)) {
    const pointer = at('/properties', key);
    list(property.qualifiers, at(pointer, 'qualifiers'), release.properties);
    const qualifierMembership = filters.qualifiers(key);
    const relation = property.relation;
    if (relation) {
      const relationPointer = at(pointer, 'relation');
      if (property.datatype !== 'wikibase-item') add(relationPointer);
      const hasInverse = own(relation, 'inverse');
      const hasSymmetric = own(relation, 'symmetric');
      if (hasInverse === hasSymmetric) add(relationPointer);
      const inverse = relation.inverse;
      if (typeof inverse === 'string' && inverse !== 'none') {
        const inverseIri = expand(inverse);
        if (inverseIri === undefined || own(release.properties, inverse) || propertyIris.has(inverseIri))
          add(at(relationPointer, 'inverse'));
        if (!own(relation, 'inverseLabels')) add(at(relationPointer, 'inverseLabels'));
      } else if (own(relation, 'inverseLabels')) add(at(relationPointer, 'inverseLabels'));
      if (hasSymmetric && own(relation, 'acyclic')) add(at(relationPointer, 'acyclic'));
      if (relation.order === 'position' && !qualifierMembership.has('schema:position'))
        add(at(relationPointer, 'order'));
      if (relation.filter !== undefined) {
        const relationFilters = Array.isArray(relation.filter) ? relation.filter : [relation.filter];
        for (const filter of relationFilters) {
          const qualifier = release.properties[filter];
          if (!qualifierMembership.has(filter) || qualifier?.datatype !== 'wikibase-item')
            add(at(relationPointer, 'filter'));
        }
      }
      if (relation.slotKey !== undefined) {
        const qualifier = release.properties[relation.slotKey];
        if (!qualifierMembership.has(relation.slotKey) || qualifier?.datatype !== 'wikibase-item')
          add(at(relationPointer, 'slotKey'));
      }
    }
    for (const member of ['targets', 'units', 'minimum', 'minimumExclusive', 'maximum'] as const) {
      const allowed = member === 'targets' ? property.datatype === 'wikibase-item' : property.datatype === 'quantity';
      const required = member === 'targets' || member === 'units';
      if ((!allowed && own(property, member)) || (allowed && required && !own(property, member)))
        add(at(pointer, member));
    }
    if (
      (property.minimumExclusive !== undefined &&
        (property.minimumExclusive !== true || property.minimum === undefined)) ||
      (property.minimumExclusive === true && property.maximum !== undefined && property.maximum <= property.minimum!)
    )
      add(at(pointer, 'minimumExclusive'));
    if (property.targets) {
      const targetPointer = at(pointer, 'targets');
      list(property.targets, targetPointer);
      property.targets.forEach((target, index) => {
        if (!targetNames.has(target)) add(at(targetPointer, index));
      });
    }
    if (property.units) {
      list(property.units, at(pointer, 'units'), undefined, false);
      if (property.units.includes('*') && property.units.length !== 1) add(at(pointer, 'units'));
    }
    if (property.minimum !== undefined && property.maximum !== undefined && property.maximum < property.minimum)
      add(at(pointer, 'maximum'));
    const value = property.value as Record<string, unknown>;
    const fields = record(value.properties) ? value.properties : {};
    const text = record(fields.text) ? fields.text : {};
    const amount = record(fields.amount) ? fields.amount : {};
    const pattern = property.datatype === 'monolingualtext' ? text.pattern : value.pattern;
    const options: ValueOptions = {};
    if (['string', 'external-id', 'monolingualtext'].includes(property.datatype) && typeof pattern === 'string')
      options.pattern = pattern;
    if (property.datatype === 'quantity') {
      if (property.units) options.units = property.units;
      options.integer = amount.pattern === INTEGER;
      // Exactness is serialized solely by the two absent bound fields. The
      // canonical comparison below still requires the entire supported shape.
      if (!own(fields, 'lowerBound') && !own(fields, 'upperBound')) options.exact = true;
    }
    const currentFixedSchema = canonicalize(value) === canonicalize(valueSchema(property.datatype, options));
    const historicalTime = property.datatype === 'time' && canonicalize(value) === canonicalize(historicalTimeSchema);
    const fixedSchema = currentFixedSchema || historicalTime;
    if (!fixedSchema) add(at(pointer, 'value'));
    patterns(value, at(pointer, 'value'));
  }
  for (const [id, settings] of Object.entries(release.contexts ?? {}))
    for (const property of Object.keys(settings.defaults))
      if (!own(release.properties, property)) add(at(at(at('/contexts', id), 'defaults'), property));
  // A shipped filter names types, facets, years and amounts. Subject ids differ per deployment.
  for (const [key, saved] of Object.entries(release.filters ?? {})) {
    const filterPointer = at(at('/filters', key), 'filter');
    for (const error of filters.validateFilter(saved.filter, { saved: false, catalogueTemplate: key }))
      add(`${filterPointer}${error.pointer}`, savedFilterCode(error));
    visitSubjectIds(saved.filter, filterPointer, (pointer) => add(pointer));
  }
}

function savedFilterCode(error: CompilerFilterIssue): ReleaseViolation['code'] {
  return error.problem === 'unsupported_query' && error.code === 'out_of_range' ? 'limit' : 'invalid';
}

function visitSubjectIds(value: unknown, pointer: string, add: (pointer: string) => void): void {
  if (typeof value === 'string') {
    if (subjectIdPattern.test(value)) add(pointer);
    return;
  }
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) visitSubjectIds(value[index], at(pointer, index), add);
    return;
  }
  if (!record(value)) return;
  for (const key of Object.keys(value)) visitSubjectIds(value[key], at(pointer, key), add);
}

/** Cheap JSON/collection admission shared by publication's digest-existence probe and validation. */
export function releaseAdmission(value: unknown): ReleaseViolation[] {
  const violations: ReleaseViolation[] = [];
  try {
    const oversized = exceedsSize(value);
    collectionLimits(value, (pointer, code) => violations.push({ pointer, code }));
    if (!violations.length && oversized) violations.push({ pointer: '', code: 'limit' });
  } catch {
    violations.push({ pointer: '', code: 'invalid' });
  }
  return violations.sort((a, b) => (a.pointer < b.pointer ? -1 : a.pointer > b.pointer ? 1 : 0)).slice(0, 64);
}

export function validateRelease(value: unknown, host: CompilerHost): ReleaseViolation[] {
  const violations = new Map<string, ReleaseViolation['code']>();
  const add = (pointer: string, code: ReleaseViolation['code'] = 'invalid') => {
    if (!violations.has(pointer)) violations.set(pointer, code);
  };
  const result = () =>
    [...violations]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .slice(0, 64)
      .map(([pointer, code]) => ({ pointer, code }));
  try {
    for (const violation of releaseAdmission(value)) add(violation.pointer, violation.code);
    if (violations.size) return result();
    // JCS rejects malformed Unicode as well as non-finite JSON numbers.
    canonicalize(value);
    if (record(value) && record(value.libraryProfiles))
      for (const [id, profile] of Object.entries(value.libraryProfiles))
        libraryProgressSemantics(profile, (pointer) => add(at('/libraryProfiles', id) + pointer));
    const schemaValid = validator.Check(value);
    if (!schemaValid) {
      const [, errors] = validator.Errors(value);
      for (const error of errors) {
        if (error.keyword === 'required') {
          for (const member of error.params.requiredProperties) {
            const child = at(error.instancePath, member);
            add(child);
          }
        } else if (error.keyword === 'additionalProperties') {
          for (const member of error.params.additionalProperties) {
            const child = at(error.instancePath, member);
            add(child);
          }
        } else {
          add(error.instancePath);
        }
      }
    }
    if (violations.size || !schemaValid) {
      if (!violations.size) add('');
      return result();
    }
    semantics(value as Release, host, add);
    return result();
  } catch {
    add('');
    return result();
  }
}
