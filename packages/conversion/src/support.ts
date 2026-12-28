import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { bundledRelease } from '@rezics/definitions/bundled';
import { FIELD_GROUPS, SourceSchema, type FieldGroup, type Source } from '@rezics/definitions/bulk';
import { checkMediaImportRequest } from '@rezics/definitions/media-import';
import {
  documentVersion,
  normalizeDocument,
  serializeDocument,
  type DocumentSnapshot,
} from '@rezics/document/snapshot';
import type { SourceVocabularyRequest } from './source-vocabulary.ts';

/** Immutable caller configuration; resolutions and media IDs confer no authority. */
export type ConversionContext = {
  readonly subjectId?: string;
  readonly resolvedReferences?: Readonly<Record<string, string>>;
  readonly mediaIds?: Readonly<Record<string, string>>;
  readonly source?: string;
  /** Caller-owned normalized graph rows and explicit immutable native bindings. */
  readonly sourceVocabulary?: SourceVocabularyRequest;
  /**
   * Admitted sanitized classification facts for `projectSourceClassification`.
   * Public dump fields never populate this; an absent value withholds classification.
   */
  readonly sourceClassification?: unknown;
};

/** Canonical BCP 47 syntax, without source-specific language mappings. */
export function canonicalLanguageTag(tag: string): string | null {
  if (tag.length === 0 || tag.length > 64) return null;
  try {
    return Intl.getCanonicalLocales(tag)[0] ?? null;
  } catch {
    return null;
  }
}

/** Romanized display form: insert or normalize a Latn script subtag. */
export function latinLanguageTag(tag: string): string | null {
  const parts = tag.split('-');
  if (/^[A-Z][a-z]{3}$/u.test(parts[1] ?? '')) parts[1] = 'Latn';
  else parts.splice(1, 0, 'Latn');
  return canonicalLanguageTag(parts.join('-'));
}

const inLanguagePattern = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$/;

/** Semantic language values permit only language, script and region. */
export function inLanguageTag(tag: string): string | null {
  const canonical = canonicalLanguageTag(tag);
  return canonical !== null && canonical !== 'und' && inLanguagePattern.test(canonical) ? canonical : null;
}

const marcLanguageReplacements: Readonly<Record<string, string | null>> = Object.freeze({
  // ISO 639-2 bibliographic codes need terminology equivalents before Intl.
  alb: 'sqi',
  arm: 'hye',
  baq: 'eus',
  bur: 'mya',
  chi: 'zho',
  cze: 'ces',
  dut: 'nld',
  fre: 'fra',
  geo: 'kat',
  ger: 'deu',
  gre: 'ell',
  ice: 'isl',
  mac: 'mkd',
  mao: 'mri',
  may: 'msa',
  per: 'fas',
  rum: 'ron',
  slo: 'slk',
  tib: 'bod',
  wel: 'cym',
  // All discontinued codes in the Library of Congress MARC Code List:
  // https://www.loc.gov/marc/languages/language_code.html
  // Replacements: https://www.loc.gov/marc/isochange_ann.html
  // Later changes: https://www.loc.gov/marc/languages/languagechg.html
  // Aljamía has no language replacement; Eskimo languages split into several codes.
  ajm: null,
  cam: 'khm',
  esk: null,
  esp: 'epo',
  eth: 'gez',
  far: 'fao',
  fri: 'fry',
  gae: 'gla',
  gag: 'glg',
  gal: 'orm',
  gua: 'grn',
  int: 'ina',
  iri: 'gle',
  kus: 'kos',
  lan: 'oci',
  lap: 'smi',
  max: 'glv',
  mla: 'mlg',
  mol: 'ron', // MARC replacement rum, expressed as its terminology equivalent.
  sao: 'smo',
  scc: 'srp',
  scr: 'hrv',
  sho: 'sna',
  snh: 'sin',
  sso: 'sot',
  swz: 'ssw',
  tag: 'tgl',
  taj: 'tgk',
  tar: 'tat',
  tru: 'chk',
  tsw: 'tsn',
});

/** Open Library language identifiers contain lowercase three-letter MARC codes. */
export function marcLanguageTag(code: string): string | null {
  if (code.length !== 3 || !/^[a-z]{3}$/.test(code)) return null;
  const replacement = marcLanguageReplacements[code];
  return replacement === null ? null : inLanguageTag(replacement ?? code);
}

/** Keep this literal aligned with the shipped presentation/core locale files. */
export const platformLabelLanguages: readonly string[] = Object.freeze([
  'de',
  'en',
  'es',
  'fr',
  'ja',
  'ko',
  'zh-Hans',
  'zh-Hant',
]);

const platformLabelPrimaryLanguages = new Set(platformLabelLanguages.map((tag) => tag.split('-')[0]!));

/** Labels retain platform language families and the multilingual default. */
export function labelLanguageTag(tag: string): string | null {
  const canonical = canonicalLanguageTag(tag);
  return canonical !== null && (canonical === 'mul' || platformLabelPrimaryLanguages.has(canonical.split('-')[0]!))
    ? canonical
    : null;
}

// Match the importer's default record budget. No catalogue/history state is retained.
const recordBytes = 2 * 1024 * 1024;
const documentBytes = 32 * 1024;
const hash = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

/** Copy data descriptors once, before canonicalize can invoke any input hooks. */
function jsonSnapshot(input: unknown): unknown {
  let result: unknown;
  let bytes = 0;
  const charge = (size: number) => {
    bytes += size;
    if (bytes > recordBytes) throw new RangeError('Source projection exceeds 2 MiB');
  };
  const stringBytes = (value: string): number => {
    if (!value.isWellFormed()) throw new TypeError('JSON strings must contain valid Unicode');
    if (value.length > recordBytes) throw new RangeError('Source string exceeds 2 MiB');
    return Buffer.byteLength(JSON.stringify(value), 'utf8');
  };
  // A work item names the slot a copied value fills, so no closure is allocated per node.
  type Work = { value: unknown; into: Record<string, unknown> | undefined; key: string } | { leave: object };
  const ancestors = new Set<object>();
  const stack: Work[] = [{ value: input, into: undefined, key: '' }];
  while (stack.length) {
    const work = stack.pop()!;
    if ('leave' in work) {
      ancestors.delete(work.leave);
      continue;
    }
    const { value, into, key: slot } = work;
    const put = (copy: unknown) => {
      if (into) into[slot] = copy;
      else result = copy;
    };
    if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number') {
      if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError('Nonfinite JSON number');
      charge(typeof value === 'string' ? stringBytes(value) : JSON.stringify(value).length);
      put(value);
      continue;
    }
    if (typeof value !== 'object') throw new TypeError('Expected a JSON value');
    if (ancestors.has(value)) throw new TypeError('Circular JSON value');
    const array = Array.isArray(value);
    const prototype = Object.getPrototypeOf(value);
    if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null)
      throw new TypeError('Expected a plain JSON container');
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const keys = Reflect.ownKeys(descriptors);
    const length = array ? (descriptors.length!.value as number) : 0;
    if (array && keys.length !== length + 1) throw new TypeError('Sparse or extended JSON array');
    charge(2 + Math.max(0, keys.length - (array ? 1 : 0) - 1));
    const copy: Record<string, unknown> = array ? [] : Object.create(null);
    put(copy);
    ancestors.add(value);
    stack.push({ leave: value });
    for (const key of keys) {
      if (array && key === 'length') continue;
      if (typeof key !== 'string') throw new TypeError('Symbol JSON key');
      const descriptor = descriptors[key]!;
      if (!descriptor.enumerable || !('value' in descriptor)) throw new TypeError('Expected enumerable JSON data');
      if (array) {
        const index = Number(key);
        if (!Number.isInteger(index) || index < 0 || index >= length || String(index) !== key)
          throw new TypeError('Extended JSON array');
      } else charge(stringBytes(key) + 1);
      stack.push({ value: descriptor.value, into: copy, key });
    }
  }
  return result;
}

/** Callers must whitelist source fields first, excluding converter/target binding data. */
export function sourceDigest(normalizedProjection: unknown): string {
  const text = canonicalize(jsonSnapshot(normalizedProjection));
  if (text === undefined) throw new TypeError('Expected a JSON projection');
  return hash(text);
}

/** Exact nonnegative unitless integer; the decimal spelling is kept, never a float. */
export function exactUnitlessIntegerQuantity(value: string): { amount: string; unit: '1' } | undefined {
  if (!/^(?:0|[1-9][0-9]{0,15})$/u.test(value)) return;
  return { amount: `+${value}`, unit: '1' };
}

/** Decode the two bounded VNDB representations without coercing absent or malformed data. */
export function projectVndbReleaseMinimumAge(
  value: unknown,
  present: boolean,
): {
  sourceValue?: string | number | boolean | null | undefined;
  quantity?: { amount: string; unit: 'http://www.wikidata.org/entity/Q577' };
  diagnostic?:
    | 'missing_minimum_age'
    | 'unknown_minimum_age'
    | 'invalid_minimum_age'
    | 'non_integral_minimum_age'
    | 'out_of_range_minimum_age';
} {
  if (!present) return { diagnostic: 'missing_minimum_age' };
  const sourceValue =
    value === null ||
    typeof value === 'boolean' ||
    (typeof value === 'string' && value.length <= 32 && value.isWellFormed()) ||
    (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER)
      ? value
      : undefined;
  if (value === null) return { sourceValue, diagnostic: 'unknown_minimum_age' };
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)
      return { diagnostic: 'invalid_minimum_age' };
    if (!Number.isInteger(value)) return { sourceValue, diagnostic: 'non_integral_minimum_age' };
    if (value < 0 || value > 18) return { sourceValue, diagnostic: 'out_of_range_minimum_age' };
    return { sourceValue, quantity: { amount: `+${value}`, unit: 'http://www.wikidata.org/entity/Q577' } };
  }
  if (typeof value !== 'string' || value.length > 32 || !value.isWellFormed())
    return { diagnostic: 'invalid_minimum_age' };
  if (/^(?:0|[1-9][0-9]*)$/u.test(value)) {
    const age = Number(value);
    if (age > 18) return { sourceValue, diagnostic: 'out_of_range_minimum_age' };
    return { sourceValue, quantity: { amount: `+${age}`, unit: 'http://www.wikidata.org/entity/Q577' } };
  }
  if (
    /^-?(?:0|[1-9][0-9]*)\.[0-9]+$/u.test(value) &&
    Number.isFinite(Number(value)) &&
    !Number.isInteger(Number(value))
  )
    return { sourceValue, diagnostic: 'non_integral_minimum_age' };
  if (/^-?(?:0|[1-9][0-9]*)$/u.test(value) && Number(value) < 0)
    return { sourceValue, diagnostic: 'out_of_range_minimum_age' };
  return { sourceValue, diagnostic: 'invalid_minimum_age' };
}

/**
 * A pure validator over JSON data that skips bodies it already accepted. Only acceptances are
 * remembered, keyed by the body's canonical JSON text (so member order never matters); callers
 * pass JSON-clean values, and a text budget bounds the memory. A value without JSON text is
 * always checked.
 */
export function rememberAccepted<V>(
  check: (value: V) => readonly unknown[],
  capacity = 64,
  maxTextLength = 8192,
): (value: V) => readonly unknown[] {
  const accepted = new Set<string>();
  return (value) => {
    let key: string | undefined;
    try {
      key = canonicalize(value);
    } catch {
      return check(value);
    }
    if (key === undefined || key.length > maxTextLength) return check(value);
    if (accepted.has(key)) return [];
    const violations = check(value);
    if (violations.length === 0) {
      if (accepted.size >= capacity) accepted.delete(accepted.values().next().value!);
      accepted.add(key);
    }
    return violations;
  };
}

/**
 * A record's cover intent crosses its converter, the media resolver and the journal, in two passes
 * with up to a page of records between them; they share this one memory.
 */
export const checkCoverIntent = rememberAccepted(checkMediaImportRequest, 256);

const patterns = new Map<string, RegExp>();
/** The schema's pattern set is fixed, so each pattern compiles once. */
function compiled(pattern: string): RegExp {
  let expression = patterns.get(pattern);
  if (!expression) {
    expression = new RegExp(pattern, 'u');
    patterns.set(pattern, expression);
  }
  return expression;
}

/** Enforce the current released string/external-id contract; no extra checksum or padding. */
export function matchesReleasedStringValue(propertyId: string, value: string): boolean {
  const property = bundledRelease.properties[propertyId];
  if (!property) return false;
  const schema = property.value as { minLength?: unknown; maxLength?: unknown; pattern?: unknown };
  if (typeof schema.minLength === 'number' && value.length < schema.minLength) return false;
  if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) return false;
  if (typeof schema.pattern === 'string' && compiled(schema.pattern).exec(value)?.[0] !== value) return false;
  return true;
}

export function sourceEnvelope(
  meta: {
    source: string;
    external_id: string;
    record_revision: string | null;
    converter_revision: string;
    digest: string;
  },
  fieldGroup: FieldGroup,
): Source {
  const source: Source = {
    source: meta.source,
    external_id: meta.external_id,
    record_revision: meta.record_revision === null ? 'unversioned' : meta.record_revision,
    converter_revision: meta.converter_revision,
    digest: meta.digest,
    field_group: fieldGroup,
  };
  // Use the portable schema as the authority for sizes and formats.
  for (const key of ['source', 'external_id', 'record_revision', 'converter_revision', 'digest'] as const) {
    const rule = SourceSchema.properties[key] as { minLength?: number; maxLength?: number; pattern?: string };
    const value = source[key];
    if (
      typeof value !== 'string' ||
      value.length < (rule.minLength ?? 0) ||
      value.length > (rule.maxLength ?? Infinity) ||
      (rule.pattern !== undefined && compiled(rule.pattern).exec(value)?.[0] !== value)
    )
      throw new TypeError(`Invalid source ${key}`);
  }
  if (!FIELD_GROUPS.includes(fieldGroup)) throw new TypeError('Invalid source field_group');
  return source;
}

/** Hash an unambiguous bounded JSON tuple once; never use randomness or time. */
export function commandKey(parts: readonly string[]): string {
  const snapshot = jsonSnapshot(parts);
  if (!Array.isArray(snapshot) || !snapshot.every((part) => typeof part === 'string'))
    throw new TypeError('Command key parts must be strings');
  return hash(canonicalize(snapshot)!);
}

/** Syntax only; the fetching service must also validate resolved addresses and redirects. */
export function safeSourceUrl(url: unknown, hosts: readonly string[]): string {
  if (
    typeof url !== 'string' ||
    !url.isWellFormed() ||
    Buffer.byteLength(url, 'utf8') > 2048 ||
    /[\u0000-\u0020\u007f-\u009f\\]/u.test(url) ||
    url.trim() !== url
  )
    throw new TypeError('Invalid source URL');
  // Inspect the original authority too: URL parsing otherwise hides explicit :443 ports.
  const authority = /^https:\/\/([^/?#]+)(?:[/?#]|$)/u.exec(url)?.[1];
  if (!authority || /[@:%]/u.test(authority))
    throw new TypeError('Expected an HTTPS hostname without credentials or port');
  const parsed = new URL(url);
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    parsed.port ||
    authority.toLowerCase() !== parsed.hostname ||
    !hosts.includes(parsed.hostname)
  )
    throw new TypeError('Source hostname is not allowed');
  return parsed.href;
}

/** Public website citations only; these URLs are never fetched by conversion. */
export function sourceWebsiteUrl(value: string): string {
  try {
    const host = new URL(value).hostname;
    if (value.length > 1500 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u.test(host))
      throw new TypeError('Invalid external website URL');
    return safeSourceUrl(value, [host]);
  } catch {
    throw new TypeError('Invalid external website URL');
  }
}

const documents = new Map<string, DocumentSnapshot>();
const documentCapacity = 64;

/**
 * A literal paragraph preserves CR/LF and Markdown syntax without interpreting either. Snapshots
 * are deeply frozen, so a record's repeated conversions share one normalized document.
 */
export function textDocument(text: string): DocumentSnapshot {
  const known = typeof text === 'string' ? documents.get(text) : undefined;
  if (known) return known;
  const snapshot = buildTextDocument(text);
  if (documents.size >= documentCapacity) documents.delete(documents.keys().next().value!);
  documents.set(text, snapshot);
  return snapshot;
}

function buildTextDocument(text: string): DocumentSnapshot {
  if (typeof text !== 'string' || !text.isWellFormed()) throw new TypeError('Expected valid Unicode text');
  if (Buffer.byteLength(text, 'utf8') > documentBytes) throw new RangeError('Text exceeds 32 KiB');
  const snapshot = normalizeDocument({
    version: documentVersion,
    profile: 'text',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: `text-${hash(text)}` },
          ...(text ? { content: [{ type: 'text', text }] } : {}),
        },
      ],
    },
  });
  if (Buffer.byteLength(serializeDocument(snapshot), 'utf8') > documentBytes)
    throw new RangeError('Text snapshot exceeds 32 KiB');
  return snapshot;
}

/** Exact source-context tuple syntax; this carries no native authority. */
export function reviewedReferenceKey(schemeURI: string, literal: string): string {
  if (!schemeURI.isWellFormed() || !literal.isWellFormed()) throw new TypeError('Invalid reviewed reference');
  const key = `v1:${JSON.stringify([schemeURI, literal])}`;
  if (key.length > 255 || Buffer.byteLength(key, 'utf8') > 255)
    throw new TypeError('Reviewed reference exceeds its bound');
  return key;
}

export const bangumiPublicTagScheme = 'https://rezics.com/schemes/bangumi/public-tags';
export type VndbPublicTagCategory = 'cont' | 'ero' | 'tech';
export const vndbPublicTagScheme = (category: VndbPublicTagCategory) =>
  `https://rezics.com/schemes/vndb/public-tags/${category}`;
export const vndbPublicTagConceptUri = (category: VndbPublicTagCategory, code: string) =>
  `${vndbPublicTagScheme(category)}/${code}`;
export const vndbPublicTagTaxonomy = (category: VndbPublicTagCategory) => `vndb.tag.${category}`;

export const vndbReleasePlatformSchemeUri = 'https://vndb.org/releases/platforms';
export const vndbReleasePlatformTaxonomy = 'vndb.releases.platform';
export const vndbReleasePlatformConceptUri = (code: string) => `${vndbReleasePlatformSchemeUri}/${code}`;
export const vndbReleaseMediumSchemeUri = 'https://vndb.org/releases/media';
export const vndbReleaseMediumTaxonomy = 'vndb.releases.media';
export const vndbReleaseMediumConceptUri = (code: string) => `${vndbReleaseMediumSchemeUri}/${code}`;
export const vndbReleaseMediumCodes: ReadonlySet<string> = new Set([
  'blr',
  'mrt',
  'cas',
  'cd',
  'dc',
  'dvd',
  'flp',
  'gdr',
  'in',
  'mem',
  'nod',
  'umd',
  'otc',
]);
