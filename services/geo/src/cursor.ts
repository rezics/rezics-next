import { createHash } from 'node:crypto';
import { GeoInputError } from './contract';
import { identifier } from './input';
import type { ValidQuery } from './input';

type FeatureCursor = { subjectId: string; distance: number | null };
type ClusterCursor = { x: number; y: number };

export function featureCursor(query: ValidQuery) {
  const cursor = codec(query);
  return {
    encode(value: FeatureCursor) {
      return cursor.encode([value.subjectId, value.distance]);
    },
    decode(): FeatureCursor | null {
      const value = cursor.decode();
      if (!value) return null;
      const [id, distance] = value;
      if (query.window.kind === 'radius') {
        if (typeof distance !== 'number' || !Number.isFinite(distance) || distance < 0 || distance > 100_000.001) {
          throw new GeoInputError('Invalid Geo radius cursor.');
        }
      } else if (distance !== null) {
        throw new GeoInputError('Invalid Geo feature cursor.');
      }
      return { subjectId: identifier(id), distance };
    },
  };
}

export function clusterCursor(query: ValidQuery, cells: number) {
  const cursor = codec(query);
  return {
    encode(value: ClusterCursor) {
      return cursor.encode([value.x, value.y]);
    },
    decode(): ClusterCursor | null {
      const value = cursor.decode();
      if (!value) return null;
      if (!value.every((cell) => typeof cell === 'number' && Number.isInteger(cell) && cell >= 0 && cell < cells)) {
        throw new GeoInputError('Invalid Geo cluster cursor.');
      }
      return { x: value[0] as number, y: value[1] as number };
    },
  };
}

function codec(query: ValidQuery) {
  const queryId = createHash('sha256')
    .update(JSON.stringify([query.window, query.mode, query.zoom]))
    .digest('hex');
  return {
    encode(key: [unknown, unknown]) {
      return Buffer.from(JSON.stringify([1, queryId, ...key])).toString('base64url');
    },
    decode(): [unknown, unknown] | null {
      if (!query.cursor) return null;
      try {
        const bytes = Buffer.from(query.cursor, 'base64url');
        if (bytes.toString('base64url') !== query.cursor) throw new Error();
        const record: unknown = JSON.parse(bytes.toString());
        if (!Array.isArray(record) || record.length !== 4 || record[0] !== 1 || record[1] !== queryId)
          throw new Error();
        return [record[2], record[3]];
      } catch {
        throw new GeoInputError('Invalid Geo query cursor.');
      }
    },
  };
}
