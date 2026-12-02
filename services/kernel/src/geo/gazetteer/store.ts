import type { PlaceBoundary } from './boundary-contract.ts';
import type { CommandTransaction } from '../../command/command.ts';
import { normalizePlaceKey, type PlaceAdoption, type PlaceSnapshot, type PlaceVersion } from './contract.ts';
import type { LookupWindow, PlaceLookupPorts, TextPlaceMatch } from './lookup.ts';

export type SelectedRow = {
  subject_id: string;
  version_id: string;
  candidate_id: string;
  snapshot: PlaceSnapshot;
  parents: string[];
  geometry_version_id: string | null;
  boundary_source: PlaceBoundary['source'] | null;
  boundary_citation: string | null;
};

export async function readCurrentRow(db: CommandTransaction, subjectId: string): Promise<SelectedRow | null> {
  const { rows } = await db.query<SelectedRow>(
    `SELECT h.subject_id, h.version_id, v.candidate_id, c.snapshot, v.parents, v.geometry_version_id,
            b.snapshot->'source' AS boundary_source, b.snapshot->>'citation' AS boundary_citation
     FROM geo.gazetteer_head h
     JOIN geo.gazetteer_version v USING(version_id)
     JOIN geo.gazetteer_candidate c ON c.candidate_id = v.candidate_id
     LEFT JOIN geo.gazetteer_boundary_candidate b ON b.candidate_id = v.boundary_candidate_id
     WHERE h.subject_id = $1 AND h.retirement IS NULL`,
    [subjectId],
  );
  return rows[0] ?? null;
}

export function selectedPlace(row: SelectedRow): PlaceVersion {
  return {
    subjectId: row.subject_id,
    versionId: row.version_id,
    kind: row.snapshot.kind,
    names: row.snapshot.names,
    parents: row.parents,
    ...(row.snapshot.address && { address: row.snapshot.address }),
    geometryVersionId: row.geometry_version_id,
  };
}

const matchKinds = ['address', 'name', 'alias', 'postalCode'] as const;

function textKeys(snapshot: PlaceSnapshot): Map<string, number> {
  const keys = new Map<string, number>();
  const insert = (value: string, kind: number) => {
    const key = normalizePlaceKey(value);
    const prior = keys.get(key);
    if (prior === undefined || kind < prior) keys.set(key, kind);
  };
  for (const { value } of snapshot.address?.lines ?? []) {
    insert(value, 0);
    // Gazetteer addresses with an explicit Japanese postal label also match the street text alone.
    const street = normalizePlaceKey(value).replace(/^〒[ ]*[0-9]{3}-[0-9]{4}[ ]*/u, '');
    if (street && street !== normalizePlaceKey(value)) insert(street, 0);
  }
  for (const name of snapshot.names) insert(name.value, name.kind === 'primary' ? 1 : 2);
  if (snapshot.address?.postalCode) insert(snapshot.address.postalCode, 3);
  return keys;
}

export async function replaceSearchKeys(
  tx: CommandTransaction,
  subjectId: string,
  snapshot?: PlaceSnapshot,
  parents: PlaceAdoption['parents'] = [],
): Promise<void> {
  await tx.query('DELETE FROM geo.gazetteer_search_parent WHERE subject_id = $1', [subjectId]);
  await tx.query('DELETE FROM geo.gazetteer_search WHERE subject_id = $1', [subjectId]);
  if (!snapshot) return;
  const keys = textKeys(snapshot);
  const postal = snapshot.address?.postalCode ? normalizePlaceKey(snapshot.address.postalCode) : null;
  const inputs = [subjectId, [...keys.keys()], [...keys.values()], postal];
  await tx.query(
    `INSERT INTO geo.gazetteer_search (subject_id, search_key, match_kind, postal_key)
     SELECT $1, terms.key, terms.kind, $4 FROM unnest($2::text[], $3::smallint[]) terms(key, kind)`,
    inputs,
  );
  if (parents.length) {
    await tx.query(
      `INSERT INTO geo.gazetteer_search_parent (subject_id, search_key, match_kind, postal_key, parent_id)
       SELECT $1, terms.key, terms.kind, $4, parent.id
       FROM unnest($2::text[], $3::smallint[]) terms(key, kind)
       CROSS JOIN unnest($5::uuid[]) parent(id)`,
      [...inputs, parents.map((parent) => parent.subjectId)],
    );
  }
}

/** C-collation UTF-8 compares Unicode scalars in numerical order. */
function prefixEnd(prefix: string): string {
  const scalars = Array.from(prefix);
  while (scalars.length) {
    const point = scalars.pop()!.codePointAt(0)!;
    if (point < 0x10ffff) return scalars.join('') + String.fromCodePoint(point === 0xd7ff ? 0xe000 : point + 1);
  }
  return '\u{10ffff}'.repeat(prefix.length + 361);
}

type TextRow = {
  subject_id: string;
  version_id: string;
  match_kind: number;
  exact: boolean;
};

export async function findTextPlaces(
  db: CommandTransaction,
  { key, postalCode, parentSubjectId, limit }: Parameters<PlaceLookupPorts['findText']>[0],
): Promise<LookupWindow<TextPlaceMatch>> {
  const sought = key || postalCode!;
  const values: unknown[] = [sought, prefixEnd(sought), limit + 1];
  const table = parentSubjectId ? 'geo.gazetteer_search_parent' : 'geo.gazetteer_search';
  const predicates: string[] = [];
  if (parentSubjectId) predicates.push(`s.parent_id = $${values.push(parentSubjectId)}`);
  if (postalCode) predicates.push(`s.postal_key = $${values.push(postalCode)}`);
  const filter = predicates.map((predicate) => ` AND ${predicate}`).join('');
  const { rows } = await db.query<TextRow>(
    `WITH candidates AS MATERIALIZED (
       SELECT s.subject_id, s.match_kind, (s.search_key = $1) AS exact
       FROM ${table} s
       WHERE s.search_key >= $1 AND s.search_key < $2${filter}
       ORDER BY s.search_key, s.subject_id
       LIMIT $3
     )
     SELECT w.subject_id, h.version_id, w.match_kind, w.exact
     FROM candidates w JOIN geo.gazetteer_head h USING(subject_id)
     WHERE h.retirement IS NULL
     ORDER BY w.exact DESC, w.match_kind, w.subject_id`,
    values,
  );
  return {
    items: rows.slice(0, limit).map((row) => ({
      subjectId: row.subject_id,
      versionId: row.version_id,
      match: matchKinds[row.match_kind]!,
      exact: row.exact,
    })),
    partial: rows.length > limit,
  };
}

/** The exact shape and its evidence originate at the same adopted version. */
export function selectedGeometry(place: PlaceSnapshot, pointId: string | null, boundary: PlaceBoundary | null) {
  if (boundary)
    return {
      geometry: boundary.geometry,
      accuracyMeters: boundary.accuracyMeters,
      source: boundary.source,
      citation: boundary.citation,
    };
  const point = place.points.find(({ claimId }) => claimId === pointId);
  if (!point) return null;
  return {
    geometry: { type: 'Point' as const, coordinates: point.coordinates },
    accuracyMeters: point.accuracyMeters,
    source: place.source,
    citation: place.citation,
  };
}
