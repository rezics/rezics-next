import { keys, writeTable, type Study, type Property } from '@rezics/definitions/research-table';
import { isSubjectBoard } from '@rezics/document';
import qrcode from 'qrcode-generator';
import { emptyBoard } from '../../src/threads/subject-boards/layout-model';
import { boardFile } from '../../src/threads/subject-boards/rank-file';
import { count, repeat, type Check, type Row, type Finding } from './records';

function games(rows: Row[], _: Row[], players: string) {
  const size = count(players);
  if (!size) throw Error('Provide a positive player count');
  const board = emptyBoard('tier');
  board.title = 'Game night';
  board.rows = ['First choice', 'Also good', 'Last choice'];
  const findings: Finding[] = [];
  for (const r of rows) {
    const low = count(r.get('Min')),
      high = count(r.get('Max')),
      label = r.get('Title').trim().normalize();
    if (!low || !high || low > high || !label || !['Yes', 'No'].includes(r.get('Available'))) {
      findings.push({ row: r.number, state: 'check' });
      continue;
    }
    if (size < low || size > high || r.get('Available') === 'No') continue;
    if (board.items.some((i) => i.label === label)) throw Error('Distinguish games with identical names');
    board.items.push({ key: crypto.randomUUID(), cell: -1, label });
    findings.push({ row: r.number, state: 'eligible', label });
  }
  if (!board.items.length || !isSubjectBoard(board)) return { findings: [...findings, { state: 'revise shortlist' }] };
  const { content } = boardFile(board, false);
  return { findings, file: { name: 'games.rezics-board.json', text: content } };
}

function labels(rows: Row[]) {
  if (rows.length > 16) throw Error('Use up to 16 room links');
  const findings: Finding[] = [];
  const tiles = rows.map((r, i) => {
    const raw = r.get('Source'),
      url = new URL(raw);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.href.length > 512 ||
      url.search ||
      url.hash ||
      /[\p{Cc}\\]/u.test(raw)
    )
      throw Error('Use a clean HTTPS guest address at row ' + r.number);
    const code = qrcode(0, 'M');
    code.addData(url.href);
    code.make();
    const size = code.getModuleCount();
    let d = '';
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) if (code.isDark(y, x)) d += 'M' + x + ' ' + y + 'h1v1h-1z';
    findings.push({ row: r.number, state: 'scan', position: i + 1, url: url.href });
    return (
      '<svg x="' +
      (i % 2) * 240 +
      '" y="' +
      Math.floor(i / 2) * 240 +
      '" width="240" height="240" viewBox="-4 -4 ' +
      (size + 8) +
      ' ' +
      (size + 8) +
      '"><path d="' +
      d +
      '"/></svg>'
    );
  });
  const text =
    '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="' +
    240 * Math.ceil(tiles.length / 2) +
    '"><rect width="100%" height="100%" fill="white"/>' +
    tiles.join('') +
    '</svg>';
  return { findings, file: { name: 'labels.svg', text } };
}

function descriptions(rows: Row[]) {
  const findings = repeat(rows, 'Title');
  const lines: string[] = [];
  for (const row of rows) {
    const name = row.get('Title'),
      alt = row.get('Finding');
    const length = Array.from(alt).length;
    if (!alt.trim() || length > 150 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(name + alt))
      findings.push({ state: 'review description', row: row.number, length });
    lines.push(name + '\t' + alt);
  }
  return { findings, ...(!findings.length ? { file: { name: 'descriptions.txt', text: lines.join('\r\n') } } : {}) };
}

function reports(
  name: string,
  title: string,
  source: string,
  finding: string,
  fields: string[],
  counts: string[],
): Check {
  const properties: Property[] = fields.map((name, i) => ({
    name,
    key: keys[i]!,
    type: counts.includes(name) ? 'count' : 'text',
  }));
  return {
    name,
    fields: [title, source, finding, ...fields].join(','),
    run(rows) {
      const findings: Finding[] = [];
      const records = rows.map((r, i): Study => {
        const answers: NonNullable<Study['answers']> = {};
        const missing: string[] = [];
        for (const { key, name, type } of properties) {
          const raw = r.get(name);
          if (!raw.trim()) {
            missing.push(name);
            continue;
          }
          const value = type === 'count' ? count(raw) : raw;
          if (value === null) throw Error('Check ' + name + ' at row ' + r.number);
          answers[key] = value;
        }
        if (!r.get(source).trim()) missing.push(source);
        if (!r.get(finding).trim()) missing.push(finding);
        findings.push({ row: r.number, state: missing.length ? 'incomplete' : 'mapped', record: i + 1, missing });
        return {
          id: i + 1,
          title: r.get(title),
          source: r.get(source),
          finding: r.get(finding),
          answers,
          year: null,
          status: 'queue',
        };
      });
      const text = writeTable(
        { format: 'rezics.research-table.v1', rows: records, nextId: records.length + 1, properties },
        false,
      );
      return { findings, file: { name: 'observations.research-table.json', text } };
    },
  };
}

const tea = ['Leaf grams', 'Water millilitres', 'Temperature (C)', 'Steep seconds'];
export const deliveries = {
  games: { name: 'Shortlist games for Rank', fields: 'Title,Min,Max,Available', option: 'players', run: games },
  labels: { name: 'Print guest link codes', fields: 'Source', run: labels },
  descriptions: { name: 'Press descriptions for Word', fields: 'Title,Finding', run: descriptions },
  tea: reports('Tea tasting notes', 'Session', 'Batch', 'Impression', tea, []),
  garden: reports(
    'Garden trial notes',
    'Variety',
    'Plot',
    'Observation',
    ['Trial code', 'Sowing day', 'Seeds planted', 'Seedlings seen'],
    ['Seeds planted', 'Seedlings seen'],
  ),
  project: reports(
    'Project changes',
    'Project and size',
    'Pattern and position',
    'Modification',
    ['Yarn', 'Needle size', 'Gauge', 'Next step'],
    [],
  ),
  field: reports('Field observations', 'Observation time', 'Station', 'Notes', ['Effort', 'Count'], ['Count']),
} satisfies Record<string, Check>;
