import type { KernelClient } from '@rezics/client';
import { visibleStatement } from '@rezics/distribution/catalogue';
import { subjectIdPattern } from '@rezics/client/distribution';
import { quantityDecimalFromInput } from '@rezics/filter';
import { defaultReader } from '../../subject/reader';
import { assetCodeLabel } from '../catalogue/asset-codes';
import { pageDataBinding } from '../catalogue/page-data-binding';
import { assetFields } from './asset-publication';
import { assetTechnicalFields } from './asset-technical';
import { isRecord, pageText, type Subject } from './shared';
import { publicPublicationStatements, type PublicationDefinitions } from './subject-metadata';
import { loadSubjectPage } from './subject-page-load';
import { subjectBody } from './subject-read';

const parentProperty = 'rezics:versionOfAsset';
const assetType = 'rezics:CreativeAsset';
const versionType = 'rezics:AssetVersion';
const limit = 24;

export type ComparisonAddress = {
  id: string;
  revision: number;
  release: string;
  context: string;
  locale: string;
  realm?: string | undefined;
  viewer?: string | undefined;
  selection?: string[] | undefined;
  cursor?: string | undefined;
};

type Choice = { id: string; label: string; lang?: string | undefined };
type Value = { text: string; unit?: string | undefined; href?: string | undefined };
type Column = { label: ReturnType<typeof pageText>; values: Map<string, Value> };
type ComparisonRow = {
  property: string;
  label: ReturnType<typeof pageText>;
  different: boolean;
  left: Value[];
  right: Value[];
};
export type VersionComparison = {
  choices: Choice[];
  selection: Choice[];
  rows: ComparisonRow[];
  partial: boolean;
  next?: string | undefined;
};

function current(subject: Subject, property: string, id: string) {
  if (subject.resolution?.[property] === 'unresolved') return;
  return subject.statements[property]?.find(
    (row) => row.id === id && row.rezics?.release === subject.release && visibleStatement(row),
  );
}

/** The inverse stream offers candidates. Only a visible forward assertion can establish the shared parent. */
function parentOf(subject: Subject) {
  if (subject.type !== versionType || (subject.relationCounts?.[parentProperty] ?? 1) !== 1) return;
  const rows = publicPublicationStatements(subject, parentProperty);
  if (rows.length !== 1) return;
  const row = rows[0]!;
  if (
    row.property.id !== parentProperty ||
    row.property.data_type !== 'wikibase-item' ||
    !current(subject, parentProperty, row.id)
  )
    return;
  const id = row.value.type === 'value' ? row.value.content : undefined;
  return typeof id === 'string' && subjectIdPattern.test(id) ? id : undefined;
}

const facts = new Set([
  'rezics:versionLabel',
  'rezics:assetKind',
  'schema:encodingFormat',
  'rezics:licenseName',
  'schema:license',
]);

function versionFacts(subject: Subject, definitions: PublicationDefinitions, locale: string) {
  const fields = new Map<string, Column>();
  // Keep the same citation, URL and rank rules as the version Overview. No parent facts or file claims.
  for (const field of assetFields(subject, {}, definitions, locale, defaultReader)) {
    if (!facts.has(field.property)) continue;
    const values = new Map<string, Value>();
    for (const { statement, content } of field.rows) {
      if (!current(subject, field.property, statement.id)) continue;
      values.set(content, {
        text: field.kind ? assetCodeLabel(content, locale) : content,
        ...(field.property === 'schema:license' ? { href: content } : {}),
      });
    }
    if (values.size) fields.set(field.property, { label: field.label, values });
  }
  for (const { property, label, rows } of assetTechnicalFields(subject, definitions, locale)) {
    const values = new Map<string, Value>();
    for (const row of rows) {
      const statement = current(subject, property, row.statement);
      if (!statement || statement.value.type !== 'value') continue;
      const content = statement.value.content;
      let key = row.text;
      if (row.amount && row.unit && isRecord(content)) {
        const exact = (value: unknown) =>
          typeof value === 'string' ? (quantityDecimalFromInput(value) ?? value) : null;
        key = JSON.stringify([row.unit, exact(row.amount), exact(content.lowerBound), exact(content.upperBound)]);
      }
      values.set(key, { text: row.text, unit: row.unit });
    }
    if (values.size) fields.set(property, { label, values });
  }
  return fields;
}

export function compareAssetVersions(
  left: Subject,
  right: Subject,
  parent: string,
  definitions: PublicationDefinitions,
  locale: string,
) {
  if (
    left.id === right.id ||
    left.context !== right.context ||
    left.release !== right.release ||
    parentOf(left) !== parent ||
    parentOf(right) !== parent ||
    !definitions.types[versionType]?.properties.includes(parentProperty) ||
    !definitions.properties[parentProperty]?.relation
  )
    return;
  const a = versionFacts(left, definitions, locale);
  const b = versionFacts(right, definitions, locale);
  const rows: ComparisonRow[] = [];
  for (const property of new Set([...facts, ...a.keys(), ...b.keys()])) {
    const first = a.get(property);
    const second = b.get(property);
    const label = first?.label ?? second?.label;
    if (!label) continue;
    const different =
      !first ||
      !second ||
      first.values.size !== second.values.size ||
      [...first.values.keys()].some((key) => !second.values.has(key));
    rows.push({
      property,
      label,
      different,
      left: first ? [...first.values.values()] : [],
      right: second ? [...second.values.values()] : [],
    });
  }
  return rows;
}

function choice(subject: Subject, locale: string): Choice {
  const label = pageText(subject.labels, locale);
  return { id: subject.id, label: label.text || subject.id, lang: label.lang };
}

export async function readVersionComparison(
  client: KernelClient,
  address: ComparisonAddress,
  authorization?: string,
  signal?: AbortSignal,
): Promise<VersionComparison | null> {
  const { id, revision, release, context, locale, realm, cursor } = address;
  const headers: Record<string, string> = authorization ? { authorization } : {};
  const request = {
    headers,
    fetch: { cache: 'no-store' as const, redirect: 'manual' as const, ...(signal ? { signal } : {}) },
  };
  const query = { context, language: locale };
  const eligible = (subject: Subject, expected: string) =>
    subject.id === expected && subject.context === context && subject.release === release;
  async function source() {
    const page = await loadSubjectPage(client, id, undefined, locale, { realm, authorization, signal });
    if (page.kind !== 'page' || page.page.subject !== id) return;
    const subject = subjectBody(page.page)?.subject;
    if (subject && eligible(subject, id) && subject.revision === revision) return subject;
  }
  async function read(target: string) {
    const { status, data } = await client.subjects({ id: target }).get({ ...request, query });
    if (status === 200 && data && 'subject' in data && eligible(data.subject, target)) return data.subject;
  }
  const original = await source();
  if (!original) return null;
  const parent = original.type === assetType ? original.id : parentOf(original);
  if (!parent) return null;
  const { readGuideActiveDigest, readGuideRelease } = pageDataBinding.definitions;
  if ((await readGuideActiveDigest(client, headers, signal)) !== release) return null;
  const definitions = await readGuideRelease(client, release, headers, signal);
  if (
    definitions.digest !== release ||
    !definitions.types[versionType]?.properties.includes(parentProperty) ||
    !definitions.properties[parentProperty]?.relation
  )
    return null;
  const asset = parent === id ? original : await read(parent);
  if (asset?.type !== assetType) return null;
  const { status, data } = await client
    .subjects({ id: parent })
    .links.get({ ...request, query: { ...query, property: parentProperty, limit, ...(cursor ? { cursor } : {}) } });
  if (status !== 200 || !data || !('links' in data) || data.links.length > limit) return null;

  const choices = new Map<string, Choice>();
  if (original.type === versionType) choices.set(id, choice(original, locale));
  let partial = !!data.partial;
  for (const { subject, summary, assertion, statement } of data.links) {
    if (
      !subjectIdPattern.test(subject) ||
      summary?.id !== subject ||
      summary.type !== versionType ||
      !assertion ||
      assertion.id !== statement ||
      assertion.rezics?.release !== release ||
      assertion.property.id !== parentProperty ||
      assertion.property.data_type !== 'wikibase-item' ||
      assertion.value.type !== 'value' ||
      assertion.value.content !== parent ||
      !visibleStatement(assertion)
    ) {
      partial = true;
      continue;
    }
    choices.set(subject, { id: subject, label: summary.label?.value || subject, lang: summary.label?.language });
  }
  // Retain a selected release across page boundaries only after re-reading it in this same Context.
  const ids = [...new Set([...(address.selection ?? []), ...choices.keys()])].slice(0, 2);
  const versions: Subject[] = [];
  for (const target of ids) {
    const item = target === id ? original : await read(target);
    if (!item || parentOf(item) !== parent) return null;
    choices.set(target, choice(item, locale));
    versions.push(item);
  }
  const rows =
    versions.length === 2 ? compareAssetVersions(versions[0]!, versions[1]!, parent, definitions, locale) : [];
  if (!rows) return null;
  const output: VersionComparison = {
    choices: [...choices.values()],
    selection: ids.map((key) => choices.get(key)!),
    rows,
    partial,
    next: data.next ?? undefined,
  };
  if (new TextEncoder().encode(JSON.stringify(output)).byteLength > 262144) return null;
  const [final, active] = await Promise.all([source(), readGuideActiveDigest(client, headers, signal)]);
  signal?.throwIfAborted();
  if (
    active !== release ||
    !final ||
    final.type !== original.type ||
    (original.type === versionType && parentOf(final) !== parent)
  )
    return null;
  return output;
}
