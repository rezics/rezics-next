import {
  compareBenchmarkReports,
  reportOrigin,
  type BenchmarkMeasurement,
  type BenchmarkReport,
  type BenchmarkReportPage,
  type BenchmarkReportQuery,
} from '@rezics/document/benchmark-reports';

export type StoredReport = {
  id: string;
  owner_id: string;
  subject_id: string;
  public: boolean;
  evidence: BenchmarkMeasurement;
  handle: string | null;
  created_at: Date;
};

export function reportSubjects(row: Pick<StoredReport, 'subject_id' | 'evidence'>) {
  return [row.subject_id, ...row.evidence.results.map((result) => result.releaseId)];
}

/** Conditions and citations can identify any release. Withhold the entire claim and any comparison using it. */
export function discloseReports(
  candidates: StoredReport[],
  viewer: string | null,
  visible: ReadonlySet<string>,
  { id, against }: BenchmarkReportQuery,
  pseudonym: (account: string) => string,
): Pick<BenchmarkReportPage, 'reports' | 'comparison'> | null {
  const available = candidates.filter(
    (row) => (row.public || row.owner_id === viewer) && reportSubjects(row).every((ref) => visible.has(ref)),
  );
  function project(row: StoredReport): BenchmarkReport {
    return {
      ...row.evidence,
      id: row.id,
      subjectId: row.subject_id,
      visibility: row.public ? 'public' : 'private',
      publisher: row.handle ?? pseudonym(row.owner_id),
      owned: row.owner_id === viewer,
      createdAt: row.created_at.toISOString(),
      origin: reportOrigin(row.evidence),
    };
  }
  if (!id) return { reports: available.map(project) };
  const first = available.find((row) => row.id === id);
  if (!first) return null;
  if (!against) return { reports: [project(first)] };
  const second = available.find((row) => row.id === against);
  if (!second) return null;
  const a = project(first);
  const b = project(second);
  return {
    reports: [a, b],
    comparison: compareBenchmarkReports(a, b, { sameContributor: first.owner_id === second.owner_id }),
  };
}
