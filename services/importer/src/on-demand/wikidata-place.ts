import { createHash } from 'node:crypto';
import { acquireSource, type AcquisitionOptions } from './acquire.ts';
import { isObject, OnDemandInputError, RECORD_BYTE_LIMIT } from './input.ts';

export const WIKIDATA_PLACE_LICENSE = 'CC0-1.0';
const converterRevision = 'wikidata-place@1';
const itemId = /^Q[1-9][0-9]{0,15}$/u;
const claimId = /^Q[1-9][0-9]{0,15}\$[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const languageTag = /^[a-z0-9]{1,8}(?:-[a-z0-9]{1,8}){0,7}$/iu;
const controls = /[\u0000-\u001f\u007f-\u009f]/u;
const earth = 'http://www.wikidata.org/entity/Q2';
const gregorian = 'http://www.wikidata.org/entity/Q1985727';
const metresPerDegree = 111_196;

export type WikidataPlaceKind = 'country' | 'administrativeArea' | 'city' | 'venue' | 'place' | 'address';
export type WikidataPlaceAcquisitionOptions = AcquisitionOptions & { languages?: readonly string[] };
type WikidataPlaceClaim = Readonly<{ externalId: string; claimId: string }>;
type LocalizedText = Readonly<{ language: string; value: string }>;
type Property = 'P31' | 'P131' | 'P17' | 'P6375' | 'P281' | 'P625' | 'P429';
type Gap = Readonly<{
  property: Property;
  claimId: string;
  reason: 'historical-or-qualified' | 'unsupported-value' | 'postal-code-conflict';
}>;

export type WikidataPlaceRecord = Readonly<{
  source: {
    source: 'wikidata';
    external_id: string;
    record_revision: string;
    digest: string;
    converter_revision: typeof converterRevision;
    field_group: 'facts';
  };
  citation: string;
  kind: WikidataPlaceKind;
  names: readonly (LocalizedText & { kind: 'primary' | 'alias' })[];
  parents: readonly WikidataPlaceClaim[];
  countries: readonly WikidataPlaceClaim[];
  japanMunicipalityCodes?: readonly { code: string; claimId: string }[];
  address?: { lines: readonly LocalizedText[]; postalCode?: string };
  points: readonly { coordinates: [number, number]; accuracyMeters: number | null; claimId: string }[];
  gaps: readonly Gap[];
}>;

type Claim = { id: string; value: unknown };

function requireItemId(value: string): void {
  if (typeof value !== 'string' || !itemId.test(value)) throw new OnDemandInputError('Expected a Wikidata item ID.');
}

function entityUrl(id: string): string {
  return `https://www.wikidata.org/wiki/Special:EntityData/${id}.json`;
}

function asItemId(value: unknown): string | null {
  if (!isObject(value) || value['entity-type'] !== 'item' || typeof value.id !== 'string' || !itemId.test(value.id))
    return null;
  if (value['numeric-id'] !== undefined && value['numeric-id'] !== Number(value.id.slice(1))) return null;
  return value.id;
}

function text(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' &&
    value.isWellFormed() &&
    !controls.test(value) &&
    value.trim().length > 0 &&
    value.length <= max
  );
}

function localized(value: unknown, field: 'value' | 'text', maximum: number): LocalizedText | null {
  if (!isObject(value)) return null;
  const name = value[field];
  const language = value.language;
  if (!text(language, 63) || !languageTag.test(language) || !text(name, maximum)) return null;
  return { language, value: name };
}

function validDay(day: string): boolean {
  const millis = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 10) === day;
}

/** An unqualified claim or one exact start day already reached by the source revision. */
function isCurrent(qualifiers: unknown, modified: unknown): boolean {
  if (qualifiers === undefined) return true;
  if (!isObject(qualifiers)) return false;
  const keys = Object.keys(qualifiers);
  if (keys.length === 0) return true;
  if (keys.length !== 1 || keys[0] !== 'P580' || typeof modified !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u.test(modified)) return false;
  const revisionDay = modified.slice(0, 10);
  if (!validDay(revisionDay) || !Number.isFinite(Date.parse(modified))) return false;
  const starts = qualifiers.P580;
  if (!Array.isArray(starts) || starts.length !== 1) return false;
  const start: unknown = starts[0];
  if (!isObject(start) || start.property !== 'P580' || start.snaktype !== 'value' || !isObject(start.datavalue))
    return false;
  const value = start.datavalue.value;
  if (
    !isObject(value) ||
    start.datavalue.type !== 'time' ||
    typeof value.time !== 'string' ||
    value.calendarmodel !== gregorian ||
    value.precision !== 11 ||
    value.timezone !== 0 ||
    value.before !== 0 ||
    value.after !== 0
  )
    return false;
  const day = /^\+(\d{4}-\d{2}-\d{2})T00:00:00Z$/u.exec(value.time)?.[1];
  return day !== undefined && validDay(day) && day <= revisionDay;
}

function currentClaims(entity: Record<string, unknown>, property: Property, gaps: Gap[]): Claim[] {
  if (!isObject(entity.claims)) throw new OnDemandInputError('Expected Wikidata entity claims.');
  const raw = entity.claims[property];
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new OnDemandInputError('Expected Wikidata claim statements.');
  const result: Claim[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const statement: unknown = entry;
    if (
      !isObject(statement) ||
      typeof statement.id !== 'string' ||
      !claimId.test(statement.id) ||
      statement.id.split('$', 1)[0]?.toUpperCase() !== entity.id ||
      seen.has(statement.id.toLowerCase())
    )
      throw new OnDemandInputError('Expected an exact Wikidata claim identity.');
    const id = statement.id;
    seen.add(id.toLowerCase());
    if (statement.rank === 'deprecated') continue;
    if (!isCurrent(statement.qualifiers, entity.modified)) {
      gaps.push({ property, claimId: id, reason: 'historical-or-qualified' });
      continue;
    }
    const snak = statement.mainsnak;
    if (
      (statement.rank === 'normal' || statement.rank === 'preferred') &&
      isObject(snak) &&
      snak.property === property &&
      snak.snaktype === 'value' &&
      isObject(snak.datavalue) &&
      Object.hasOwn(snak.datavalue, 'value')
    ) {
      result.push({ id, value: snak.datavalue.value });
    } else {
      gaps.push({ property, claimId: id, reason: 'unsupported-value' });
    }
  }
  return result;
}

const geographicClasses: readonly (readonly [WikidataPlaceKind, readonly string[]])[] = [
  ['country', ['Q6256', 'Q3624078']],
  ['administrativeArea', ['Q56061', 'Q3455524', 'Q124313007', 'Q5327704', 'Q5327369', 'Q34876', 'Q7275']],
  ['city', ['Q515', 'Q1549591', 'Q200250', 'Q494721']],
  ['venue', ['Q17350442', 'Q483110', 'Q1049757', 'Q625797', 'Q24354']],
  ['address', ['Q319608']],
  ['place', ['Q2221906', 'Q486972', 'Q41176', 'Q811979']],
];

function placeKind(classes: readonly Claim[]): WikidataPlaceKind {
  const ids = new Set(classes.map(({ value }) => asItemId(value)));
  // Tokyo's metropolitan prefecture encompasses more than its urban area.
  for (const [kind, classIds] of geographicClasses) {
    if (classIds.some((id) => ids.has(id))) return kind;
  }
  throw new OnDemandInputError('The Wikidata entity has no supported current geographic class.');
}

function namesOf(
  entity: Record<string, unknown>,
  languages: readonly string[] | undefined,
): WikidataPlaceRecord['names'] {
  if (!isObject(entity.labels) || !isObject(entity.aliases))
    throw new OnDemandInputError('Expected Wikidata labels and aliases.');
  if (
    languages !== undefined &&
    (!Array.isArray(languages) ||
      languages.length === 0 ||
      languages.length > 64 ||
      languages.some((language) => typeof language !== 'string' || !languageTag.test(language)))
  )
    throw new OnDemandInputError('Expected exact Wikidata language tags.');
  const selected = languages === undefined ? null : new Set(languages);
  const names: (LocalizedText & { kind: 'primary' | 'alias' })[] = [];
  const seen = new Set<string>();
  function add(raw: unknown, language: string, kind: 'primary' | 'alias') {
    if (selected && !selected.has(language)) return;
    const name = localized(raw, 'value', 360);
    if (!name || name.language !== language) return;
    const key = `${kind}\0${name.language}\0${name.value}`;
    if (seen.has(key)) return;
    seen.add(key);
    names.push({ ...name, kind });
  }
  for (const [language, value] of Object.entries(entity.labels)) add(value, language, 'primary');
  for (const [language, value] of Object.entries(entity.aliases)) {
    if (Array.isArray(value)) for (const alias of value) add(alias, language, 'alias');
  }
  if (!names.some(({ kind }) => kind === 'primary'))
    throw new OnDemandInputError('The Wikidata place has no supported primary name.');
  if (names.length > 64) throw new OnDemandInputError('Select exact languages to retain at most 64 Wikidata names.');
  return names;
}

function values<T>(claims: readonly Claim[], property: Property, gaps: Gap[], map: (claim: Claim) => T | null): T[] {
  const results: T[] = [];
  for (const claim of claims) {
    const value = map(claim);
    if (value === null) gaps.push({ property, claimId: claim.id, reason: 'unsupported-value' });
    else results.push(value);
  }
  return results;
}

function referenceOf({ value, id }: Claim): WikidataPlaceClaim | null {
  const externalId = asItemId(value);
  return externalId ? { externalId, claimId: id } : null;
}

function pointOf({ value, id }: Claim): WikidataPlaceRecord['points'][number] | null {
  if (!isObject(value) || value.globe !== earth) return null;
  const { latitude, longitude, precision } = value;
  if (
    typeof latitude !== 'number' ||
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    typeof longitude !== 'number' ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180
  )
    return null;
  const accuracyMeters =
    typeof precision === 'number' && Number.isFinite(precision) && precision > 0 && precision <= 180
      ? precision * metresPerDegree
      : null;
  return { coordinates: [longitude, latitude], accuracyMeters, claimId: id };
}

function addressOf(entity: Record<string, unknown>, gaps: Gap[]): WikidataPlaceRecord['address'] {
  const lines = values(currentClaims(entity, 'P6375', gaps), 'P6375', gaps, ({ value }) =>
    localized(value, 'text', 360),
  );
  const codes = values(currentClaims(entity, 'P281', gaps), 'P281', gaps, ({ id, value }) =>
    text(value, 40) ? { id, value } : null,
  );
  const distinctCodes = new Set(codes.map(({ value }) => value));
  if (distinctCodes.size > 1) {
    for (const { id } of codes) gaps.push({ property: 'P281', claimId: id, reason: 'postal-code-conflict' });
  }
  const postalCode = distinctCodes.size === 1 ? codes[0]?.value : undefined;
  return lines.length || postalCode ? { lines, ...(postalCode ? { postalCode } : {}) } : undefined;
}

/** Convert one exact CC0 entity snapshot. Keep upstream references and geometry alternatives for review. */
export function readWikidataPlace(input: {
  externalId: string;
  text: string;
  sha256?: string;
  /** Use the same exact language selection when retrying an import. */
  languages?: readonly string[];
}): WikidataPlaceRecord {
  const { externalId, sha256 } = input;
  requireItemId(externalId);
  if (typeof input.text !== 'string' || !input.text.isWellFormed() || Buffer.byteLength(input.text) > RECORD_BYTE_LIMIT)
    throw new OnDemandInputError('Expected a Wikidata JSON record of at most 1 MiB.');
  const digest = createHash('sha256').update(input.text).digest('hex');
  if (sha256 !== undefined && sha256 !== digest) throw new OnDemandInputError('Wikidata record digest did not match.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(input.text);
  } catch {
    throw new OnDemandInputError('Expected a Wikidata JSON record.');
  }
  const entity =
    isObject(parsed) && isObject(parsed.entities) && Object.keys(parsed.entities).length === 1
      ? parsed.entities[externalId]
      : parsed;
  if (!isObject(entity) || entity.id !== externalId || entity.type !== 'item' || entity.missing !== undefined)
    throw new OnDemandInputError('Wikidata item identity did not match.');
  const revision = entity.lastrevid;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision <= 0)
    throw new OnDemandInputError('Expected the exact Wikidata entity revision.');
  const gaps: Gap[] = [];
  const kind = placeKind(currentClaims(entity, 'P31', gaps));
  const parents = values(currentClaims(entity, 'P131', gaps), 'P131', gaps, (claim) => {
    const parent = referenceOf(claim);
    return parent?.externalId === externalId ? null : parent;
  });
  const countries = values(currentClaims(entity, 'P17', gaps), 'P17', gaps, referenceOf);
  const japanMunicipalityCodes = values(currentClaims(entity, 'P429', gaps), 'P429', gaps, ({ id, value }) =>
    typeof value === 'string' && /^[0-9]{6}$/u.test(value) ? { code: value, claimId: id } : null,
  );
  const address = addressOf(entity, gaps);
  const points = values(currentClaims(entity, 'P625', gaps), 'P625', gaps, pointOf);
  if (
    parents.length > 12 ||
    countries.length > 12 ||
    japanMunicipalityCodes.length > 12 ||
    points.length > 12 ||
    (address?.lines.length ?? 0) > 16 ||
    gaps.length > 64
  )
    throw new OnDemandInputError('The Wikidata geographic evidence exceeds the review envelope.');
  return {
    source: {
      source: 'wikidata',
      external_id: externalId,
      record_revision: String(revision),
      digest,
      converter_revision: converterRevision,
      field_group: 'facts',
    },
    citation: `${entityUrl(externalId)}?revision=${revision}`,
    kind,
    names: namesOf(entity, input.languages),
    parents,
    countries,
    ...(japanMunicipalityCodes.length ? { japanMunicipalityCodes } : {}),
    ...(address ? { address } : {}),
    points,
    gaps,
  };
}

export async function acquireWikidataPlace(
  id: string,
  options: WikidataPlaceAcquisitionOptions = {},
): Promise<WikidataPlaceRecord> {
  requireItemId(id);
  const { languages, ...acquisition } = options;
  const source = await acquireSource({ url: entityUrl(id), recordId: id }, acquisition);
  return readWikidataPlace({
    externalId: id,
    text: source.text,
    sha256: source.sha256,
    ...(languages === undefined ? {} : { languages }),
  });
}
