import {
  fillBlanks,
  comparison,
  count,
  difference,
  reconcile,
  repeat,
  type Check,
  type Finding,
  type Row,
} from './records';

function measure(name: string, key: string, expected: string, actual: string, second = key): Check {
  return {
    name,
    fields: key + ',' + expected,
    compare: second + ',' + actual,
    run: (rows, other) => ({
      findings: reconcile(rows, other, key, second, (a, b) => difference(a.get(expected), b.get(actual))),
    }),
  };
}

function neighbors(name: string, offset: 1 | -1): Check {
  return {
    name,
    fields: 'Source',
    compare: 'Source',
    option: 'complete',
    run(rows, other, scope) {
      if (scope !== 'complete') throw Error('Confirm both lists are complete and in order');
      if (repeat(rows, 'Source').length || repeat(other, 'Source').length)
        throw Error('Each occurrence needs its own code');
      const links = (list: Row[]) => new Map(list.map((row, i) => [row, list[i + offset]?.get('Source') ?? null]));
      const old = links(rows),
        next = links(other);
      return {
        findings: reconcile(rows, other, 'Source', 'Source', (a, b) => ({
          state: old.get(a) === next.get(b) ? 'same' : 'changed join',
          before: old.get(a),
          after: next.get(b),
        })),
      };
    },
  };
}

function selectedTitles(name: string, key: string, decision: string, accepted: string, skip: string): Check {
  return {
    name,
    fields: key + ',Title',
    compare: key + ',' + decision + (decision === 'Print' ? ',Title' : ''),
    run(rows, other) {
      const titles: string[] = [];
      const findings = reconcile(rows, other, key, key, (a, b) => {
        const title = (decision === 'Print' ? b : a).get('Title');
        if (b.get(decision) === skip) return { state: 'excluded' };
        if (b.get(decision) !== accepted || !title.trim() || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(title))
          return { state: 'check' };
        titles.push(title);
        return { state: 'candidate', title };
      });
      return { findings, ...(titles.length ? { file: { name: 'candidates.txt', text: titles.join('\n') } } : {}) };
    },
  };
}

// A changed face invalidates every old copy, even when the count did not change.
function printRun(rows: Row[], other: Row[]) {
  const findings = reconcile(rows, other, 'Source', 'Source', (a, b) => {
    const was = count(a.get('Copies')),
      now = count(b.get('Copies'));
    const faces = ['Front', 'Back'];
    if (was === null || now === null || faces.some((f) => !a.get(f).trim() || !b.get(f).trim()))
      return { state: 'check' };
    const changed = faces.some((f) => a.get(f) !== b.get(f));
    return {
      state: changed || was !== now ? 'revise' : 'same',
      print: changed ? now : Math.max(0, now - was),
      remove: changed ? was : Math.max(0, was - now),
      front: b.get('Front'),
      back: b.get('Back'),
    };
  });
  const totals = { print: 0, remove: 0 };
  if (findings.every((f) => typeof f.print === 'number')) {
    for (const f of findings) {
      totals.print += Number(f.print);
      totals.remove += Number(f.remove);
    }
    findings.push({ state: 'total', ...totals });
  }
  return { findings };
}

export const changes = {
  listings: measure('Listed stock against shelf count', 'Source', 'Expected', 'quantity', 'seller-sku'),
  outlets: measure('Listings against bookings', 'Source,Outlet', 'Booked', 'Listed'),
  comets: measure('Notebook against designations', 'Source', 'Original', 'Current'),
  shows: comparison('Screening report against plan', 'Source', 'Copy,Onscreen'),
  searches: comparison('Searches by barcode and loss date', 'Source,Missing', 'Found,Branch,Finding'),
  tape: comparison('Interview and playback order', 'Source,Piece', 'Title,Play position'),
  album: comparison('Photo sequence per stop', 'Source', 'Finding'),
  bands: comparison('Band identifiers by archive code', 'Source', 'Identifier'),
  zine: comparison('Contributor replies by round', 'Source,Round', 'Update'),
  reprints: {
    name: 'Cards to print and remove',
    fields: 'Source,Front,Back,Copies',
    compare: 'Source,Front,Back,Copies',
    run: printRun,
  },
  retests: selectedTitles('Fix candidates by issue and build', 'Source,Build', 'Result', 'Pass', 'Fail'),
  credits: selectedTitles('Credit proof by order', 'Source', 'Print', 'Print', 'Omit'),
  entrances: neighbors('Changed entrances from the preceding cue', -1),
  directions: neighbors('Changed directions to the following stop', 1),
  ink: {
    name: 'Reveal ink names without changing impressions',
    fields: 'Source,Vial,Ink',
    compare: 'Source,Vial,Ink',
    run(rows, other) {
      const values = new Map<number, string>();
      const findings = reconcile(rows, other, 'Source,Vial', 'Source,Vial', (a, b) => {
        const ink = b.get('Ink');
        if (!ink.trim()) return { state: 'missing' };
        if (a.get('Ink').trim()) return difference(a.get('Ink'), ink);
        if (ink.length > 48 || /[\r\n]/.test(ink)) return { state: 'check' };
        values.set(a.number, ink);
        return { state: 'candidate', ink };
      });
      const file = fillBlanks(rows, 'Ink', values);
      return { findings, ...(file ? { file } : {}) };
    },
  },
} satisfies Record<string, Check>;
