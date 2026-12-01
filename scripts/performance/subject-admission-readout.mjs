const scopeFields = ['runId', 'clock', 'workload', 'release', 'consumer', 'incarnation', 'resetRevision'];
const isIdentity = (value) => typeof value === 'string' && value.length > 0;
const isTime = (value) => Number.isFinite(value) && value >= 0;

function isBracket(value) {
  return Array.isArray(value) && value.length === 2 && isTime(value[0]) && isTime(value[1]) && value[0] <= value[1];
}

function sameSlot(left, right) {
  return left?.key === right.key && left.title === right.title;
}

function sameBirth(left, right) {
  return (
    left &&
    right &&
    left.id === right.id &&
    left.home === right.home &&
    left.epoch === right.epoch &&
    left.position === right.position
  );
}

function validCut(cut, scope, initial) {
  if (
    cut?.complete !== true ||
    !scopeFields.every((field) => cut[field] === scope[field]) ||
    !isBracket(cut.readBracketMs) ||
    !isBracket(cut.nativeReadBracketMs) ||
    cut.nativeReadBracketMs[0] < cut.readBracketMs[0] ||
    cut.nativeReadBracketMs[1] > cut.readBracketMs[1] ||
    !Array.isArray(cut.roster) ||
    cut.roster.length !== initial.length ||
    !Array.isArray(cut.books)
  )
    return false;

  const ids = new Set();
  const points = new Set();
  let born = 0;
  for (const [index, entry] of cut.roster.entries()) {
    if (!sameSlot(entry, initial[index])) return false;
    if (entry.birth === null) continue;
    const { id, home, epoch, position } = entry.birth ?? {};
    const book = cut.books[born++];
    const point = `${home}/${epoch}/${position}`;
    if (
      !isIdentity(id) ||
      ids.has(id) ||
      !Number.isInteger(home) ||
      home < 0 ||
      home >= 4096 ||
      !Number.isSafeInteger(epoch) ||
      epoch < 1 ||
      typeof position !== 'string' ||
      !/^[1-9]\d{0,18}$/.test(position) ||
      BigInt(position) > 9_223_372_036_854_775_807n ||
      points.has(point) ||
      book?.id !== id ||
      book.home !== home ||
      book.epoch !== epoch ||
      book.birth?.epoch !== epoch ||
      book.birth.position !== position
    )
      return false;
    ids.add(id);
    points.add(point);
  }
  return born === cut.books.length;
}

function matchesBook(book, slot, birth) {
  return (
    birth &&
    book?.id === birth.id &&
    book.home === birth.home &&
    book.title === slot.title &&
    book.revision === 1 &&
    book.etag === '"1"' &&
    isBracket(book.enqueueBracketMs)
  );
}

/** Report offers and exact native births observed by the terminal cut on the fixture clock. */
export function summarizeSubjectAdmission(receipt) {
  const { admission, plannedCohortCuts } = receipt ?? {};
  const { originMs, maxOutstanding, initial, warmup, ledger } = admission ?? {};
  const { opening, terminal } = plannedCohortCuts ?? {};
  const scope = Object.fromEntries(scopeFields.map((field) => [field, opening?.[field]]));
  if (
    !isTime(originMs) ||
    !Number.isSafeInteger(maxOutstanding) ||
    maxOutstanding < 1 ||
    !Array.isArray(initial) ||
    !Array.isArray(warmup) ||
    warmup.length === 0 ||
    !Array.isArray(ledger) ||
    ledger.length === 0 ||
    initial.length !== warmup.length + ledger.length ||
    Array.from(initial).some((slot) => !isIdentity(slot?.key) || !isIdentity(slot.title) || slot.birth !== null) ||
    new Set(initial.map(({ key }) => key)).size !== initial.length ||
    scope.clock !== 'fixture-monotonic' ||
    !scopeFields.every((field) => isIdentity(scope[field])) ||
    !validCut(opening, scope, initial) ||
    !validCut(terminal, scope, initial) ||
    opening.readBracketMs[1] > originMs ||
    opening.readBracketMs[1] >= terminal.readBracketMs[0]
  )
    return null;

  for (const [index, entry] of warmup.entries()) {
    const slot = initial[index];
    const birth = opening.roster[index].birth;
    if (
      entry?.key !== slot.key ||
      !matchesBook(entry.book, slot, birth) ||
      !sameBirth(birth, terminal.roster[index].birth) ||
      entry.book.enqueueBracketMs[1] > opening.readBracketMs[0]
    )
      return null;
  }

  const counts = {
    planned: ledger.length,
    attempted: 0,
    httpAcknowledged: 0,
    nativeAdmitted: 0,
    skipped: 0,
    failed: 0,
    failedWithNativeAdmission: 0,
  };
  const offers = [];
  const homeCounts = new Map();
  const lastOffsetMs = terminal.readBracketMs[0] - originMs;
  let previousPlannedOffsetMs = 0;
  let previousOfferOffsetMs = 0;
  let outstandingEnds = [];
  for (const [index, entry] of ledger.entries()) {
    const offset = warmup.length + index;
    const slot = initial[offset];
    const nativeBirth = terminal.roster[offset].birth;
    if (!sameSlot(entry?.planned, slot) || opening.roster[offset].birth !== null) return null;
    const {
      status,
      planned: { offsetMs: plannedOffsetMs },
      sentOffsetMs,
      completedOffsetMs,
    } = entry;
    const skipped = status === 'skipped';
    const decisionOffsetMs = skipped ? entry.skippedOffsetMs : sentOffsetMs;
    if (
      !isTime(plannedOffsetMs) ||
      plannedOffsetMs < previousPlannedOffsetMs ||
      !isTime(decisionOffsetMs) ||
      decisionOffsetMs < plannedOffsetMs ||
      decisionOffsetMs < previousOfferOffsetMs ||
      decisionOffsetMs > lastOffsetMs
    )
      return null;

    // Equal clock readings cannot establish whether completion preceded the next offer decision.
    outstandingEnds = outstandingEnds.filter((completed) => completed >= decisionOffsetMs);
    let httpRequestStartOffsetMs = null;
    let httpResponseOffsetMs = null;
    if (skipped) {
      if (
        entry.reason !== 'outstanding-limit' ||
        sentOffsetMs !== null ||
        completedOffsetMs !== null ||
        nativeBirth !== null ||
        outstandingEnds.length < maxOutstanding
      )
        return null;
      counts.skipped++;
    } else {
      if (
        !isTime(completedOffsetMs) ||
        completedOffsetMs < sentOffsetMs ||
        completedOffsetMs > lastOffsetMs ||
        outstandingEnds.filter((completed) => completed > sentOffsetMs).length >= maxOutstanding
      )
        return null;
      counts.attempted++;
      outstandingEnds.push(completedOffsetMs);
      if (status === 'completed') {
        const acknowledged = entry.book;
        if (!matchesBook(acknowledged, slot, nativeBirth)) return null;
        httpRequestStartOffsetMs = acknowledged.enqueueBracketMs[0] - originMs;
        httpResponseOffsetMs = acknowledged.enqueueBracketMs[1] - originMs;
        if (httpRequestStartOffsetMs < sentOffsetMs || httpResponseOffsetMs > completedOffsetMs) return null;
        counts.httpAcknowledged++;
      } else {
        if (status !== 'failed' || typeof entry.error !== 'string') return null;
        counts.failed++;
        if (nativeBirth) counts.failedWithNativeAdmission++;
      }
    }
    if (nativeBirth) {
      counts.nativeAdmitted++;
      const { home } = nativeBirth;
      homeCounts.set(home, (homeCounts.get(home) ?? 0) + 1);
    }
    offers.push({
      key: slot.key,
      title: slot.title,
      status,
      plannedOffsetMs,
      offerStartOffsetMs: sentOffsetMs,
      completedOffsetMs,
      skippedOffsetMs: skipped ? decisionOffsetMs : null,
      httpRequestStartOffsetMs,
      httpResponseOffsetMs,
      nativeBirth: nativeBirth && {
        id: nativeBirth.id,
        home: nativeBirth.home,
        epoch: nativeBirth.epoch,
        position: nativeBirth.position,
      },
    });
    previousPlannedOffsetMs = plannedOffsetMs;
    previousOfferOffsetMs = decisionOffsetMs;
  }
  return {
    scope,
    originMs,
    maxOutstanding,
    terminalReadBracketMs: terminal.readBracketMs,
    counts,
    offers,
    nativeAdmissionsByHome: Array.from(homeCounts, ([home, books]) => ({ home, books })).sort(
      (a, b) => a.home - b.home,
    ),
  };
}
