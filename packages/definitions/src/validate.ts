import {
  COLLECTION_TYPE,
  effectiveRelationTargets,
  isGameReleaseWorkLink,
  MAX_SLOT_SELECTION,
  statementRelationSlot,
  type PropertyDefinition,
  type Release,
} from './portable.ts';
import { Compile } from 'typebox/schema';
import { checkDocument, documentContainsMedia, serializeDocument } from '@rezics/document/snapshot';
import spdxLicenseIds from 'spdx-license-ids';
import { catalogueDestinationUrl, catalogueWebUrl, isGameDestinationProperty } from './game-destinations.ts';
import { isPostPlacement, aboutPostPath, aboutPostStatement } from './about-post.ts';
import { checkEventCreation, checkEventStatement } from './event-admission.ts';
import { checkGameRequirement } from './game-requirements-admission.ts';
import { catalogueWatchUrl } from './watch-url.ts';

export { catalogueWatchUrl };

export type Violation = {
  pointer: string;
  code: 'required' | 'unknown_field' | 'invalid_type' | 'invalid_format' | 'out_of_range' | 'unsupported';
};

const languagePattern = /^[a-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/;
const routedTarget = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
const own = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const pointer = (base: string, part: string | number) =>
  `${base}/${String(part).replaceAll('~', '~0').replaceAll('/', '~1')}`;

export const MAX_SUBJECT_SOURCE_UNITS = 512;
export const SUBJECT_TERM_FIELDS = ['labels', 'descriptions', 'aliases'] as const;
type SubjectTerms = Record<(typeof SUBJECT_TERM_FIELDS)[number], Readonly<Record<string, unknown>>>;

/** Each changed field and language needs one source entry, including a deletion or an entire alias list. */
export function subjectTermChanges(current: SubjectTerms, next: SubjectTerms) {
  let count = 0;
  let overflow: Violation | undefined;
  const changes: { field: keyof SubjectTerms; languages: string[] }[] = [];
  for (const field of SUBJECT_TERM_FIELDS) {
    const before = current[field];
    const after = next[field];
    const languages = [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((language) => JSON.stringify(before[language]) !== JSON.stringify(after[language]))
      .sort();
    if (!overflow && count + languages.length > MAX_SUBJECT_SOURCE_UNITS) {
      const language = languages[MAX_SUBJECT_SOURCE_UNITS - count]!;
      overflow = { pointer: pointer(`/${field}`, language), code: 'out_of_range' };
    }
    count += languages.length;
    if (languages.length) changes.push({ field, languages });
  }
  return { changes, count, overflow };
}

export function checkSubjectStructure(input: unknown, release?: Pick<Release, 'properties'>) {
  const errors: Violation[] = [];
  const add = (at: string, code: Violation['code']) => {
    if (errors.length < 16) errors.push({ pointer: at, code });
  };
  const fields = (obj: Record<string, unknown>, allowed: string[], base: string) => {
    for (const key of Object.keys(obj)) if (!allowed.includes(key)) add(pointer(base, key), 'unknown_field');
  };
  if (!isObject(input)) {
    return { violations: [{ pointer: '', code: 'invalid_type' } as Violation], terms: [], aliasTerms: [], drafts: [] };
  }
  fields(input, ['type', 'labels', 'descriptions', 'aliases', 'statements'], '');
  // Library creates the Subject together with its owner, audience and member authority.
  if (input.type === COLLECTION_TYPE) add('/type', 'unsupported');
  const terms: { kind: 'label' | 'description'; language: string; body: string }[] = [];
  const aliasTerms: { language: string; body: string }[] = [];
  const termMap = (key: 'labels' | 'descriptions' | 'aliases') => {
    const raw = input[key];
    if (raw === undefined) return;
    if (!isObject(raw)) {
      add(`/${key}`, 'invalid_type');
      return;
    }
    for (const [lang, value] of Object.entries(raw)) {
      const at = `/${key}/${lang.replaceAll('~', '~0').replaceAll('/', '~1')}`;
      if (!languagePattern.test(lang)) {
        add(at, 'invalid_format');
        continue;
      }
      if (key === 'aliases') {
        if (!Array.isArray(value)) {
          add(at, 'invalid_type');
          continue;
        }
        if (value.length > 32) add(at, 'out_of_range');
        const seen = new Set<string>();
        value.forEach((item, i) => {
          if (typeof item !== 'string') {
            add(pointer(at, i), 'invalid_type');
            return;
          }
          if (item.length < 1 || item.length > 250 || item.trim() !== item)
            add(pointer(at, i), item.length > 250 ? 'out_of_range' : 'invalid_format');
          if (seen.has(item)) add(pointer(at, i), 'invalid_format');
          seen.add(item);
          aliasTerms.push({ language: lang, body: item });
        });
      } else {
        if (typeof value !== 'string') {
          add(at, 'invalid_type');
          continue;
        }
        if (value.length < 1 || value.length > 250) add(at, value.length > 250 ? 'out_of_range' : 'invalid_format');
        else if (value.trim() !== value) add(at, 'invalid_format');
        terms.push({ kind: key === 'labels' ? 'label' : 'description', language: lang, body: value });
      }
    }
  };
  termMap('labels');
  termMap('descriptions');
  termMap('aliases');
  if (!isObject(input.labels) || Object.keys(input.labels).length === 0) add('/labels', 'required');

  type StatementDraft = {
    property: string;
    rank: string;
    value: unknown;
    qualifiers: unknown[];
    references: { parts: unknown[] }[];
  };
  const drafts: { property: string; entries: StatementDraft[] }[] = [];
  const validateSnak = (raw: unknown, at: string, expected?: string): unknown => {
    if (!isObject(raw)) {
      add(at, 'invalid_type');
      return null;
    }
    fields(raw, ['property', 'value'], at);
    if (!isObject(raw.property)) {
      add(`${at}/property`, 'invalid_type');
      return null;
    }
    fields(raw.property, ['id'], `${at}/property`);
    const id = raw.property.id;
    if (typeof id !== 'string') {
      add(`${at}/property/id`, 'invalid_type');
      return null;
    }
    if (expected && id !== expected) add(`${at}/property/id`, 'invalid_format');
    const val = raw.value;
    if (!isObject(val) || typeof val.type !== 'string' || !['value', 'somevalue', 'novalue'].includes(val.type)) {
      add(`${at}/value`, 'invalid_format');
      return null;
    }
    fields(val, val.type === 'value' ? ['type', 'content'] : ['type'], `${at}/value`);
    if (val.type === 'value') {
      if (!own(val, 'content')) add(`${at}/value/content`, 'required');
      else if (val.content === undefined) add(`${at}/value/content`, 'invalid_type');
    } else if (own(val, 'content')) add(`${at}/value/content`, 'unknown_field');
    if (val.type === 'value')
      for (const error of valueLimits(val.content, `${at}/value/content`)) add(error.pointer, error.code);
    return { property: id, value: val };
  };
  if (input.statements !== undefined) {
    if (!isObject(input.statements)) add('/statements', 'invalid_type');
    else
      for (const [prop, list] of Object.entries(input.statements)) {
        const at = `/statements/${prop.replaceAll('~', '~0').replaceAll('/', '~1')}`;
        if (!Array.isArray(list)) {
          add(at, 'invalid_type');
          continue;
        }
        const entries: StatementDraft[] = [];
        list.forEach((entry, i) => {
          const path = pointer(at, i);
          if (!isObject(entry)) {
            add(path, 'invalid_type');
            return;
          }
          fields(entry, ['property', 'value', 'rank', 'qualifiers', 'references'], path);
          const snak = validateSnak({ property: entry.property, value: entry.value }, path, prop) as {
            property: string;
            value: unknown;
          } | null;
          const rank = entry.rank === undefined ? 'normal' : entry.rank;
          if (typeof rank !== 'string') add(`${path}/rank`, 'invalid_type');
          else if (!['normal', 'preferred', 'deprecated'].includes(rank)) add(`${path}/rank`, 'invalid_format');
          const qualifiers: unknown[] = [];
          if (entry.qualifiers !== undefined) {
            if (!Array.isArray(entry.qualifiers)) add(`${path}/qualifiers`, 'invalid_type');
            else {
              if (entry.qualifiers.length > 16) add(`${path}/qualifiers`, 'out_of_range');
              entry.qualifiers.forEach((q, n) => qualifiers.push(validateSnak(q, `${path}/qualifiers/${n}`)));
            }
          }
          const references: { parts: unknown[] }[] = [];
          if (entry.references !== undefined) {
            if (!Array.isArray(entry.references)) add(`${path}/references`, 'invalid_type');
            else {
              if (entry.references.length > 16) add(`${path}/references`, 'out_of_range');
              entry.references.forEach((ref, n) => {
                const refPath = `${path}/references/${n}`;
                if (!isObject(ref)) {
                  add(refPath, 'invalid_type');
                  return;
                }
                fields(ref, ['parts'], refPath);
                if (!Array.isArray(ref.parts) || ref.parts.length < 1 || ref.parts.length > 16)
                  add(`${refPath}/parts`, 'out_of_range');
                const parts: unknown[] = [];
                if (Array.isArray(ref.parts))
                  ref.parts.forEach((part, j) => parts.push(validateSnak(part, `${refPath}/parts/${j}`)));
                references.push({ parts });
              });
            }
          }
          if (snak && typeof rank === 'string')
            entries.push({ property: prop, rank, value: snak.value, qualifiers, references });
        });
        // Preflight counts all facts. The selected release determines which statements share a slot.
        if (release && entries.length > MAX_SLOT_SELECTION) {
          const relation = release.properties[prop]?.relation;
          const selections = new Map<string, number>();
          for (const entry of entries) {
            const holder = typeof input.type === 'string' ? input.type : undefined;
            const key = JSON.stringify(statementRelationSlot(prop, relation, entry, routedTarget, holder) ?? {});
            const count = (selections.get(key) ?? 0) + 1;
            selections.set(key, count);
            if (count === MAX_SLOT_SELECTION + 1) add(at, 'out_of_range');
          }
        }
        drafts.push({ property: prop, entries });
      }
  }
  const count = terms.length + aliasTerms.length + drafts.reduce((sum, group) => sum + group.entries.length, 0);
  if (!errors.length && count > 512) add('', 'out_of_range');
  return { violations: errors, terms, aliasTerms, drafts };
}

const pointerPattern = /^(?:\/(?:[^~/]|~[01])*)*$/;
export type RawIssue = {
  keyword?: unknown;
  instancePath?: unknown;
  params?: unknown;
};

function escapePointerSegment(segment: string): string {
  return segment.replace(/~/g, '~0').replace(/\//g, '~1');
}

function appendPointer(pointer: string, segment: string): string {
  return `${pointer}/${escapePointerSegment(segment)}`;
}

export function issuePointers(issue: RawIssue): { pointer: string; code: Violation['code'] }[] {
  const keyword = issue.keyword;
  const pointer =
    typeof issue.instancePath === 'string' && pointerPattern.test(issue.instancePath) ? issue.instancePath : '';
  const params =
    typeof issue.params === 'object' && issue.params !== null ? (issue.params as Record<string, unknown>) : {};
  if (keyword === 'required') {
    const names = Array.isArray(params.requiredProperties)
      ? params.requiredProperties
      : [params.missingProperty ?? params.required];
    return names
      .filter((name): name is string => typeof name === 'string')
      .map((name) => ({ pointer: appendPointer(pointer, name), code: 'required' }));
  }
  if (keyword === 'additionalProperties') {
    const names = Array.isArray(params.additionalProperties)
      ? params.additionalProperties
      : [params.additionalProperty ?? params.propertyName];
    return names
      .filter((name): name is string => typeof name === 'string')
      .map((name) => ({ pointer: appendPointer(pointer, name), code: 'unknown_field' }));
  }
  if (typeof keyword !== 'string') return [];
  if (keyword === 'type') return [{ pointer, code: 'invalid_type' }];
  if (
    [
      'minimum',
      'maximum',
      'exclusiveMinimum',
      'exclusiveMaximum',
      'minLength',
      'maxLength',
      'minItems',
      'maxItems',
    ].includes(keyword)
  )
    return [{ pointer, code: 'out_of_range' }];
  if (['pattern', 'format', 'const', 'enum', 'multipleOf'].includes(keyword))
    return [{ pointer, code: 'invalid_format' }];
  return [];
}

export type ItemTarget = { pointer: string; id: string; targets: readonly string[] };

const licenceIds = new Set(spdxLicenseIds);
const authoredDocument = Compile({
  type: 'object',
  required: ['document', 'licence', 'language'],
  additionalProperties: false,
  properties: {
    document: {},
    licence: { type: 'string', minLength: 1, maxLength: 128 },
    language: { type: 'string', minLength: 1, maxLength: 128 },
  },
});

const validators = new WeakMap<object, Map<string, ReturnType<typeof Compile>>>();
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const at = (pointer: string, key: string | number) =>
  `${pointer}/${String(key).replaceAll('~', '~0').replaceAll('/', '~1')}`;

function validator(release: Pick<Release, 'properties'>, id: string, property: PropertyDefinition) {
  let properties = validators.get(release);
  if (!properties) {
    properties = new Map();
    validators.set(release, properties);
  }
  let compiled = properties.get(id);
  if (!compiled) {
    compiled = Compile(property.value);
    properties.set(id, compiled);
  }
  return compiled;
}

// Keep the significant digits and decimal point position separate, including for
// bounds that String(number) writes in scientific notation. Amounts stay strings.
function decimal(value: string) {
  const [coefficient, exponent = '0'] = value.toLowerCase().split('e');
  const unsigned = coefficient!.replace(/^[+-]/, '');
  const point = unsigned.indexOf('.');
  const digits = unsigned.replace('.', '').replace(/^0+/, '');
  const leading = unsigned.replace('.', '').length - digits.length;
  return {
    negative: coefficient!.startsWith('-') && digits.length > 0,
    digits,
    position: (point === -1 ? unsigned.length : point) - leading + Number(exponent),
  };
}

function compareDecimal(left: string, right: string): number {
  const a = decimal(left);
  const b = decimal(right);
  if (a.negative !== b.negative) return a.negative ? -1 : 1;
  let magnitude = 0;
  if (!a.digits.length || !b.digits.length) magnitude = Math.sign(a.digits.length - b.digits.length);
  else if (a.position !== b.position) magnitude = Math.sign(a.position - b.position);
  else {
    const length = Math.max(a.digits.length, b.digits.length);
    const x = a.digits.padEnd(length, '0');
    const y = b.digits.padEnd(length, '0');
    magnitude = x === y ? 0 : x < y ? -1 : 1;
  }
  return a.negative ? -magnitude : magnitude;
}

function dateExists(time: string, precision: number, calendarmodel: unknown): boolean {
  const match = /^([+-])([0-9]{4,})-([0-9]{2})-([0-9]{2})T00:00:00Z$/.exec(time);
  if (!match || !/[1-9]/.test(match[2]!)) return false;
  const month = Number(match[3]);
  const day = Number(match[4]);
  if (precision === 9) return month === 0 && day === 0;
  if (month < 1 || month > 12) return false;
  if (precision === 10) return day === 0;
  // Divisibility by 400, 100 and 4 depends only on the last four year digits.
  const year = Number(match[2]!.slice(-4));
  const gregorianYear = match[1] === '-' ? 1 - year : year;
  const leap =
    calendarmodel === 'http://www.wikidata.org/entity/Q1985786'
      ? year % 4 === 0
      : gregorianYear % 4 === 0 && (gregorianYear % 100 !== 0 || gregorianYear % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return precision === 11 && day >= 1 && day <= days[month - 1]!;
}

export function checkSubjectRelease(
  input: unknown,
  release: Pick<Release, 'properties'> & Partial<Pick<Release, 'types'>>,
  rejectContent?: (property: PropertyDefinition, primary: boolean) => boolean,
  catalogueOnly = false,
  authoredDocuments = false,
  allowUnknownReferences = false,
): { violations: Violation[]; items: ItemTarget[] } {
  const violations: Violation[] = [];
  const items: ItemTarget[] = [];
  const result = { violations, items };
  const add = (pointer: string, code: Violation['code']) => {
    if (violations.length < 16) violations.push({ pointer, code });
  };
  if (!record(input)) return result;
  if (!catalogueOnly && input.type === undefined) add('/type', 'required');
  else if (!catalogueOnly && typeof input.type !== 'string') add('/type', 'invalid_type');
  else if (!catalogueOnly && (!release.types || !Object.hasOwn(release.types, input.type as string)))
    add('/type', 'unsupported');
  if (violations.length) return result;
  const type = catalogueOnly ? undefined : release.types![input.type as string]!;
  if (!record(input.statements)) return result;
  if (!catalogueOnly && (input.type === 'schema:Event' || type?.bases?.includes('schema:Event')))
    checkEventCreation(input.statements, add);

  const sourceUrl = (content: unknown): boolean => {
    if (typeof content !== 'string' || !/^https?:\/\//iu.test(content) || /[\u0000-\u0020\u007f-\u009f]/u.test(content))
      return false;
    const url = URL.parse(content);
    return url !== null && !url.username && !url.password;
  };
  let watchUrls: Set<string> | undefined;
  const checkValue = (
    raw: Record<string, unknown>,
    property: PropertyDefinition,
    id: string,
    path: string,
    primary = false,
  ) => {
    if (!record(raw.value) || raw.value.type !== 'value' || !Object.hasOwn(raw.value, 'content')) return;
    const content = raw.value.content;
    const pointer = `${path}/value/content`;
    if (rejectContent?.(property, primary)) {
      add(pointer, 'unsupported');
      return;
    }
    const limits = valueLimits(content, pointer);
    if (limits.length) {
      for (const error of limits) add(error.pointer, error.code);
      return;
    }
    const authored = authoredDocuments && property.datatype === 'document';
    const compiled = authored ? authoredDocument : validator(release, id, property);
    if (!compiled.Check(content)) {
      const [, errors] = compiled.Errors(content);
      for (const error of errors) for (const field of issuePointers(error)) add(pointer + field.pointer, field.code);
      return;
    }
    // The shared VNDB property also appears on staff, producers and characters.
    if (primary && id === 'wdt:P3180' && typeof content === 'string') {
      if (
        (input.type === 'schema:VideoGame' && content[0] !== 'v') ||
        (input.type === 'wd:Q20631656' && content[0] !== 'r')
      )
        add(pointer, 'invalid_format');
    }
    if (
      (['rezics:gameApplicationUrl','rezics:gameFeedbackUrl','rezics:purchaseUrl', 'schema:contentUrl', 'schema:license', 'schema:acquireLicensePage'].includes(id) ||
        isGameDestinationProperty(id)) &&
      !catalogueDestinationUrl(content)
    ) {
      add(pointer, 'invalid_format');
      return;
    }
    if ((id === 'rezics:furtherReadingUrl' || id === 'wdt:P1065' || id === 'wdt:P973') && !catalogueWebUrl(content)) {
      add(pointer, 'invalid_format');
      return;
    }
    if (id === 'rezics:watchUrl') {
      const url = catalogueWatchUrl(content);
      if (!url) add(pointer, 'invalid_format');
      else if (primary) {
        watchUrls ??= new Set();
        if (watchUrls.has(url.href)) add(pointer, 'out_of_range');
        watchUrls.add(url.href);
      }
      return;
    }
    if (authored && record(content)) {
      if (!record(content.document) || !checkDocument(content.document)) add(`${pointer}/document`, 'invalid_format');
      else if (new TextEncoder().encode(serializeDocument(content.document)).byteLength > 2 * 1024 * 1024)
        add(`${pointer}/document`, 'out_of_range');
      else if (documentContainsMedia(content.document.doc)) add(`${pointer}/document`, 'unsupported');
      if (
        typeof content.licence === 'string' &&
        !licenceIds.has(content.licence) &&
        !/^LicenseRef-[A-Za-z0-9.-]+$/.test(content.licence)
      )
        add(`${pointer}/licence`, 'invalid_format');
      try {
        if (typeof content.language !== 'string' || /[\u0000-\u001f\u007f-\u009f]/u.test(content.language))
          throw new Error();
        new Intl.Locale(content.language);
      } catch {
        add(`${pointer}/language`, 'invalid_format');
      }
    }
    if (property.datatype === 'quantity' && record(content) && typeof content.amount === 'string') {
      if (
        (property.minimum !== undefined &&
          (compareDecimal(content.amount, String(property.minimum)) < 0 ||
            (property.minimumExclusive === true && compareDecimal(content.amount, String(property.minimum)) === 0))) ||
        (property.maximum !== undefined && compareDecimal(content.amount, String(property.maximum)) > 0)
      )
        add(`${pointer}/amount`, 'out_of_range');
      for (const bound of ['lowerBound', 'upperBound'] as const) {
        const value = content[bound];
        if (typeof value !== 'string') continue;
        if (
          (bound === 'lowerBound' && compareDecimal(value, content.amount) > 0) ||
          (bound === 'upperBound' && compareDecimal(value, content.amount) < 0) ||
          (property.minimum !== undefined &&
            (compareDecimal(value, String(property.minimum)) < 0 ||
              (property.minimumExclusive === true && compareDecimal(value, String(property.minimum)) === 0))) ||
          (property.maximum !== undefined && compareDecimal(value, String(property.maximum)) > 0)
        )
          add(`${pointer}/${bound}`, 'out_of_range');
      }
    } else if (
      property.datatype === 'time' &&
      record(content) &&
      typeof content.time === 'string' &&
      typeof content.precision === 'number'
    ) {
      if (!dateExists(content.time, content.precision, content.calendarmodel)) add(`${pointer}/time`, 'invalid_format');
    } else if (property.datatype === 'wikibase-item' && typeof content === 'string') {
      items.push({
        pointer,
        id: content,
        targets:
          primary && typeof input.type === 'string'
            ? effectiveRelationTargets(input.type, id, property.targets!)
            : property.targets!,
      });
    }
  };
  const propertyId = (raw: unknown): string | undefined =>
    record(raw) && record(raw.property) && typeof raw.property.id === 'string' ? raw.property.id : undefined;
  const checkPart = (raw: unknown, path: string, allowed?: readonly string[], allowUnknown = false) => {
    const id = propertyId(raw);
    if (id === undefined) return;
    if (!Object.hasOwn(release.properties, id)) {
      if (allowUnknown) return;
      add(`${path}/property/id`, 'unsupported');
      return;
    }
    if (allowed && !allowed.includes(id)) {
      add(`${path}/property/id`, 'unsupported');
      return;
    }
    checkValue(raw as Record<string, unknown>, release.properties[id]!, id, path);
  };

  for (const [id, list] of Object.entries(input.statements)) {
    const path = at('/statements', id);
    if (catalogueOnly ? !Object.hasOwn(release.properties, id) : !type!.properties.includes(id)) {
      add(path, 'unsupported');
      continue;
    }
    // A Post placement needs an existing Subject and independent review, including on bulk creation.
    if (isPostPlacement(id) && !catalogueOnly) {
      add(path, 'unsupported');
      continue;
    }
    if (!Array.isArray(list)) continue;
    const property = release.properties[id]!;
    const watch = id === 'rezics:watchUrl';
    const gameWorks = list.length > 1 && isGameReleaseWorkLink(input.type, id) ? new Set<string>() : undefined;
    list.forEach((statement, index) => {
      if (!record(statement) || propertyId(statement) !== id) return;
      const pointer = at(path, index);
      if (statement.rank === 'deprecated') add(`${pointer}/rank`, 'unsupported');
      if (gameWorks) {
        const target = statementRelationSlot(id, property.relation, statement, routedTarget, typeof input.type === 'string' ? input.type : undefined)?.target;
        if (!target || gameWorks.has(target)) add(pointer, 'out_of_range');
        else gameWorks.add(target);
      } else if (!property.multivalued && index > 0) add(pointer, 'out_of_range');
      checkValue(statement, property, id, pointer, true);
      if (isPostPlacement(id) && !aboutPostStatement(statement)) {
        const content = record(statement.value) && statement.value.content;
        const field = record(content) && aboutPostPath(content.text) ? 'language' : 'text';
        add(`${pointer}/value/content/${field}`, 'invalid_format');
      }
      checkGameRequirement(id, statement, pointer, add);
      checkEventStatement(id, statement, pointer, add);
      if (watch && record(statement.value) && statement.value.type !== 'value') add(`${pointer}/value`, 'required');
      if (
        ['rezics:softwareLicense', 'rezics:licenseName', 'schema:license'].includes(id) &&
        record(statement.value) &&
        statement.value.type === 'value'
      ) {
        const cited =
          Array.isArray(statement.references) &&
          statement.references.some(
            (reference) =>
              record(reference) &&
              Array.isArray(reference.parts) &&
              reference.parts.some(
                (part) =>
                  propertyId(part) === 'schema:url' &&
                  record(part) &&
                  record(part.value) &&
                  part.value.type === 'value' &&
                  sourceUrl(part.value.content),
              ),
          );
        if (!cited) add(`${pointer}/references`, 'required');
      }
      if (Array.isArray(statement.qualifiers)) {
        // Keep each listing unambiguous and each file location bound to at most one digest and size.
        const singular = new Set<string>();
        let constrained = false;
        statement.qualifiers.forEach((qualifier, j) => {
          const path = `${pointer}/qualifiers/${j}`;
          checkPart(qualifier, path, property.qualifiers);
          if (propertyId(qualifier) === 'rezics:versionConstraint') {
            if (constrained) add(`${path}/property/id`, 'out_of_range');
            constrained = true;
          }
          const key = propertyId(qualifier);
          if (watch && key && record(qualifier) && record(qualifier.value)) {
            const { type, content } = qualifier.value;
            if (type !== 'value') add(`${path}/value`, 'required');
            const language = key === 'schema:inLanguage' || key === 'schema:subtitleLanguage';
            const identity = language && typeof content === 'string' ? `${key}:${content}` : key;
            if (singular.has(identity)) add(`${path}/property/id`, 'out_of_range');
            singular.add(identity);
            if (
              key === 'schema:version' &&
              typeof content === 'string' &&
              (content.trim() !== content || !content || content.length > 250 || content.includes('://'))
            )
              add(`${path}/value/content`, 'invalid_format');
            return;
          }
          if (
            !key ||
            (id !== 'rezics:distributedOn' &&
              !(
                property.relation?.slotKey === 'wdt:P642' &&
                [
                  'wdt:P642',
                  'schema:position',
                  'rezics:chapterKind',
                  'rezics:musicUse',
                  'rezics:workUse',
                  'rezics:galleryVideoPurpose',
                  'rezics:spoilerLevel',
                ].includes(key)
              ) &&
              !(id === 'rezics:hostedChapter' && key === 'rezics:chapterPlacement') &&
              !(id === 'schema:contentUrl' && ['schema:sha256', 'wdt:P3575'].includes(key)))
          )
            return;
          if (singular.has(key)) add(`${path}/property/id`, 'out_of_range');
          singular.add(key);
          if (record(qualifier) && record(qualifier.value) && qualifier.value.type !== 'value')
            add(`${path}/value`, 'required');
          if (
            id === 'schema:contentUrl' &&
            key === 'wdt:P3575' &&
            record(qualifier) &&
            record(qualifier.value) &&
            qualifier.value.type === 'value'
          ) {
            const quantity = qualifier.value.content;
            if (
              !record(quantity) ||
              typeof quantity.amount !== 'string' ||
              !/^\+[1-9][0-9]*(?:\.0+)?$/.test(quantity.amount) ||
              !Number.isSafeInteger(Number(quantity.amount)) ||
              'lowerBound' in quantity ||
              'upperBound' in quantity
            )
              add(`${path}/value/content`, 'out_of_range');
          }
        });
      }
      let watchCited = false;
      if (Array.isArray(statement.references))
        statement.references.forEach((reference, k) => {
          if (record(reference) && Array.isArray(reference.parts))
            reference.parts.forEach((part, m) => {
              const location = `${pointer}/references/${k}/parts/${m}`;
              checkPart(part, location, undefined, allowUnknownReferences);
              if (!watch || !record(part) || !record(part.value) || part.value.type !== 'value') return;
              const key = propertyId(part);
              if (!key || release.properties[key]?.datatype !== 'url') return;
              if (!catalogueWatchUrl(part.value.content)) add(`${location}/value/content`, 'invalid_format');
              else if (key === 'schema:url') watchCited = true;
            });
        });
      if (watch && !watchCited) add(`${pointer}/references`, 'required');
    });
  }
  return result;
}

function valueLimits(content: unknown, pointer: string): Violation[] {
  if (!isObject(content)) return [];
  for (const key of ['amount', 'lowerBound', 'upperBound']) {
    if (typeof content[key] === 'string' && content[key].length > 127)
      return [{ pointer: `${pointer}/${key}`, code: 'out_of_range' }];
  }
  if (typeof content.time === 'string' && content.time.length > 33)
    return [{ pointer: `${pointer}/time`, code: 'out_of_range' }];
  return [];
}

function combine(first: Violation[], second: Violation[]): Violation[] {
  const seen = new Set<string>();
  // SubjectInputError caps before the HTTP problem formatter keeps the first
  // diagnostic per pointer. Preserve that order for portable callers too.
  return [...first, ...second].slice(0, 16).filter((error) => {
    if (seen.has(error.pointer)) return false;
    seen.add(error.pointer);
    return true;
  });
}

export function checkSubjectInput(
  input: unknown,
  release: Pick<Release, 'properties'> & Pick<Release, 'types'>,
  rejectContent?: (property: PropertyDefinition) => boolean,
  authoredDocuments = false,
): { violations: Violation[]; targets: ItemTarget[] } {
  const structural = checkSubjectStructure(input, release);
  const typed = checkSubjectRelease(input, release, rejectContent, false, authoredDocuments);
  return { violations: combine(structural.violations, typed.violations), targets: typed.items };
}

/** Proposal pointers match the single-statement HTTP envelope. */
export function checkStatementInput(
  raw: unknown,
  release: Pick<Release, 'properties'> | undefined,
  options: {
    holderType?: string;
    /** Source-record imports retain the BatchStatementSchema reference requirement. */
    batch?: boolean;
    /** Only the statement value is primary. Qualifier and reference values are always nested. */
    rejectContent?: (property: PropertyDefinition, primary: boolean) => boolean;
    authoredDocuments?: boolean;
    /** Exact Type descriptors need not include every otherwise valid reference property. Native writes validate those. */
    allowUnknownReferences?: boolean;
  } = {},
): { violations: Violation[]; targets: ItemTarget[] } {
  const property =
    isObject(raw) && isObject(raw.property) && typeof raw.property.id === 'string' ? raw.property.id : '';
  const escaped = property.replaceAll('~', '~0').replaceAll('/', '~1');
  const prefix = `/statements/${escaped}/0`;
  const remap = (error: Violation): Violation => ({
    ...error,
    pointer:
      error.pointer === `/statements/${escaped}`
        ? '/statement/property/id'
        : error.pointer.replace(prefix, '/statement'),
  });
  // A proposal's subject type must be checked by the caller against its database.
  const input = { type: options.holderType ?? '', labels: { en: 'Validation' }, statements: { [property]: [raw] } };
  const typed = release
    ? checkSubjectRelease(
        input,
        release,
        options.rejectContent,
        true,
        options.authoredDocuments,
        options.allowUnknownReferences,
      )
    : { violations: [], items: [] };
  const violations = typed.violations.map(remap);
  // The editor checks the command shape before the native proposal resolves the holder and release.
  const basicBookCount =
    !options.batch &&
    ['rezics:characterCount', 'schema:wordCount', 'rezics:chapterCount'].includes(property) &&
    (options.holderType === undefined ||
      options.holderType === 'schema:Book' ||
      options.holderType === 'bf:Instance') &&
    (!release || release.properties[property]?.datatype === 'quantity');
  if (
    !basicBookCount &&
    release?.properties[property]?.disclosure !== 'sourceOrConsent' &&
    (!isObject(raw) || !Array.isArray(raw.references) || !raw.references.length)
  )
    violations.push({ pointer: '/statement/references', code: 'required' });
  const structural = checkSubjectStructure(input).violations.map(remap);
  return {
    violations: combine(violations, structural),
    targets: typed.items.map((item) => ({ ...item, pointer: item.pointer.replace(prefix, '/statement') })),
  };
}
