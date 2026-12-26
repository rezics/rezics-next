import { catalogueWebUrl } from '@rezics/definitions/contract';
import { duplicateReleaseIndex, type BenchmarkReportCommand } from '@rezics/document/benchmark-reports';

type Publication = Extract<BenchmarkReportCommand, { kind: 'report' }>;

// The closed command has already checked the individual fields. Keep publication controls out of the evidence.
export function collectReport({ kind, subjectId, visibility, ...evidence }: Publication) {
  if (evidence.source && catalogueWebUrl(evidence.source)?.protocol !== 'https:') return null;
  if (duplicateReleaseIndex(evidence.results) !== -1) return null;
  return { subjectId, public: visibility === 'public', evidence };
}
