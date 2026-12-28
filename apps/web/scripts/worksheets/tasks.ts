import { memoTasks } from '../../src/knowledge/memo-import-tasks';
import { repeat, type Check, type Row, type Finding } from './records';

function checklist(name: string, fields: string, instructions: (r: Row) => string[]): Check {
  return {
    name,
    fields,
    run(rows) {
      const findings: Finding[] = [];
      const tasks: string[] = [];
      const seen = new Set<string>();
      for (const r of rows) {
        const values = fields.split(',').map((f) => r.get(f));
        if (values.some((v) => !v.trim() || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(v))) {
          findings.push({ state: 'check', row: r.number });
          continue;
        }
        const lines = instructions(r);
        for (const line of lines) {
          if (seen.has(line)) throw Error('Distinguish the copies or events before making a checklist');
          seen.add(line);
          tasks.push('- [ ] ' + line.replace(/[!-/:-@[-`{-~]/g, '\\$&'));
        }
        findings.push({ state: 'prepared', row: r.number, lines });
      }
      if (findings.some((f) => f.state === 'check')) return { findings };
      const text = tasks.join('\n');
      if (
        new TextEncoder().encode(text).length > 65536 ||
        /\|.*\|/.test(text) ||
        memoTasks(text)?.total !== tasks.length
      )
        throw Error('Check the number of imported tasks');
      return { findings, file: { name: 'checklist.md', text } };
    },
  };
}

export const tasks = {
  orders: {
    name: 'Broadcast and viewing sequences',
    fields: 'Source,Title,Broadcast,Watch',
    run(rows) {
      const findings = ['Source', 'Broadcast', 'Watch'].flatMap((f) => repeat(rows, f));
      for (const r of rows) {
        if (['Broadcast', 'Watch'].some((f) => !/^[1-9]\d{0,8}$/.test(r.get(f))) || !r.get('Title').trim())
          findings.push({ state: 'check', field: 'order or title', value: '', rows: [r.number] });
      }
      if (findings.length) return { findings };
      const ordered = (field: string) => [...rows].sort((a, b) => Number(a.get(field)) - Number(b.get(field)));
      const orderedWatch = ordered('Watch');
      return {
        findings: ordered('Broadcast').map((r, i) => ({
          state: 'ordered',
          broadcast: r.get('Title'),
          broadcastId: r.get('Source'),
          watch: orderedWatch[i]!.get('Title'),
          watchId: orderedWatch[i]!.get('Source'),
        })),
      };
    },
  },
  excerpts: {
    name: 'Pair a source and translation in Dialogue',
    fields: 'Source,Translation',
    run(rows) {
      const findings: Finding[] = [];
      const text = ['# Sample'];
      for (const r of rows) {
        for (const field of ['Source', 'Translation']) {
          const value = r.get(field);
          if (!value.trim() || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value) || /^\s*#/.test(value))
            findings.push({ state: 'check', row: r.number, field });
          text.push('## Human ' + field, value);
        }
      }
      return { findings, ...(!findings.length ? { file: { name: 'sample.md', text: text.join('\n\n') } } : {}) };
    },
  },

  parts: checklist('Part checks by printing and copy', 'Printing,Instrument,Copy,Bars', (r) => [
    [r.get('Printing'), r.get('Instrument'), r.get('Copy'), r.get('Bars')].join(' · '),
  ]),
  audio: checklist('Test each headset twice', 'Room,Receiver,Film', (r) => {
    const prefix = r.get('Room') + ' · ' + r.get('Receiver');
    return [prefix + ' · Test clip', prefix + ' · Narration for ' + r.get('Film')];
  }),
  tracks: {
    name: 'Track conflicts within one pressing',
    fields: 'Release,Source,Position',
    compare: 'Release,Source,Position',
    run(rows, other) {
      const release = rows[0]!.get('Release');
      if (!release.trim() || [...rows, ...other].some((r) => r.get('Release') !== release))
        throw Error('Use one release at a time');
      const issues = [...repeat(rows, 'Source'), ...repeat(other, 'Source')];
      if (issues.length) throw Error('Use one row per track occurrence in each file');
      const positions = new Map(rows.map((r) => [r.get('Source'), r.get('Position')]));
      for (const row of other) {
        if (!positions.has(row.get('Source')) || !row.get('Position').trim())
          throw Error('Check the move at row ' + row.number);
        positions.set(row.get('Source'), row.get('Position'));
      }
      const slots = new Map<string, string[]>();
      for (const [code, position] of positions) {
        const list = slots.get(position) ?? [];
        list.push(code);
        slots.set(position, list);
      }
      const findings: Finding[] = [];
      for (const [position, tracks] of slots)
        if (!position.trim() || tracks.length > 1)
          findings.push({ state: position.trim() ? 'shared position' : 'missing', position, tracks });
      return { findings };
    },
  },
} satisfies Record<string, Check>;
