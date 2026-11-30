import { summarizeSubjectCohort } from './subject-cohort-readout.mjs';
import { summarizeSubjectWorkerBacklog } from './subject-worker-backlog.mjs';

const isTime = (time) => Number.isFinite(time) && time >= 0;
const isBracket = (bracket) =>
  Array.isArray(bracket) && bracket.length === 2 && bracket.every(isTime) && bracket[0] <= bracket[1];

/** Match worker-clock spans to Books that stayed checkpoint-uncovered across two native cuts. */
export function summarizeSubjectBookBacklog({ bookBacklogEvidence, clock, workerPid, ordinarySubjectQueue }) {
  const { before, after } = bookBacklogEvidence ?? {};
  if (
    clock !== 'worker-monotonic' ||
    before?.cut?.clock !== 'fixture-monotonic' ||
    !Array.isArray(before.cut.books) ||
    !Array.isArray(after?.cut?.books)
  )
    return null;
  const earlier = before.cut;
  const later = after.cut;
  const laterById = new Map(later.books.map((book) => [book?.id, book]));
  if (laterById.size !== later.books.length) return null;
  // Use only previously observed Books. A later birth cannot backdate an anchor.
  const matched = earlier.books.map((book) => laterById.get(book?.id));
  const cohort = summarizeSubjectCohort({
    mode: 'paced-writes',
    cuts: [earlier, { ...later, books: matched }],
  });
  if (!cohort) return null;

  const start = before.workerSample;
  const end = after.workerSample;
  const traceWindow = ordinarySubjectQueue?.intervalMs;
  if (
    !Number.isSafeInteger(workerPid) ||
    workerPid < 1 ||
    start?.pid !== workerPid ||
    end?.pid !== workerPid ||
    !isTime(start.sampledAtMs) ||
    !isTime(end.sampledAtMs) ||
    start.sampledAtMs >= end.sampledAtMs ||
    !isBracket(start.fixtureBracketMs) ||
    !isBracket(end.fixtureBracketMs) ||
    start.fixtureBracketMs[0] < earlier.readBracketMs[1] ||
    end.fixtureBracketMs[1] > later.readBracketMs[0] ||
    start.fixtureBracketMs[1] > end.fixtureBracketMs[0] ||
    !isBracket(traceWindow) ||
    start.sampledAtMs < traceWindow[0] ||
    end.sampledAtMs > traceWindow[1] ||
    ordinarySubjectQueue.consumer !== cohort.scope.consumer ||
    ordinarySubjectQueue.incarnation !== cohort.scope.incarnation ||
    !Array.isArray(ordinarySubjectQueue.scheduleObservations)
  )
    return null;

  const anchors = earlier.books.flatMap(({ id, home, birth }, index) =>
    birth && matched[index].checkpoint === null ? [{ id, home, position: birth.position }] : [],
  );
  const intervalMs = [start.sampledAtMs, end.sampledAtMs];
  const trace = summarizeSubjectWorkerBacklog({
    intervalMs,
    consumer: cohort.scope.consumer,
    observations: ordinarySubjectQueue.scheduleObservations,
    anchorBirths: anchors,
  });
  return trace && { workerPid, intervalMs, anchors, trace };
}
