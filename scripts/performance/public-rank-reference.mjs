import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const nonempty = (value) => typeof value === 'string' && value.length > 0;
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

// JSON.parse silently keeps the last repeated object property. Scan JSON string tokens
// (including escaped quotes) so a sealed file cannot hide a duplicate header or ordinal.
function memberCount(text) {
  let count = 0;
  for (const token of text.matchAll(/"(?:[^"\\]|\\.)*"\s*(:)?/g)) if (token[1]) count++;
  return count;
}

function parseUnique(bytes) {
  const text = Buffer.from(bytes).toString('utf8');
  const value = JSON.parse(text);
  if (memberCount(text) !== memberCount(JSON.stringify(value))) throw new Error('Duplicate JSON property');
  return value;
}

function keySet(rows, where) {
  if (!Array.isArray(rows)) throw new Error('Missing triples at ' + where);
  const seen = new Set();
  for (const key of rows) {
    if (!Array.isArray(key) || key.length !== 3 || !key.every(nonempty) || !uuid.test(key[2]))
      throw new Error('Invalid owner/kind/ID triple at ' + where);
    const value = JSON.stringify(key);
    if (seen.has(value)) throw new Error('Duplicate triple at ' + where);
    seen.add(value);
  }
  return seen;
}

function catalogueIds(catalogue, name) {
  if (!Array.isArray(catalogue?.subjects) || !catalogue.subjects.length)
    throw new Error('Missing ' + name + ' catalogue');
  const ids = new Set();
  for (const row of catalogue.subjects) {
    if (
      !row ||
      !nonempty(row.id) ||
      !uuid.test(row.id) ||
      !nonempty(row.kind) ||
      !nonempty(row.text) ||
      ids.has(row.id)
    )
      throw new Error('Invalid or duplicate subject in ' + name + ' catalogue');
    ids.add(row.id);
  }
  return ids;
}

/**
 * Verify the exhausted, all-visible first page against an external reference on the same fixture cut.
 * The reference owner supplies the four file digests, ordered original-to-destination ID bindings,
 * and complete present/eligible triples for each actual language and viewer cohort.
 * The producer receipt must attest complete generation, scope, scoring and physical exhaustion.
 * These byte and set checks establish neither that provenance nor shared visibility across actors.
 */
export function verifyPublicRankReference(files, reference) {
  if (!reference || reference.version !== 1 || !nonempty(reference.physicalTarget) || !Array.isArray(reference.rows))
    throw new Error('Missing versioned external rank reference');
  const input = {};
  for (const name of ['original', 'destination', 'audit', 'order']) {
    if (!(files[name] instanceof Uint8Array) || digest(files[name]) !== reference.sha256?.[name])
      throw new Error('Reference file digest differs for ' + name);
    input[name] = parseUnique(files[name]);
  }
  const { original, destination, audit, order } = input;
  const originals = catalogueIds(original, 'original');
  const anchors = catalogueIds(destination, 'destination');
  const count = originals.size;
  if (count % 2) throw new Error('Odd catalogue rotates language order between visits to an ordinal');
  if (
    anchors.size !== count ||
    reference.rows.length !== count ||
    audit?.target !== reference.physicalTarget ||
    !Array.isArray(audit?.comparison) ||
    audit.comparison.length !== count ||
    !order ||
    Array.isArray(order) ||
    typeof order !== 'object' ||
    Object.keys(order).length !== count ||
    Object.keys(order).some((id) => !anchors.has(id))
  )
    throw new Error('Incomplete or mismatched physical target, catalogue, audit or order');

  let hits = 0;
  for (let i = 0; i < count; i++) {
    const source = original.subjects[i],
      target = destination.subjects[i];
    const row = reference.rows[i],
      observed = audit.comparison[i];
    // With an even corpus the driver always uses the same language order for this ordinal.
    const languages = i % 2 ? ['en'] : ['zh-Hant', 'en'];
    if (
      !row ||
      !observed ||
      row.originalId !== source.id ||
      row.destinationId !== target.id ||
      row.ordinal !== i + 1 ||
      source.kind !== target.kind ||
      source.text !== target.text ||
      observed.id !== target.id ||
      !same(row.languages, languages)
    )
      throw new Error('Reference binding, query or language differs at ordinal ' + (i + 1));
    const label = 'ordinal ' + (i + 1);
    const membership = keySet(row.present, label + ' reference');
    const ranked = keySet(order[target.id], label + ' order');
    if (
      !Number.isSafeInteger(observed.rawCount) ||
      observed.rawCount < 1 ||
      observed.rawCount > 20 ||
      observed.rawCount !== observed.expectedVisible ||
      observed.rawCount !== ranked.size ||
      typeof observed.changedOrder !== 'boolean'
    )
      throw new Error('Expected one exhausted page with zero discarded physical hits at ' + label);
    if (
      membership.size !== ranked.size ||
      !ranked.has(JSON.stringify(['semantic', target.kind, target.id])) ||
      [...ranked].some((key) => !membership.has(key))
    )
      throw new Error('Complete reference membership or requested anchor differs at ' + label);
    hits += ranked.size;
  }
  return { physicalTarget: audit.target, queries: count, physicalHits: hits, discardedHits: 0 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [original, destination, audit, order, reference, ...extra] = process.argv.slice(2);
  if (![original, destination, audit, order, reference].every(nonempty) || extra.length)
    throw new Error(
      'Usage: public-rank-reference.mjs original.json destination.json audit.json order.json reference.json',
    );
  const files = {
    original: readFileSync(original),
    destination: readFileSync(destination),
    audit: readFileSync(audit),
    order: readFileSync(order),
  };
  verifyPublicRankReference(files, parseUnique(readFileSync(reference)));
  // Keep the verified physical order and its original bytes for MIXED_PUBLIC_RANK_FIXTURE.
  process.stdout.write(files.order);
}
