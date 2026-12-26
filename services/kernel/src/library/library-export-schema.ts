import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { exportSections, LIBRARY_EXPORT_FORMAT } from './library-export-format.ts';

const closed = { additionalProperties: false } as const;
const text = t.String();
const sections = t.Tuple([
  t.Literal('entries'),
  t.Literal('labels'),
  t.Literal('assignments'),
  t.Literal('sessions'),
  t.Literal('holdings'),
  t.Literal('collections'),
  t.Literal('collectionPins'),
  t.Literal('bangumiUploads'),
  t.Literal('bangumiEvidence'),
  t.Literal('malImports'),
  t.Literal('units'),
  t.Literal('history'),
  t.Literal('occurrences'),
  t.Literal('malEvidence'),
  t.Literal('annotations'),
  t.Literal('provenance'),
  t.Literal('journals'),
  t.Literal('vndbUploads'),
  t.Literal('vndbEvidence'),
  t.Literal('anilistUploads'),
  t.Literal('anilistEvidence'),
  t.Literal('hostedReading'),
]);
export const manifestFields = {
  format: t.Literal(LIBRARY_EXPORT_FORMAT),
  version: t.Literal(1),
  coverage: t.Literal('private-library-owner-facts-v1'),
  exportId: text,
  capturedAt: text,
  expiresAt: text,
  privacy: t.Literal('private'),
  completeness: t.Literal('supported-native-facts'),
  sections,
  omissions: t.Record(text, text),
  fullExport: t.Literal(false),
};
const sectionTotal = t.Object({ rows: t.Integer({ minimum: 0 }), recordBytes: t.Integer({ minimum: 0 }) }, closed);
function sectionTotals() {
  return memoizedValue(sectionTotals, () =>
    t.Object(Object.fromEntries(exportSections.map((section) => [section, sectionTotal])), closed),
  );
}
export function finalManifest() {
  return memoizedValue(finalManifest, () =>
    t.Object(
      {
        ...manifestFields,
        rows: t.Integer({ minimum: 0 }),
        recordBytes: t.Integer({ minimum: 0 }),
        sectionTotals: sectionTotals(),
      },
      closed,
    ),
  );
}
