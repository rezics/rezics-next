import { expect, test } from 'bun:test';
import { discloseReports, type StoredReport } from '../../src/content/benchmark-reports/disclosure.ts';

test('a handle matching another contributor’s fallback label cannot merge their declarations', () => {
  const subject = crypto.randomUUID();
  const releaseId = crypto.randomUUID();
  const label = 'abc123def4567890';
  const first: StoredReport = {
    id: crypto.randomUUID(),
    owner_id: crypto.randomUUID(),
    subject_id: subject,
    handle: null,
    public: true,
    created_at: new Date(),
    evidence: {
      method: 'Test set 2',
      metric: 'Latency',
      unit: 'ms',
      lowerIsBetter: true,
      conditions: 'Uncached',
      results: [{ releaseId, score: 12 }],
    },
  };
  const second: StoredReport = {
    ...first,
    id: crypto.randomUUID(),
    owner_id: crypto.randomUUID(),
    handle: label,
    evidence: { ...first.evidence, results: [{ releaseId, score: 8 }] },
  };
  const compare = (b: StoredReport) =>
    discloseReports([b, first], null, new Set([subject, releaseId]), { id: first.id, against: b.id }, () => label);
  const page = compare(second);
  expect(page?.reports.map((report) => report.publisher)).toEqual([label, label]);
  expect(page?.comparison).toEqual({
    sameSource: false,
    mismatches: [],
    rows: [{ releaseId, first: 12, second: 8, delta: -4 }],
  });
  expect(compare({ ...second, owner_id: first.owner_id })?.comparison).toEqual({
    sameSource: true,
    mismatches: [],
    rows: [{ releaseId, first: 12, second: 8, repeated: 'conflict' }],
  });
});
