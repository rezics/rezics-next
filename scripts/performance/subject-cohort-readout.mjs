const scopeFields = ['runId', 'clock', 'workload', 'release', 'consumer', 'incarnation', 'resetRevision'];
const isIdentity = (value) => typeof value === 'string' && value.length > 0;
const isTime = (value) => Number.isFinite(value) && value >= 0;
const isHome = (value) => Number.isInteger(value) && value >= 0 && value < 4096;
const isEpoch = (value) => Number.isSafeInteger(value) && value > 0;
const nativeMaximum = 9_223_372_036_854_775_807n;
const externalMaximum = BigInt(Number.MAX_SAFE_INTEGER);

function isBracket(value) {
  return Array.isArray(value) && value.length === 2 && value.every(isTime) && value[0] <= value[1];
}

function position(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value)) return;
  const point = BigInt(value);
  return point <= nativeMaximum ? point : undefined;
}

function readBook(book, scope) {
  if (!isIdentity(book?.id) || !isHome(book.home) || !isEpoch(book.epoch)) return;
  const { id, home, epoch, birth, settlement, checkpoint } = book;
  if (birth === null && settlement === null && checkpoint === null)
    return { id, home, epoch, birth: null, settlement: null, checkpoint: null };

  const born = position(birth?.position);
  if (born === undefined || birth.epoch !== epoch) return;
  let settled = null;
  if (settlement !== null) {
    settled = position(settlement?.sourcePosition);
    if (
      settled === undefined ||
      settled < born ||
      settled > externalMaximum ||
      settlement.physicalVersion !== settlement.sourcePosition ||
      settlement.id !== id ||
      settlement.home !== home ||
      settlement.epoch !== epoch ||
      settlement.incarnation !== scope.incarnation ||
      !isIdentity(settlement.visibleTransactionId) ||
      settlement.visibleTransactionId !== settlement.settledTransactionId
    )
      return;
  }

  let covered = null;
  if (checkpoint !== null) {
    covered = position(checkpoint?.position);
    if (
      covered === undefined ||
      covered < born ||
      checkpoint.home !== home ||
      checkpoint.epoch !== epoch ||
      checkpoint.consumer !== scope.consumer
    )
      return;
  }
  return { id, home, epoch, birth: born, settlement: settled, checkpoint: covered };
}

function readCut(cut, scope) {
  if (
    cut?.complete !== true ||
    !scopeFields.every((field) => cut[field] === scope[field]) ||
    !isBracket(cut.readBracketMs) ||
    !Array.isArray(cut.books) ||
    cut.books.length === 0
  )
    return;

  const books = new Map();
  for (const book of cut.books) {
    const evidence = readBook(book, scope);
    if (!evidence || books.has(evidence.id)) return;
    books.set(evidence.id, evidence);
  }
  return { readBracketMs: cut.readBracketMs, books };
}

function regresses(before, after) {
  return before !== null && (after === null || after < before);
}

function compareBooks(previous, next) {
  if (previous.size !== next.size) return;
  const deltas = { births: 0, settlements: 0, checkpoints: 0 };
  const outstandingHomes = new Set();
  let outstandingBooks = 0;
  for (const [id, before] of previous) {
    const after = next.get(id);
    if (
      !after ||
      before.home !== after.home ||
      before.epoch !== after.epoch ||
      (before.birth !== null && after.birth !== before.birth) ||
      regresses(before.settlement, after.settlement) ||
      regresses(before.checkpoint, after.checkpoint)
    )
      return;
    deltas.births += Number(before.birth === null && after.birth !== null);
    deltas.settlements += Number(before.settlement === null && after.settlement !== null);
    deltas.checkpoints += Number(before.checkpoint === null && after.checkpoint !== null);
    // The unchanged checkpoint lineage rules out a rewind between these cuts.
    if (before.birth !== null && after.checkpoint === null) {
      outstandingBooks++;
      outstandingHomes.add(before.home);
    }
  }
  return { deltas, booksAtLeast: outstandingBooks, homesAtLeast: outstandingHomes.size };
}

/** RPC ordering encloses the fixture's window on one worker clock without converting timestamps. */
function encloseWithWorkerSamples(samples, startsAtMs, endsAtMs) {
  const { before, after } = samples ?? {};
  if (
    !Number.isSafeInteger(before?.pid) ||
    before.pid <= 0 ||
    before.pid !== after?.pid ||
    !isTime(before.sampledAtMs) ||
    !isTime(after.sampledAtMs) ||
    before.sampledAtMs >= after.sampledAtMs ||
    !isBracket(before.fixtureBracketMs) ||
    !isBracket(after.fixtureBracketMs) ||
    before.fixtureBracketMs[1] > startsAtMs ||
    after.fixtureBracketMs[0] < endsAtMs
  )
    return null;
  return { pid: before.pid, intervalMs: [before.sampledAtMs, after.sampledAtMs] };
}

/** Compare complete cumulative Book cuts on one clock and one physical Subject incarnation. */
export function summarizeSubjectCohort(capture) {
  const { mode, cuts } = capture ?? {};
  if (
    !['fault-injection', 'finite-drain', 'paced-writes', 'steady-window'].includes(mode) ||
    !Array.isArray(cuts) ||
    cuts.length < 2
  )
    return null;
  const scope = Object.fromEntries(scopeFields.map((field) => [field, cuts[0]?.[field]]));
  if (!scopeFields.every((field) => isIdentity(scope[field]))) return null;

  let previous = readCut(cuts[0], scope);
  if (!previous) return null;
  const first = previous;
  if (
    mode === 'finite-drain' &&
    (!isBracket(capture.resumeBracketMs) ||
      first.readBracketMs[1] > capture.resumeBracketMs[0] ||
      [...first.books.values()].some(
        ({ birth, settlement, checkpoint }) => birth === null || settlement !== null || checkpoint !== null,
      ))
  )
    return null;
  const windows = [];
  for (const cut of cuts.slice(1)) {
    const next = readCut(cut, scope);
    if (!next) return null;
    const startReadBracketMs = previous.readBracketMs;
    const endReadBracketMs = next.readBracketMs;
    const shortest = endReadBracketMs[0] - startReadBracketMs[1];
    const longest = endReadBracketMs[1] - startReadBracketMs[0];
    if (shortest <= 0) return null;
    const comparison = compareBooks(previous.books, next.books);
    if (!comparison) return null;
    const { deltas, booksAtLeast, homesAtLeast } = comparison;
    const window = {
      startReadBracketMs,
      endReadBracketMs,
      deltas,
      outstandingCheckpointWork: {
        intervalMs: [startReadBracketMs[1], endReadBracketMs[0]],
        booksAtLeast,
        homesAtLeast,
      },
    };
    if (mode === 'steady-window') {
      const rates = Object.entries(deltas).map(([name, count]) => [
        name,
        [(1000 * count) / longest, (1000 * count) / shortest],
      ]);
      if (rates.some(([, range]) => !range.every(Number.isFinite))) return null;
      window.rateBoundsPerSecond = Object.fromEntries(rates);
    }
    windows.push(window);
    previous = next;
  }
  if (
    mode === 'finite-drain' &&
    (previous.readBracketMs[0] < capture.resumeBracketMs[1] ||
      [...previous.books.values()].some(({ settlement, checkpoint }) => settlement === null || checkpoint === null))
  )
    return null;
  return {
    mode,
    scope,
    windows,
    ...(mode === 'finite-drain' && { resumeBracketMs: capture.resumeBracketMs }),
    ...((mode === 'finite-drain' || mode === 'paced-writes') && {
      workerClockEnclosure: encloseWithWorkerSamples(
        capture.workerSamples,
        first.readBracketMs[0],
        previous.readBracketMs[1],
      ),
    }),
  };
}
