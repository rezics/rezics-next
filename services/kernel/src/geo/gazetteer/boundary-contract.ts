import { Type, type Static } from 'typebox';
import { Value } from 'typebox/value';

const closed = { additionalProperties: false } as const;
const position = Type.Tuple([Type.Number({ minimum: -180, maximum: 180 }), Type.Number({ minimum: -90, maximum: 90 })]);
const maxPositions = 4096;
const ring = Type.Array(position, { minItems: 4, maxItems: maxPositions });
const polygon = Type.Array(ring, { minItems: 1, maxItems: maxPositions / 4 });

export const PlaceBoundaryGeometrySchema = Type.Union([
  Type.Object({ type: Type.Literal('Polygon'), coordinates: polygon }, closed),
  Type.Object(
    {
      type: Type.Literal('MultiPolygon'),
      coordinates: Type.Array(polygon, { minItems: 1, maxItems: maxPositions / 4 }),
    },
    closed,
  ),
]);

export const PlaceBoundarySourceSchema = Type.Object(
  {
    source: Type.Literal('mlit_n03'),
    external_id: Type.String({ pattern: '^[0-9]{5}$' }),
    record_revision: Type.String({ pattern: '^[2-9][0-9]{3}-[0-9]{2}-[0-9]{2}$' }),
    digest: Type.String({ pattern: '^[a-f0-9]{64}$' }),
    converter_revision: Type.Literal('mlit-n03@1'),
    field_group: Type.Literal('facts'),
  },
  closed,
);
export const PlaceBoundarySnapshotSchema = Type.Object(
  {
    source: PlaceBoundarySourceSchema,
    citation: Type.String({ minLength: 1, maxLength: 200 }),
    wikidataId: Type.String({ pattern: '^Q[1-9][0-9]{0,15}$' }),
    geometry: PlaceBoundaryGeometrySchema,
    accuracyMeters: Type.Null(),
  },
  closed,
);
const uuid = Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
export const PlaceBoundaryProposalSchema = Type.Object(
  { subjectId: uuid, boundary: PlaceBoundarySnapshotSchema },
  closed,
);
export const PlaceBoundaryCandidateSchema = Type.Object({ subjectId: uuid, boundaryCandidateId: uuid }, closed);
export const PlaceBoundaryReviewSchema = Type.Object(
  { ...PlaceBoundaryCandidateSchema.properties, boundary: PlaceBoundarySnapshotSchema },
  closed,
);
export type PlaceBoundary = Static<typeof PlaceBoundarySnapshotSchema>;
export type PlaceBoundaryGeometry = Static<typeof PlaceBoundaryGeometrySchema>;
export type PlaceBoundaryProposal = Static<typeof PlaceBoundaryProposalSchema>;
export type PlaceBoundaryCandidateRef = Static<typeof PlaceBoundaryCandidateSchema>;
export type PlaceGeometryValidator = (geometry: PlaceBoundaryGeometry) => Promise<void>;

export function validPlaceBoundary(input: unknown): input is PlaceBoundaryProposal {
  if (!Value.Check(PlaceBoundaryProposalSchema, input)) return false;
  const { citation, source, geometry } = input.boundary;
  const date = new Date(source.record_revision);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== source.record_revision) return false;
  const year = source.record_revision.slice(0, 4);
  const dateKey = source.record_revision.replaceAll('-', '');
  const prefecture = source.external_id.slice(0, 2);
  if (citation !== `https://nlftp.mlit.go.jp/ksj/gml/data/N03/N03-${year}/N03-${dateKey}_${prefecture}_GML.zip`)
    return false;

  let count = 0;
  for (const area of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
    for (const line of area) {
      count += line.length;
      if (count > maxPositions) return false;
      const first = line[0]!;
      const last = line.at(-1)!;
      if (first[0] !== last[0] || first[1] !== last[1]) return false;
      if (line.some(([lon], i) => i > 0 && Math.abs(lon - line[i - 1]![0]) > 180)) return false;
    }
  }
  return true;
}

/** Core evaluates the exact submitted shape with PostGIS topology checks and no projection mutation. */
export async function validateBoundaryWithGeoCore(
  core: {
    evaluate(input: {
      window: { kind: 'contains'; point: [number, number] };
      location: { geometry: PlaceBoundaryGeometry };
    }): Promise<{ matches: boolean }>;
  },
  geometry: PlaceBoundaryGeometry,
): Promise<void> {
  const polygon = geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates[0]!;
  await core.evaluate({ window: { kind: 'contains', point: polygon[0]![0]! }, location: { geometry } });
}
