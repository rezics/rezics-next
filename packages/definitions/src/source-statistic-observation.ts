import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import canonicalize from 'canonicalize';
import { Type, type Static } from 'typebox';

/** Native encoding limits, independent of provider revisions and record populations. */
export const SOURCE_FIGURE_MAX_BINS = 10;
export const SOURCE_FIGURE_MAX_BYTES = 4096;
export const SOURCE_OBSERVATION_MAX_BYTES = 32768;
const closed = { additionalProperties: false } as const;
const safePositive = Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });

/** Only the permitted Bangumi converter may supply these original provider units.
 * Missing fields are unavailable. A partial distribution never asserts coverage.
 */
export const SourceFiguresSchema = Type.Object(
  {
    schemaVersion: Type.Literal(1),
    distribution: Type.Optional(
      Type.Object(
        {
          unit: Type.Literal('ratings'),
          completeness: Type.Union([Type.Literal('complete'), Type.Literal('partial')]),
          bins: Type.Array(
            Type.Object(
              {
                score: Type.Integer({ minimum: 1, maximum: 10 }),
                count: Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
              },
              closed,
            ),
            { minItems: 1, maxItems: SOURCE_FIGURE_MAX_BINS },
          ),
        },
        closed,
      ),
    ),
    rank: Type.Optional(
      Type.Object(
        {
          unit: Type.Literal('subjects'),
          position: safePositive,
          population: Type.Optional(safePositive),
        },
        closed,
      ),
    ),
  },
  closed,
);
export type SourceFigures = Static<typeof SourceFiguresSchema>;

export const SOURCE_OBSERVATION_PAYLOAD_VERSION = 1 as const;

export type SourceObservation = Readonly<{
  sourceAlias?: string;
  sourceRecordId: string;
  count: number;
  figures?: SourceFigures;
  asOf: string;
  scale?: { min: number; max: number };
  mean?: number;
  licence?: string;
  attribution?: string;
  expectedObservation?: string | null;
}>;

/** An observation has no provider revision inferred from its date or digest.
 * Optional figures carry their own native encoding version; scalar digests stay unchanged.
 * CAS provenance is command input, not part of the immutable observed payload.
 * Explicit default aliases and omitted aliases identify the same source observation.
 */
export function sourceObservation(subjectId: string, source: string, value: SourceObservation) {
  const { expectedObservation: _expected, sourceAlias, ...fields } = value;
  const payload = { ...fields, sourceAlias: sourceAlias ?? source };
  const canonical = canonicalize(['source-statistic-observation.v1', subjectId, source, payload]);
  if (typeof canonical !== 'string') throw new TypeError('Source observation must be canonical JSON');
  const bytes = utf8ToBytes(canonical);
  if (bytes.byteLength > SOURCE_OBSERVATION_MAX_BYTES) throw new TypeError('Source observation must be canonical JSON');
  return { digest: bytesToHex(sha256(bytes)), payload };
}
