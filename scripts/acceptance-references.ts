import { spawnSync } from 'node:child_process';
import { posix } from 'node:path';

// Read the existing briefs, journey links and page tables. A source reference identifies a
// review location. Only an execution receipt can show that the scenario passed.
const inventories = ['docs/areas/*.md', 'docs/development/native-journey-map.md', 'apps/web/.storybook/coverage/*.md'];

export type AcceptanceReference = { source: string; inventory: string; line: number; rows: number };

export function acceptanceReferences(
  root: string,
  sources: readonly string[],
  snapshot?: { commit: string; env: NodeJS.ProcessEnv },
): AcceptanceReference[] {
  const wanted = new Set(
    sources.filter((file) => /^(?:apps|packages|services|specs|scripts|tools)\/.+\.(?:[cm]?[jt]sx?|sql)$/.test(file)),
  );
  if (!wanted.size) return [];

  // Search only the inventories, even when a change removes an entire feature. Use a fixed
  // string per basename for selection, then resolve whole paths including Markdown links.
  const patterns = new Set([...wanted].map((file) => posix.basename(file)).filter((name) => !/[\r\n]/.test(name)));
  if (!patterns.size) return [];
  const grep = spawnSync(
    'git',
    [
      '--no-replace-objects',
      'grep',
      '--no-color',
      '--no-textconv',
      '-nIzF',
      '-f',
      '-',
      ...(snapshot ? [snapshot.commit] : ['--untracked']),
      '--',
      ...inventories,
    ],
    {
      cwd: root,
      env: snapshot?.env,
      encoding: 'utf8',
      input: [...patterns].join('\n') + '\n',
      timeout: 2500,
      maxBuffer: 4 * 1024 * 1024,
    },
  );
  if (grep.status === 1 && !grep.error) return [];
  if (grep.status !== 0 || grep.error) throw new Error('Cannot read acceptance references from Git.');

  const hits = new Map<string, AcceptanceReference>();
  for (const record of grep.stdout.split('\n')) {
    if (!record) continue;
    const [name, number, text] = record.split('\0');
    if (!name || !number || !text) continue;
    const inventory = snapshot ? name.slice(snapshot.commit.length + 1) : name;
    const row = new Set<string>();
    for (const match of text.matchAll(
      /(?<![\w./-])(?:\.\.?\/)*(?:apps|packages|services|specs|scripts|tools)\/[\w@.$/\[\]-]+\.(?:[cm]?[jt]sx?|sql)(?![\w/-]|\.\w)/g,
    )) {
      const source = match[0].startsWith('.') ? posix.join(posix.dirname(inventory), match[0]) : match[0];
      if (wanted.has(source)) row.add(source);
    }
    for (const source of row) {
      const key = source + '\0' + inventory;
      const hit = hits.get(key);
      if (hit) hit.rows++;
      else hits.set(key, { source, inventory, line: Number(number), rows: 1 });
    }
  }
  return [...hits.values()];
}
