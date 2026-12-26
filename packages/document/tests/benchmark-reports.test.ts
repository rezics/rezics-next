// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import { compareBenchmarkReports, type BenchmarkReport } from '../src/benchmark-reports.ts';

test('a URL in the citation can repeat a linked paper with incomplete or conflicting observations', () => {
  const releaseId = crypto.randomUUID();
  const other = crypto.randomUUID();
  const unmatched = crypto.randomUUID();
  const common = {
    subjectId: crypto.randomUUID(),
    method: 'Test set 2',
    metric: 'Change',
    unit: 'points',
    lowerIsBetter: false,
    conditions: 'Under 10 ms',
    visibility: 'public',
    origin: 'external',
    owned: false,
    createdAt: '2026-06-12T18:00:00Z',
  } as const;
  const article: BenchmarkReport = {
    ...common,
    id: crypto.randomUUID(),
    publisher: 'Lab',
    source: 'https://example.org/paper#table-2',
    results: [
      { releaseId, score: 0, samples: 12 },
      { releaseId: other, score: -2, samples: 20 },
    ],
  };
  const excerpt: BenchmarkReport = {
    ...common,
    id: crypto.randomUUID(),
    publisher: 'Reader',
    citation: 'https://EXAMPLE.org/paper#page=3',
    results: [
      { releaseId: other, score: -2, samples: 12 },
      { releaseId, score: 0 },
      { releaseId: unmatched, score: 4 },
    ],
  };
  expect(compareBenchmarkReports(article, excerpt, { sameContributor: false })).toEqual({
    sameSource: true,
    mismatches: [],
    rows: [
      { releaseId, first: 0, second: 0 },
      { releaseId: other, first: -2, second: -2, repeated: 'conflict' },
      { releaseId: unmatched, first: null, second: 4 },
    ],
  });
  const ambiguous = { ...excerpt, results: [...excerpt.results, { releaseId, score: 8 }] };
  expect(() => compareBenchmarkReports(article, ambiguous, { sameContributor: false })).toThrow(TypeError);
});
