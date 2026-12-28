import { spawnSync } from 'node:child_process';
import { posix } from 'node:path';
import { publicationBlobs, syntaxParser } from './architecture.ts';

// Read the existing briefs, journey links and page tables. A source reference identifies a
// review location. Only an execution receipt can show that the scenario passed.
const nativeMap = 'docs/development/native-journey-map.md';
const inventories = ['docs/areas/*.md', nativeMap, 'apps/web/.storybook/coverage/*.md'];

export type AcceptanceReference = {
  source: string;
  inventory: string;
  line: number;
  rows: number;
  stories?: { name: string; line: number }[];
};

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
    const row = new Map<string, Set<string>>();
    for (const match of text.matchAll(
      /(?<![\w./-])((?:\.\.?\/)*(?:apps|packages|services|specs|scripts|tools)\/[\w@.$/\[\]-]+\.(?:[cm]?[jt]sx?|sql))(?![\w/-]|\.\w)(?:#([\w$]+)(?![\w$-]))?/g,
    )) {
      const path = match[1]!;
      const source = path.startsWith('.') ? posix.join(posix.dirname(inventory), path) : path;
      if (!wanted.has(source)) continue;
      const stories = row.get(source) ?? new Set<string>();
      if (match[2] && source.endsWith('.stories.tsx')) stories.add(match[2]);
      row.set(source, stories);
    }
    for (const [source, stories] of row) {
      const key = source + '\0' + inventory;
      const hit: AcceptanceReference = hits.get(key) ?? { source, inventory, line: Number(number), rows: 0 };
      hit.rows++;
      for (const name of stories) (hit.stories ??= []).push({ name, line: Number(number) });
      hits.set(key, hit);
    }
  }
  return [...hits.values()];
}

// Follow explicit aliases and named re-exports. A wildcard could still provide
// the cited name. Leave that question to the full Storybook catalogue.
function valueExports(file: string, text: string | undefined) {
  if (text === undefined) return;
  const parsed = syntaxParser().parseSync(file, text);
  if (parsed.errors.length) return;
  const declarations = new Map<string, string>();
  for (const { entries, start, end } of parsed.module.staticExports) {
    const statement = text.slice(start, end);
    for (const entry of entries) {
      if (entry.isType) continue;
      if (entry.importName.kind === 'AllButDefault') return;
      if (entry.exportName.name) declarations.set(entry.exportName.name, statement);
    }
  }
  // Decode the AST only for a changed declaration. Several cases can share one
  // statement, so compare each direct initializer at its own source offsets.
  return {
    declarations,
    initializers() {
      const values = new Map<string, string>();
      for (const node of parsed.program.body) {
        if (node.type !== 'ExportNamedDeclaration') continue;
        const declaration = node.declaration;
        if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') continue;
        for (const { id, init } of declaration.declarations) {
          if (id.type === 'Identifier' && init) values.set(id.name, text.slice(init.start, init.end));
        }
      }
      return values;
    },
  };
}

/** Compare only changed, cited inputs. A changed case warrants comparing receipts, never an automatic rerun. */
export function publishedAcceptanceAdvice(
  root: string,
  env: NodeJS.ProcessEnv,
  base: string,
  tip: string,
  removed: readonly string[],
  edited: readonly string[],
) {
  const cases = edited.filter((file) => /\.(?:test\.[cm]?[jt]sx?|stories\.tsx)$/.test(file));
  const references = acceptanceReferences(root, [...removed, ...cases], { commit: tip, env });
  if (!references.length) return [];
  const changed = Map.groupBy(references, ({ source }) => source);
  const priority: string[] = [];
  for (const file of removed) {
    for (const { inventory, line } of changed.get(file) ?? [])
      priority.push(`Review ${inventory}:${line} — still cites removed ${file}`);
    changed.delete(file);
  }

  // One bounded object read for both revisions. Keep file-level advice if a
  // large publication, missing parser or uncertain syntax prevents comparison.
  const storyEdits: string[] = [];
  const stories = [...changed].filter(([, refs]) => refs.some((ref) => ref.stories));
  if (stories.length && stories.length <= 64) {
    try {
      const paths = stories.flatMap(([file]) => [base + ':' + file, tip + ':' + file]);
      const blobs = publicationBlobs(root, env, paths);
      for (const [file, refs] of stories) {
        const before = valueExports(file, blobs.get(base + ':' + file));
        const after = valueExports(file, blobs.get(tip + ':' + file));
        if (!before || !after) continue;
        const candidates: { name: string; row: string }[] = [];
        for (const { inventory, stories: names } of refs) {
          for (const { name, line } of names ?? []) {
            const previous = before.declarations.get(name);
            const current = after.declarations.get(name);
            if (previous === undefined || current === previous) continue;
            if (current === undefined) {
              priority.push(`Review ${inventory}:${line} — still cites removed export ${file}#${name}`);
              before.declarations.delete(name);
              changed.delete(file);
            } else candidates.push({ name, row: `${inventory}:${line} #${name}` });
          }
        }
        if (!candidates.length) continue;
        const old = before.initializers();
        const next = after.initializers();
        const rows = candidates
          .filter(({ name }) => old.has(name) && next.has(name) && old.get(name) !== next.get(name))
          .map(({ row }) => row);
        if (!rows.length) continue;
        const first = rows.slice(0, 2).join(', ') + (rows.length > 2 ? ` (+${rows.length - 2} more)` : '');
        storyEdits.push(
          `Review ${first} — initializer source changed. Check shared inputs before reuse. bun run guide --path '${file}' --all`,
        );
        changed.delete(file);
      }
    } catch {
      // Remaining inputs retain their receipt comparison below.
    }
  }
  const other: string[] = [];
  for (const [source, refs] of changed) {
    const journey = refs.find((ref) => ref.inventory === nativeMap);
    const { inventory, line, stories: names } = journey ?? refs.find((ref) => ref.stories) ?? refs[0]!;
    const notices = journey ? priority : other;
    const message =
      names && names.length > 1
        ? `story input changed. Before reusing evidence, find its cases with bun run guide --path '${source}' --all`
        : `${source} changed. Compare affected observations before reusing evidence.`;
    notices.push(`Review ${inventory}:${line} — ${message}`);
  }
  return [...priority, ...storyEdits, ...other];
}
