import type { Pool } from 'pg';
import { withConnection } from '../database/pool.ts';
import { deadlineClient } from './access-port.ts';
import type { GeoSubscriptionRecipient } from './geo-subscription-delivery.ts';

export type GeoSubscriptionSelector =
  | Readonly<{ kind: 'area'; areaSubjectId: string }>
  | Readonly<{ kind: 'radius'; cell: number }>;

const FIRST_ID = '00000000-0000-0000-0000-000000000000';

export async function pageGeoSubscriptionCandidates(
  pool: Pool,
  selector: GeoSubscriptionSelector,
  after: string | null,
  occurredAt: string,
  limit: number,
  deadline: number,
) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 128) throw new RangeError('Invalid Geo candidate page size');
  const fields = `account_id AS "accountId", subscription_id AS "subscriptionId", revision, condition,
    enrolled_at<$3::timestamptz AS enrolled`;
  const page = await withConnection(pool, async (client) => {
    const db = deadlineClient(client, deadline);
    const bind = [
      selector.kind === 'area' ? selector.areaSubjectId : selector.cell,
      after ?? FIRST_ID,
      occurredAt,
      limit,
    ];
    return selector.kind === 'area'
      ? db.query<GeoSubscriptionRecipient & { enrolled: boolean }>(
          `SELECT ${fields} FROM library.geo_subscription WHERE state='active' AND condition->>'kind'='area'
            AND condition->>'areaSubjectId'=$1 AND subscription_id>$2
            ORDER BY subscription_id LIMIT $4`,
          bind,
        )
      : db.query<GeoSubscriptionRecipient & { enrolled: boolean }>(
          `SELECT ${fields} FROM library.geo_subscription WHERE state='active' AND condition->>'kind'='radius'
            AND library.geo_subscription_cell(condition)=$1 AND subscription_id>$2
            ORDER BY subscription_id LIMIT $4`,
          bind,
        );
  });
  return {
    candidates: page.rows.filter(({ enrolled }) => enrolled),
    next: page.rows.length === limit ? page.rows.at(-1)!.subscriptionId : null,
  };
}

/** Coarse seed for exact matching. Bounds must be conservative and split at the antimeridian. */
export function geoRadiusCenterCells(
  boxes: readonly (readonly [west: number, south: number, east: number, north: number])[],
): number[] {
  const cells = new Set<number>();
  for (const [west, south, east, north] of boxes) {
    if (
      ![west, east, south, north].every(Number.isFinite) ||
      west < -180 ||
      east > 180 ||
      south < -90 ||
      north > 90 ||
      west > east ||
      south > north
    )
      throw new RangeError('Invalid Earth candidate bounds');
    const left = Math.floor((west + 180) / 5);
    const right = Math.floor((east + 180) / 5);
    const bottom = Math.floor((south + 90) / 5);
    const top = Math.floor((north + 90) / 5);
    for (let y = bottom; y <= top; y++) {
      for (let x = left; x <= right; x++) cells.add(y * 73 + x);
    }
  }
  return [...cells].sort((left, right) => left - right);
}

type RadiusBox = readonly [west: number, south: number, east: number, north: number];

/** A degree of WGS 84 latitude exceeds 110 km. Use a conservative extent for the 100 km maximum. */
export function geoMaximumRadiusBoxes([longitude, latitude]: readonly [number, number]): RadiusBox[] {
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || Math.abs(longitude) > 180 || Math.abs(latitude) > 90)
    throw new RangeError('Invalid Geo source position');
  const south = Math.max(-90, latitude - 1);
  const north = Math.min(90, latitude + 1);
  const maximumLatitude = Math.max(Math.abs(south), Math.abs(north));
  const delta = 1 / Math.cos((maximumLatitude * Math.PI) / 180);
  if (delta >= 180) return [[-180, south, 180, north]];
  const west = longitude - delta;
  const east = longitude + delta;
  if (west <= -180)
    return [
      [-180, south, east, north],
      [west + 360, south, 180, north],
    ];
  if (east >= 180)
    return [
      [west, south, 180, north],
      [-180, south, east - 360, north],
    ];
  return [[west, south, east, north]];
}
