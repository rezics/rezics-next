// SPDX-License-Identifier: Apache-2.0
import { Check } from 'typebox/schema';
import type { Static } from 'typebox/type';
import * as t from './schema-builders.ts';

export const mapDefinition = 'rezics.map';
export const mapExtent = 10000;
export const mapMarkerLimit = 200;
export const mapLayerLimit = 20;
export const mapVertexLimit = 64;
export const mapPointLimit = 1024;
const symbol = t.Union([
  t.Literal('pin'),
  t.Literal('star'),
  t.Literal('flag'),
  t.Literal('person'),
  t.Literal('chest'),
  t.Literal('home'),
]);
export const mapLayerIcons = symbol.anyOf.map((icon) => icon.const);

const closed = { additionalProperties: false };
const uuid = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
const key = t.String({ minLength: 1, maxLength: 64 });
const coordinate = t.Integer({ minimum: 0, maximum: mapExtent });
const point = t.Object({ x: coordinate, y: coordinate }, closed);
const layer = t.Object(
  {
    key,
    label: t.String({ maxLength: 60 }),
    color: t.String({ pattern: '^#[a-fA-F0-9]{6}$' }),
    icon: symbol,
    spoiler: t.Boolean(),
  },
  closed,
);
const marker = t.Object(
  {
    key,
    layer: key,
    label: t.Optional(t.String({ maxLength: 120 })),
    note: t.Optional(t.String({ maxLength: 500 })),
    subjectId: t.Optional(uuid),
    shape: t.Union([t.Literal('point'), t.Literal('path'), t.Literal('area')]),
    points: t.Array(point, { minItems: 1, maxItems: mapVertexLimit }),
  },
  closed,
);
const subjectMap = t.Object(
  {
    title: t.String({ maxLength: 160 }),
    upload: t.Optional(uuid),
    layers: t.Array(layer, { minItems: 1, maxItems: mapLayerLimit }),
    markers: t.Array(marker, { minItems: 1, maxItems: mapMarkerLimit }),
  },
  closed,
);

export type SubjectMap = Static<typeof subjectMap>;
export type MapLayer = Static<typeof layer>;
export type MapMarker = Static<typeof marker>;
export type MapPoint = Static<typeof point>;

export function isMapGeometry(shape: MapMarker['shape'], points: readonly MapPoint[]) {
  if (points.length > mapVertexLimit || !points.length) return false;
  const distinct = new Set<number>();
  for (const { x, y } of points) {
    if (![x, y].every((n) => Number.isInteger(n) && n >= 0 && n <= mapExtent)) return false;
    distinct.add(x * (mapExtent + 1) + y);
  }
  if (distinct.size !== points.length) return false;
  if (shape === 'point') return points.length === 1;
  if (shape === 'path') return points.length >= 2;
  const [a, b] = points;
  return !!a && !!b && points.some((p) => (p.x - a.x) * (b.y - a.y) !== (p.y - a.y) * (b.x - a.x));
}

export function isSubjectMap(value: unknown): value is SubjectMap {
  if (!Check(subjectMap, value)) return false;
  const map = value as SubjectMap;
  if (!map.title.trim() || map.layers.some((l) => !l.label.trim())) return false;
  const layers = new Set(map.layers.map((l) => l.key));
  if (layers.size !== map.layers.length || new Set(map.markers.map((m) => m.key)).size !== map.markers.length)
    return false;
  let total = 0;
  return map.markers.every((m) => {
    total += m.points.length;
    return (
      total <= mapPointLimit &&
      layers.has(m.layer) &&
      Boolean(m.subjectId || m.label?.trim()) &&
      isMapGeometry(m.shape, m.points)
    );
  });
}
