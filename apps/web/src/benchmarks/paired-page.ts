import { cohortKey, type BenchmarkDetail } from '@rezics/document/benchmark-tasks';
import { useQuery } from '@tanstack/react-query';
import { BenchmarkVisit } from './shared';
import { useContext, useLayoutEffect } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { readBenchmarks } from './api';

type Page = { cursor: string | undefined; number: number };
export type EvidencePages = Map<string, Page>;

// A ranking can summarize runs that never share a page. Remember where each selected condition was
// seen, then reread just the missing side on demand. Never scan cursors or retain an answer body.
export function usePairedPage({
  selected,
  detail,
  pages,
  remember,
  current,
  accountId,
  releaseId,
  updatedAt,
}: {
  selected: string[];
  detail: BenchmarkDetail;
  pages: EvidencePages;
  remember: (pages: EvidencePages) => void;
  current: Page;
  accountId: string | null;
  releaseId: string | undefined;
  updatedAt: number;
}) {
  const visit = useContext(BenchmarkVisit);
  const present = new Set(detail.runs.map(cohortKey));
  const here = selected.length === 2 ? selected.filter((key) => present.has(key)) : [];
  useLayoutEffect(() => {
    if (!updatedAt || !here.some((key) => !pages.has(key) || pages.get(key)?.cursor !== current.cursor)) return;
    const next = new Map(pages);
    for (const key of here) next.set(key, current);
    remember(next);
  }, [here, current, pages, remember, updatedAt]);

  const missing = here.length === 1 ? selected.find((key) => !present.has(key)) : undefined;
  const source = missing ? pages.get(missing) : undefined;
  const other = source && source.cursor !== current.cursor ? source : undefined;
  const query = { id: detail.id, ...(releaseId && { releaseId }), ...(other?.cursor && { cursor: other.cursor }) };
  const read = useQuery({
    queryKey: ['benchmark-pair', visit.id, getLocale(), accountId, query, updatedAt],
    enabled: !!other && updatedAt > 0,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await readBenchmarks({
        data: { accountId, query },
        ...(visit.headers && { headers: visit.headers }),
        signal,
      });
      if (!result.ok) return result.reason === 'cursor' ? ('restart' as const) : null;
      return result.value.detail ?? null;
    },
  });
  if (!other || !updatedAt) return;
  if (read.isPending) return { state: 'pending' } as const;
  const peer = read.data;
  if (peer === 'restart') return { state: 'restart' } as const;
  if (
    !peer ||
    read.isError ||
    peer.id !== detail.id ||
    peer.tasks.length !== detail.tasks.length ||
    peer.tasks.some((task, i) => task.digest !== detail.tasks[i]?.digest)
  )
    return { state: 'failed', retry: () => void read.refetch(), busy: read.isFetching } as const;
  return {
    state: 'ready',
    runs: peer.runs.filter((run) => cohortKey(run) === missing),
    key: JSON.stringify(selected.map((key) => (key === missing ? other.cursor : current.cursor))),
    numbers: selected.map((key) => (key === missing ? other.number : current.number)),
  } as const;
}
