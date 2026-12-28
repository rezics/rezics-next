import { catalogueBytes, catalogueDigest, parseCatalogueJson } from '@rezics/definitions/catalogue';
import * as v from 'valibot';
import { validCopiesLocation } from '../copies-query';
import { LIBRARY_PAGE_LIMIT } from '../read-query';
import { WALK_PAGES, type Sheet } from './walk';

const format = 'rezics-shelf-observations-v1';
const maxBytes = 256 * 1024;
const fingerprint = v.pipe(v.string(), v.regex(/^sha256:[0-9a-f]{64}$/));
// Two full digests per row must still fit the 256 KiB envelope at 2,000 observations.
const code = v.pipe(v.string(), v.regex(/^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/));
const observation = v.strictObject({
  copy: v.union([fingerprint, v.strictTuple([code, code])]),
  mark: v.picklist(['here', 'away']),
});
const schema = v.strictObject({
  format: v.literal(format),
  location: v.pipe(
    v.string(),
    v.check((value) => validCopiesLocation(value) && !!value.trim()),
  ),
  scope: fingerprint,
  observations: v.pipe(v.array(observation), v.minLength(1), v.maxLength(WALK_PAGES * LIBRARY_PAGE_LIMIT)),
});

type Saved = v.InferOutput<typeof schema>;
export type Suggestions = Pick<Saved, 'location' | 'scope'> & {
  marks: Map<string, 'here' | 'away'>;
  items: Map<string, string>;
};

// Compare local evidence only. Neither fingerprint is a lookup key or an access grant.
function shelf(reader: string, location: string) {
  return catalogueDigest(catalogueBytes([format, reader, location]));
}

function identity(scope: string, id: string, revision: number, subject: string) {
  return catalogueDigest(catalogueBytes([scope, id, revision, subject]));
}

function compact(digest: string) {
  return btoa(digest.slice(7).replace(/../g, (hex) => String.fromCharCode(Number.parseInt(hex, 16))));
}

function copyCode(scope: string, id: string, subject: string) {
  return compact(catalogueDigest(catalogueBytes([scope, id, subject])));
}

export function compareCopy(file: Suggestions, id: string, revision: number, subject: string) {
  const exact = identity(file.scope, id, revision, subject);
  // A file with revision fingerprints alone can only suggest a matching observation.
  if (!file.items.size) return { mark: file.marks.get(exact), changed: false };
  const item = copyCode(file.scope, id, subject);
  const prior = file.items.get(item);
  if (!prior) return;
  const changed = prior !== compact(exact);
  return { item, changed, mark: changed ? undefined : file.marks.get(prior) };
}

export function observed(sheet: Sheet) {
  const rows = [];
  for (const page of sheet.pages.slice(0, sheet.through + 1)) {
    for (const [id, { revision, subject, mark, outcome }] of page.entries) {
      if (subject && (mark === 'here' || mark === 'away') && outcome === mark)
        rows.push({ id, revision, subject, mark });
    }
  }
  return rows;
}

export function observationBlob(reader: string, location: string, rows: ReturnType<typeof observed>) {
  const scope = shelf(reader, location);
  const observations = rows.map(({ id, revision, subject, mark }) => ({
    copy: [copyCode(scope, id, subject), compact(identity(scope, id, revision, subject))],
    mark,
  }));
  const data = v.parse(schema, { format, location, scope, observations });
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  if (blob.size > maxBytes) throw new Error('Shelf file too large');
  return blob;
}

export async function openObservations(reader: string, file: File): Promise<Suggestions> {
  if (!file.size || file.size > maxBytes) throw new Error('Invalid shelf file size');
  const value = parseCatalogueJson(new Uint8Array(await file.arrayBuffer()), maxBytes);
  const { location, scope, observations } = v.parse(schema, value, { abortEarly: true });
  if (scope !== shelf(reader, location)) throw new Error('Invalid shelf file');
  const marks: Suggestions['marks'] = new Map();
  const items: Suggestions['items'] = new Map();
  for (const { copy, mark } of observations) {
    if (typeof copy === 'string') marks.set(copy, mark);
    else {
      items.set(copy[0], copy[1]);
      marks.set(copy[1], mark);
    }
  }
  if (marks.size !== observations.length || (items.size && items.size !== observations.length))
    throw new Error('Ambiguous shelf file');
  return { location, scope, marks, items };
}
