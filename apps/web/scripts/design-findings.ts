import { appendFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const localFile = (path: string) => existsSync(path) && lstatSync(path).isFile();
const snapshot = (journal: string) => Bun.hash(readFileSync(journal)).toString(16);

type Finding = {
  journal: string;
  revision: string;
  action: 'revisit' | 'observed';
  observation: string;
  next: string;
};

export function recordFinding(directory: string, finding: Omit<Finding, 'journal'>) {
  const journal = join(directory, 'task.md');
  const file = join(directory, 'findings.jsonl');
  if (!localFile(journal) || (existsSync(file) && !localFile(file)))
    throw new Error('Choose an existing local journal.');
  appendFileSync(file, JSON.stringify({ ...finding, journal: snapshot(journal) }) + '\n');
}

const cell = (value: string) => value.replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
export function reviewIndex(root: string) {
  mkdirSync(root, { recursive: true });
  const rows: [string, string, string, string, string][] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const name = entry.name;
    if (!entry.isDirectory() || !/^[a-z0-9][a-z0-9_-]*$/.test(name)) continue;
    const directory = join(root, name);
    const journal = join(directory, 'task.md');
    const history = join(directory, 'findings.jsonl');
    const notes = localFile(journal);
    const brief = localFile(join(directory, 'dispatch.md'));
    if (!brief && !notes) continue;
    const last = localFile(history) ? readFileSync(history, 'utf8').trim().split('\n').at(-1) : null;
    const finding = last ? (JSON.parse(last) as Finding) : undefined;
    const status = !notes
      ? 'Awaiting journal'
      : !finding
        ? 'Awaiting review'
        : finding.journal !== snapshot(journal)
          ? 'Journal changed'
          : finding.action === 'revisit'
            ? 'Revisit'
            : 'Observed';
    const links = ['[' + name + '](' + name + '/' + (notes ? 'task.md' : 'dispatch.md') + ')'];
    if (localFile(join(directory, 'review.html'))) links.push('[Compare](' + name + '/review.html#blind)');
    if (finding) links.push('[History](' + name + '/findings.jsonl)');
    rows.push([
      status,
      links.join(' · '),
      finding?.revision ?? '',
      cell(finding?.observation ?? ''),
      cell(finding?.next ?? ''),
    ]);
  }
  const path = join(root, 'reviews.generated.md');
  const header = [
    '# Interface reviews',
    '',
    'Changed journals need another reading. Findings refer to the recorded revision. Observed describes only the interaction or evidence named in that row. Release qualification is separate.',
    '',
    '| Status | Journey | Source | Last observation | Next action or limit |',
    '| --- | --- | --- | --- | --- |',
  ];
  const stages = ['Revisit', 'Journal changed', 'Awaiting review', 'Awaiting journal', 'Observed'];
  rows.sort((a, b) => stages.indexOf(a[0]) - stages.indexOf(b[0]) || a[1].localeCompare(b[1]));
  writeFileSync(path, [...header, ...rows.map((row) => '| ' + row.join(' | ') + ' |'), ''].join('\n'));
  console.log(path);
}
