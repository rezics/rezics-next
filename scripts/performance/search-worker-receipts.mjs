import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { summarizeSubjectAdmission } from './subject-admission-readout.mjs';
import { summarizeSubjectBookBacklog } from './subject-book-backlog.mjs';
import { summarizeSubjectCohort } from './subject-cohort-readout.mjs';
import { summarizeSubjectQueue } from './subject-queue-readout.mjs';

// Offline diagnostics for the registered route-level capture. A settlement is not an HTTP visibility proof.
export function summarizeSearchWorkerWindow(window) {
  const active = ({ generations = [] } = {}) =>
    generations.filter(({ state }) => state === 'active').map(({ generation }) => generation);
  const start = active(window.rebuildAtStart);
  const end = active(window.rebuildAtEnd);
  const generation = start.length === 1 && end.length === 1 && start[0] === end[0] ? start[0] : null;
  const samples = (window.birthsAndSettlements ?? []).map(({ g, born, settled }) => ({
    generation: g,
    role: generation === null ? 'unqualified' : g === generation ? 'active-at-both-edges' : 'other',
    births: born,
    settlements: settled,
    sampledRate: window.observedBacklog?.[g] ?? null,
  }));
  const live = samples.filter((sample) => sample.role === 'active-at-both-edges');
  const probe = window.visibility ?? null;
  return {
    foreground: {
      okPerSecond: window.correctPerSecond,
      durableUniqueCommits: window.uniqueCommitted ?? null,
    },
    live: live.length === 1 ? live[0] : null,
    other: samples.filter((sample) => sample.role !== 'active-at-both-edges'),
    observedVisibility: probe
      ? {
          observations: probe.observed,
          createFailures: probe.createFailures,
          notObservedAfterAck: probe.notObservedAfterAck,
          observationLimitMs: probe.maxObservationMs,
          latencyByRouteMs: probe.observedLatencyMs,
        }
      : null,
    ordinarySubjectQueue:
      window.ordinarySubjectQueue == null ? null : summarizeSubjectQueue(window.ordinarySubjectQueue),
    ...(window.ordinarySubjectCohort !== undefined && {
      ordinarySubjectCohort: summarizeSubjectCohort(window.ordinarySubjectCohort),
    }),
    ...(window.admission !== undefined && { ordinarySubjectAdmission: summarizeSubjectAdmission(window) }),
    ...(window.bookBacklogEvidence !== undefined && {
      ordinarySubjectBookBacklog: summarizeSubjectBookBacklog(window),
    }),
    // This input does not bind owner certificate, exact created title, expected ID or each public route.
    // Missing or late visibility is not necessarily relay lag; observed visibility cannot qualify release here.
    freshnessAcceptance: 'not-evaluated',
    databaseWaitSamples: window.databaseWaitSamples ?? null,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , path, ...windows] = process.argv;
  if (!path || !windows.length) throw Error('Usage: node search-worker-receipts.mjs <report.json> <window> [...]');
  const report = JSON.parse(readFileSync(path, 'utf8'));
  const summary = Object.fromEntries(
    windows.map((window) => {
      if (!Object.hasOwn(report, window)) throw Error(`No capture window: ${window}`);
      return [window, summarizeSearchWorkerWindow(report[window])];
    }),
  );
  console.log(JSON.stringify(summary, null, 2));
}
