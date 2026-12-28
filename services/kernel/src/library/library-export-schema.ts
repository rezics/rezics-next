import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { exportSections, LIBRARY_EXPORT_FORMAT, type LibraryExportSection } from './library-export-format.ts';

const closed = { additionalProperties: false } as const;
const text = t.String();
export function manifestFields() {
  return memoizedValue(manifestFields, () => {
    const sections = t.Unsafe<[...typeof exportSections]>(t.Tuple(exportSections.map((section) => t.Literal(section))));
    return {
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
  });
}
const sectionTotal = t.Object({ rows: t.Integer({ minimum: 0 }), recordBytes: t.Integer({ minimum: 0 }) }, closed);
export function sectionTotals() {
  return memoizedValue(sectionTotals, () =>
    t.Object(
      Object.fromEntries(exportSections.map((section) => [section, sectionTotal])) as Record<
        LibraryExportSection,
        typeof sectionTotal
      >,
      closed,
    ),
  );
}
export function finalManifest() {
  return memoizedValue(finalManifest, () =>
    t.Object(
      {
        ...manifestFields(),
        rows: t.Integer({ minimum: 0 }),
        recordBytes: t.Integer({ minimum: 0 }),
        sectionTotals: sectionTotals(),
      },
      closed,
    ),
  );
}
