import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const isId = (v) => typeof v === 'string' && uuidPattern.test(v);
const key = (source, externalId) => JSON.stringify([source, externalId]);
const load = (file) => JSON.parse(readFileSync(file, 'utf8'));
const nonempty = (value) => typeof value === 'string' && value.length > 0;

export function requestedBindings(original, identities, acks) {
  if (
    !Array.isArray(original?.subjects) ||
    !original.subjects.length ||
    !Array.isArray(identities) ||
    !Array.isArray(acks)
  )
    throw new Error('Expected original catalogue, provider identity rows and acknowledged bindings');
  const byOriginal = new Map();
  for (const row of identities) {
    if (
      !isId(row.historicalSubject) ||
      !nonempty(row.provider) ||
      !nonempty(row.externalId) ||
      !nonempty(row.kind) ||
      byOriginal.has(row.historicalSubject)
    )
      throw new Error('Invalid or duplicate original provider identity');
    byOriginal.set(row.historicalSubject, row);
  }
  const byProvider = new Map();
  for (const row of acks) {
    const k = key(row.source, row.external_id);
    if (
      !nonempty(row.source) ||
      !nonempty(row.external_id) ||
      !isId(row.ack_id) ||
      (byProvider.has(k) && byProvider.get(k) !== row.ack_id)
    )
      throw new Error('Invalid or conflicting destination binding');
    byProvider.set(k, row.ack_id);
  }
  const usedIds = new Set();
  return original.subjects.map(({ id, kind, text }, i) => {
    const ref = byOriginal.get(id);
    const fresh = ref && byProvider.get(key(ref.provider, ref.externalId));
    if (!ref || ref.kind !== kind || !nonempty(text) || !fresh || usedIds.has(fresh))
      throw new Error('Missing, duplicate or incompatible binding at original ordinal ' + (i + 1));
    usedIds.add(fresh);
    return { source: ref.provider, external_id: ref.externalId, ack_id: fresh, kind, text };
  });
}

export function reboundCatalogue(wanted, cut) {
  if (
    !nonempty(cut?.database) ||
    !nonempty(cut.snapshot) ||
    !Array.isArray(cut.rows) ||
    cut.rows.length !== wanted.length
  )
    throw new Error('Incomplete native catalogue observation');
  return {
    subjects: wanted.map((w, i) => {
      const r = cut.rows[i];
      if (
        !r ||
        r.ordinal !== i + 1 ||
        r.source !== w.source ||
        r.external_id !== w.external_id ||
        r.title !== w.text ||
        r.ack_id !== w.ack_id ||
        r.claimed_id !== w.ack_id ||
        r.id !== w.ack_id ||
        r.kind !== w.kind ||
        r.visibility !== 'visible' ||
        r.redirected !== false ||
        r.has_label !== true
      )
        throw new Error('Current claim, subject, title or order differs at original ordinal ' + (i + 1));
      return { id: w.ack_id, kind: w.kind, text: w.text };
    }),
  };
}

async function capture(wanted) {
  const { Client } = createRequire(new URL('../../services/kernel/package.json', import.meta.url))('pg');
  const sql = readFileSync(new URL('./public-catalogue-rebind.sql', import.meta.url), 'utf8');
  const db = new Client({ application_name: 'mixed-public-catalogue-rebind' });
  await db.connect();
  try {
    const { rows } = await db.query({ text: sql, values: [JSON.stringify(wanted)], rowMode: 'array' });
    return rows[0][0];
  } finally {
    await db.end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, original, identities, acks, cut, ...extra] = process.argv.slice(2);
  if (
    !original ||
    !identities ||
    !acks ||
    extra.length ||
    !['input', 'capture', 'finish'].includes(mode) ||
    (mode === 'finish') !== Boolean(cut)
  )
    throw new Error(
      'Usage: public-catalogue-rebind.mjs input|capture|finish original.json provider-keys.json acks.json [native-cut.json]',
    );
  const wanted = requestedBindings(load(original), load(identities), load(acks));
  let result = wanted;
  if (mode === 'capture') result = await capture(wanted);
  if (mode === 'finish') result = reboundCatalogue(wanted, load(cut));
  console.log(JSON.stringify(result, null, 2));
}
