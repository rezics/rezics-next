// SPDX-License-Identifier: Apache-2.0
import { Check } from 'typebox/schema';
import type { Static } from 'typebox/type';
import * as t from './schema-builders.ts';

const uuid = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
const instant = t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });

/** A work follows the current selection. An exact citation identifies its cut independently of delivery. */
export const videoReferenceSchema = t.Object(
  {
    subjectId: uuid,
    // A watch statement or publication can be cited even before the cut is known.
    sourceId: t.Optional(uuid),
    timelineId: t.Optional(uuid),
    packageRevisionId: t.Optional(uuid),
    startMs: t.Optional(instant),
    endMs: t.Optional(t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER })),
  },
  {
    additionalProperties: false,
    dependentRequired: { packageRevisionId: ['timelineId'], startMs: ['timelineId'], endMs: ['startMs'] },
  },
);

export type VideoReference = Static<typeof videoReferenceSchema>;

export function isVideoReference(value: unknown): value is VideoReference {
  if (!Check(videoReferenceSchema, value)) return false;
  const { timelineId, packageRevisionId, startMs, endMs } = value as VideoReference;
  if ((startMs !== undefined || packageRevisionId !== undefined) && !timelineId) return false;
  return endMs === undefined || (startMs !== undefined && endMs > startMs);
}

/** Use integer arithmetic throughout, including at 0 ms and across an hour boundary. */
export function videoTime(ms: number): string {
  const pair = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(ms / 3_600_000);
  const minutes = pair(Math.floor(ms / 60_000) % 60);
  const seconds = pair(Math.floor(ms / 1000) % 60);
  const fraction = ms % 1000;
  return (
    (hours ? pair(hours) + ':' : '') +
    minutes +
    ':' +
    seconds +
    (fraction ? '.' + String(fraction).padStart(3, '0') : '')
  );
}

export function videoInterval({ startMs, endMs }: VideoReference): string {
  if (startMs === undefined) return '';
  return videoTime(startMs) + (endMs === undefined ? '' : '–' + videoTime(endMs));
}
