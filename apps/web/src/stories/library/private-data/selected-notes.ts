import { exampleAccountId as accountId } from '../../../kernel/fake/settings-account';
import {
  encodedRecordBytes,
  exportCoverage,
  type ExportRecord,
  type ExportSectionTotals,
} from '../../../library/private-export/contract';
import { exportRecording, type ExportRecording } from '../../../library/private-export/recording';

/** Fictional Settings owner data, separate from the unmodified producer recording. */
export function notesExample(): ExportRecording {
  const first = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
  const second = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
  const third = '0192f3a0-6c1e-7b2a-9d4e-000000000012';
  const records: ExportRecord[] = [
    {
      section: 'annotations',
      accountId,
      subjectId: first,
      note: 'Bring the illustrated edition to the book club in May.',
      priority: 2,
    },
    {
      section: 'annotations',
      accountId,
      subjectId: second,
      note: 'Look up the translation of the last chapter.',
      priority: null,
    },
    { section: 'annotations', accountId, subjectId: third, note: null, priority: 1 },
    { section: 'provenance', accountId, subjectId: first, observation: { provider: 'anilist', recordId: '0024' } },
  ];
  const coverage = { ...exportCoverage(exportRecording().status), exportId: '0192f3a0-6c1e-7b2a-9d4e-000000000013' };
  const sectionTotals = Object.fromEntries(
    coverage.sections.map((section) => {
      const rows = records.filter((record) => record.section === section);
      return [
        section,
        { rows: rows.length, recordBytes: rows.reduce((n, record) => n + encodedRecordBytes(record), 0) },
      ];
    }),
  ) as ExportSectionTotals;
  const manifest = {
    ...coverage,
    rows: records.length,
    recordBytes: records.reduce((n, r) => n + encodedRecordBytes(r), 0),
    sectionTotals,
  };
  return {
    status: { ...coverage, first: 'settings-example', state: 'collecting' },
    pages: [{ exportId: coverage.exportId, state: 'ready', records, next: null, manifest }],
    artifact: JSON.stringify({ manifest, records }),
  };
}
