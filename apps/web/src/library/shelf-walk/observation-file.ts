import { catalogueBytes, catalogueDigest, parseCatalogueJson } from '@rezics/definitions/catalogue';
import * as v from 'valibot';
import { validCopiesLocation } from '../copies-query';
import { LIBRARY_PAGE_LIMIT } from '../reads';
import { WALK_PAGES, type Sheet } from './walk';

const format = 'rezics-shelf-observations-v1';
const maxBytes = 256 * 1024;
const fingerprint = v.pipe(v.string(), v.regex(/^sha256:[0-9a-f]{64}$/));
const schema = v.strictObject({
  format: v.literal(format),
  location: v.pipe(
    v.string(),
    v.check((value) => validCopiesLocation(value) && !!value.trim()),
  ),
  scope: fingerprint,
  observations: v.pipe(
    v.array(v.strictObject({ copy: fingerprint, mark: v.picklist(['here', 'away']) })),
    v.minLength(1),
    v.maxLength(WALK_PAGES * LIBRARY_PAGE_LIMIT),
  ),
});

type Saved = v.InferOutput<typeof schema>;
export type Suggestions = Pick<Saved, 'location' | 'scope'> & { marks: Map<string, 'here' | 'away'> };

// Compare local evidence only. Neither fingerprint is a lookup key or an access grant.
function shelf(reader: string, location: string) {
  return catalogueDigest(catalogueBytes([format, reader, location]));
}

function identity(scope: string, id: string, revision: number, subject: string) {
  return catalogueDigest(catalogueBytes([scope, id, revision, subject]));
}

export function savedMark(file: Suggestions, id: string, revision: number, subject: string) {
  return file.marks.get(identity(file.scope, id, revision, subject));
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
    copy: identity(scope, id, revision, subject),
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
  const marks = new Map(observations.map(({ copy, mark }) => [copy, mark]));
  if (scope !== shelf(reader, location) || marks.size !== observations.length) throw new Error('Invalid shelf file');
  return { location, scope, marks };
}
