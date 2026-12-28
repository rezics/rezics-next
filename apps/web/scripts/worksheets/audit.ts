import { count, day, difference, groups, repeat, type Check, type Finding, type Row } from './records';

function pairs(name: string, first: string, second: string): Check {
  return {
    name,
    fields: first + ',' + second,
    run: (rows) => ({
      findings: rows.map((r) => ({ row: r.number, ...difference(r.get(first), r.get(second)) })),
    }),
  };
}
function dates(name: string, field: string, status: string, skip: string[]): Check {
  return {
    name,
    fields: 'Title,Source,' + field + ',' + status,
    option: 'YYYY-MM-DD',
    run(rows, _, today) {
      day(today);
      return {
        findings: rows
          .filter((r) => !skip.includes(r.get(status)))
          .map((r) => {
            const date = r.get(field);
            return {
              row: r.number,
              title: r.get('Title'),
              source: r.get('Source'),
              date,
              state: !date.trim()
                ? 'unscheduled'
                : day(date) < today
                  ? 'overdue'
                  : date === today
                    ? 'today'
                    : 'upcoming',
            };
          })
          .sort((a, b) => a.date.localeCompare(b.date)),
      };
    },
  };
}
function balance(r: Row): Finding {
  const amounts = ['Packed', 'Sold', 'Given away', 'Returned'].map((f) => count(r.get(f)));
  const [packed, sold, gifts, returned] = amounts;
  if (amounts.includes(null)) return { state: 'missing count', row: r.number };
  const delta = packed! - sold! - gifts! - returned!;
  return { row: r.number, state: delta ? 'recount' : 'balanced', delta };
}

function bingo(rows: Row[]) {
  const picks = rows.filter((r) => r.get('Pick') === 'On card');
  const squares = new Set(Array.from({ length: 25 }, (_, i) => 'ABCDE'[Math.floor(i / 5)]! + ((i % 5) + 1)));
  const findings: Finding[] = ['Title', 'Work code', 'Author code'].flatMap((f) => repeat(picks, f));
  for (const r of rows)
    if (!['', 'Spare', 'On card'].includes(r.get('Pick'))) findings.push({ row: r.number, state: 'check pick' });
  for (const pick of picks) {
    if (!/^[A-E][1-5]$/.test(pick.get('Title'))) findings.push({ row: pick.number, state: 'invalid square' });
    squares.delete(pick.get('Title'));
  }
  if (squares.size) findings.push({ state: 'unfilled', squares: [...squares] });
  return { findings };
}

function workloads(rows: Row[]) {
  return {
    findings: Array.from(groups(rows, 'Reader'), ([reader, list]) => {
      const missing = list.filter((r) => count(r.get('Words')) === null);
      const known = list.reduce((total, r) => total + (count(r.get('Words')) ?? 0), 0);
      return {
        state: missing.length || !reader.trim() ? 'incomplete' : 'counted',
        reader,
        known,
        chapters: list.length,
        missing: missing.map((r) => r.number),
      };
    }),
  };
}

function coverage(rows: Row[], targets: Row[]) {
  const sizes = groups(rows, 'Size');
  const planned = groups(targets, 'Size');
  const findings: Finding[] = [...repeat(targets, 'Size')];
  for (const [size, goals] of planned) {
    if (!size.trim() || goals.length !== 1) continue;
    const target = count(goals[0]!.get('Target'));
    const responses = sizes.get(size) ?? [];
    const matches = responses.filter((r) => target !== null && count(r.get('Stitches')) === target);
    findings.push({
      state: !target ? 'check target' : matches.length ? 'covered' : responses.length ? 'retest' : 'untried',
      size,
      target,
      returns: responses.length,
      matched: matches.map((r) => r.number),
    });
  }
  for (const [size, list] of sizes)
    if (!planned.has(size) || !size.trim())
      findings.push({ state: 'unplanned', size, rows: list.map((r) => r.number) });
  return { findings };
}

function overlap(rows: Row[]) {
  let from = 0,
    through = 9999;
  const incomplete: number[] = [];
  for (const r of rows) {
    const start = r.get('Visible from'),
      end = r.get('Visible through');
    if ([start, end].some((v) => v && !/^[1-9]\d{0,3}$/.test(v)) || (start && end && Number(start) > Number(end)))
      throw Error('Invalid year range at row ' + r.number);
    if (!start || !end) incomplete.push(r.number);
    from = Math.max(from, Number(start || 0));
    through = Math.min(through, Number(end || 9999));
  }
  return {
    findings: [
      {
        state: from > through ? 'no overlap' : 'possible years',
        from: from || null,
        through: rows.some((r) => r.get('Visible through')) ? through : null,
        incomplete,
      },
    ],
  };
}

function panels(rows: Row[], _: Row[], target: string) {
  const goal = count(target);
  if (!goal) throw Error('Set a positive exposure goal');
  return {
    findings: Array.from(groups(rows, 'Panel'), ([panel, list]) => {
      let a = 0,
        b = 0;
      const check: number[] = [];
      for (const r of list) {
        const kept = count(r.get('Kept')),
          first = count(r.get('A')),
          next = count(r.get('B'));
        if (kept === null || first === null || next === null || Math.max(first, next) > kept) check.push(r.number);
        a += first ?? 0;
        b += next ?? 0;
      }
      return {
        panel,
        state: check.length || !panel.trim() ? 'check inputs' : 'counted',
        check,
        knownA: a,
        knownB: b,
        ...(!check.length && panel.trim() ? { neededA: Math.max(0, goal - a), neededB: Math.max(0, goal - b) } : {}),
      };
    }),
  };
}

function pending(name: string, fields: string, inspect: (row: Row) => string[]): Check {
  return {
    name,
    fields,
    run: (rows) => ({
      findings: rows.flatMap((r) => {
        const check = inspect(r);
        return check.length ? [{ row: r.number, title: r.get('Title'), state: 'check', check }] : [];
      }),
    }),
  };
}

export const audit = {
  dates: dates('Review commitments', 'Day', 'Action', ['Done', 'Noted']),
  sources: dates('Source checks due', 'Next check', 'Review', []),
  card: { name: 'Bingo exceptions and empty squares', fields: 'Title,Work code,Author code,Pick', run: bingo },
  stock: {
    name: 'Event stock discrepancies',
    fields: 'Packed,Sold,Given away,Returned',
    run: (rows) => ({ findings: rows.map(balance) }),
  },
  words: { name: 'Reading commitments by reader', fields: 'Reader,Words', run: workloads },
  offers: {
    name: 'Repeated main assignments',
    fields: 'Person,Offer',
    run: (rows) => ({
      findings: repeat(
        rows.filter((r) => r.get('Offer') === 'Main'),
        'Person',
      ),
    }),
  },
  tiles: pairs('Glaze labels', 'Expected', 'Seen'),
  claims: pairs('Missing convention bonuses', 'Promised', 'Received'),
  campaign: {
    name: 'Pieces to move back',
    fields: 'Title,Packed,A,B',
    option: 'A or B',
    run(rows, _, team) {
      if (team !== 'A' && team !== 'B') throw Error('Choose A or B');
      return {
        findings: rows.map((r) => ({
          row: r.number,
          piece: r.get('Title'),
          ...difference(r.get(team), r.get('Packed')),
        })),
      };
    },
  },
  proof: pending('Unverified proofs', 'Title,A2,B2', (r) => ['A2', 'B2'].filter((f) => !r.get(f).trim())),
  inserts: pending('Inserts to find or verify', 'Title,Box,Manual,Strip', (r) =>
    ['Box', 'Manual', 'Strip'].filter((f) => r.get(f) !== 'Present'),
  ),
  returns: pending('Rejected pieces still away', 'Title,Decision,Received back', (r) => {
    const received = r.get('Received back');
    if (received.trim()) day(received);
    if (r.get('Decision') === 'Rejected') return received.trim() ? [] : ['Received back'];
    return r.get('Decision') === 'Accepted' ? [] : ['Decision'];
  }),
  dispatch: pending('Publication copies to send', 'Title,Recipient,Format,Sent', (r) =>
    r.get('Sent') === 'Yes' ? [] : [r.get('Recipient'), r.get('Format')],
  ),
  gauge: {
    name: 'Planned sizes missing a matching sample',
    fields: 'Size,Stitches',
    compare: 'Size,Target',
    run: coverage,
  },
  years: { name: 'Possible years from building records', fields: 'Visible from,Visible through', run: overlap },
  mosaic: {
    name: 'Exposures still needed by panel',
    fields: 'Panel,Kept,A,B',
    option: 'frames per panel',
    run: panels,
  },
  kits: {
    name: 'Bobbin packing list',
    fields: 'Title,Bag',
    option: 'project column',
    run(rows, _, project) {
      return {
        findings: rows
          .filter((r) => r.get(project) !== 'Done')
          .map((r) => ({
            state:
              r.get(project) !== 'Need' || !r.get('Bag').trim()
                ? 'verify'
                : r.get('Bag') === project
                  ? 'packed'
                  : 'retrieve',
            row: r.number,
            bobbin: r.get('Title'),
            bag: r.get('Bag'),
          })),
      };
    },
  },
} satisfies Record<string, Check>;
