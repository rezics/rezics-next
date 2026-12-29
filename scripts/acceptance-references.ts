import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { publicationBlobs, resolveSpecifier } from './architecture.ts';
import { readMessages } from './format.ts';
import { valueExports } from './module-values.ts';

// Read the existing briefs, journey links and page tables. A source reference identifies a
// review location. Only an execution receipt can show that the scenario passed.
const nativeMap = 'docs/development/native-journey-map.md';
const inventories = ['docs/areas/*.md', nativeMap, 'apps/web/.storybook/coverage/*.md'];

export type AcceptanceReference = {
  source: string;
  inventory: string;
  line: number;
  rows: number;
  via?: string;
  stories?: { name: string; line: number }[];
};

type Snapshot = { commit: string; env: NodeJS.ProcessEnv };
const caseFile = /\.(?:test\.[cm]?[jt]sx?|stories\.tsx)$/;

function grepReferences(
  root: string,
  patterns: string[],
  snapshot?: Snapshot,
  { cases, paths = inventories }: { cases?: string[]; paths?: string[] } = {},
) {
  const result = spawnSync(
    'git',
    [
      '--no-replace-objects',
      ...(cases ? ['--literal-pathspecs'] : []),
      'grep',
      '--no-color',
      '--no-textconv',
      cases ? '-lIzF' : '-nIzF',
      '-f',
      '-',
      ...(snapshot ? [snapshot.commit] : ['--untracked']),
      '--',
      ...(cases ?? paths),
    ],
    {
      cwd: root,
      env: snapshot?.env,
      encoding: 'utf8',
      input: patterns.join('\n') + '\n',
      timeout: 2500,
      maxBuffer: cases ? 256 * 1024 : 4 * 1024 * 1024,
    },
  );
  if (result.status === 1 && !result.error) return '';
  if (result.status !== 0 || result.error) throw new Error('Cannot read acceptance references from Git.');
  return result.stdout;
}

// Inspect only cited cases that mention a changed input. A basename selects candidates,
// then the value import must resolve to one exact changed path. Never follow another hop.
function caseInputs(root: string, cases: string[], helpers: Set<string>, snapshot?: Snapshot) {
  const links = new Map<string, Set<string>>();
  if (cases.length > 1024) return links;
  const stems = new Set([...helpers].map((file) => '/' + posix.basename(file, posix.extname(file))));
  const names = grepReferences(root, [...stems], snapshot, { cases })
    .split('\0')
    .filter(Boolean);
  if (!names.length || names.length > 128) return links;
  const packages = new Map<string, string>();
  const blobs = snapshot && publicationBlobs(root, snapshot.env, names);
  const readers = { ts: new Bun.Transpiler({ loader: 'ts' }), tsx: new Bun.Transpiler({ loader: 'tsx' }) };
  let budget = 8 * 1024 * 1024;
  for (const name of names) {
    const file = snapshot ? name.slice(snapshot.commit.length + 1) : name;
    try {
      let text = blobs?.get(name);
      if (!snapshot) {
        const path = join(root, file);
        const stat = lstatSync(path);
        if (!stat.isFile() || stat.size > budget) continue;
        budget -= stat.size;
        text = readFileSync(path, 'utf8');
      }
      if (!text) continue;
      const inputs = new Set<string>();
      for (const { path } of readers[file.endsWith('x') ? 'tsx' : 'ts'].scanImports(text)) {
        if (!/^\.\.?\//.test(path)) continue;
        const targets = resolveSpecifier(root, file, path, packages, helpers);
        if (targets.length === 1) inputs.add(targets[0]!);
      }
      if (inputs.size) links.set(file, inputs);
    } catch {
      // A missing or unparsable case need not hide its peers.
    }
  }
  return links;
}

export function acceptanceReferences(
  root: string,
  sources: readonly string[],
  snapshot?: Snapshot,
): AcceptanceReference[] {
  const wanted = new Set(
    sources.filter((file) => /^(?:apps|packages|services|specs|scripts|tools)\/.+\.(?:[cm]?[jt]sx?|sql)$/.test(file)),
  );
  if (!wanted.size) return [];

  // Search only the inventories, even when a change removes an entire feature. Use a fixed
  // string per basename for selection, then resolve whole paths including Markdown links.
  const patterns = new Set([...wanted].map((file) => posix.basename(file)).filter((name) => !/[\r\n]/.test(name)));
  if (!patterns.size) return [];
  const helpers = new Set(
    [...wanted].filter(
      (file) => /\/(?:tests?|stories|fixtures)\//.test(file) && !caseFile.test(file) && !/[\r\n]/.test(file),
    ),
  );
  let records: string | undefined;
  if (helpers.size > 1024) helpers.clear();
  if (helpers.size) {
    try {
      records = grepReferences(root, [...patterns, '.test.', '.stories.'], snapshot);
    } catch {
      // A crowded case inventory must not suppress direct references.
      helpers.clear();
    }
  }
  records ??= grepReferences(root, [...patterns], snapshot);

  const hits = new Map<string, AcceptanceReference>();
  for (const record of records.split('\n')) {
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
      if (!wanted.has(source) && !(helpers.size && caseFile.test(source))) continue;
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
  const references: AcceptanceReference[] = [];
  const cases = new Set<string>();
  for (const hit of hits.values()) {
    if (wanted.has(hit.source)) references.push(hit);
    if (helpers.size && caseFile.test(hit.source)) cases.add(hit.source);
  }
  if (cases.size) {
    try {
      const links = caseInputs(root, [...cases], helpers, snapshot);
      for (const hit of hits.values()) {
        for (const source of links.get(hit.source) ?? []) references.push({ ...hit, source, via: hit.source });
      }
    } catch {
      // Always preserve direct evidence when the optional caller lookup is unavailable.
    }
  }
  return references;
}

// A message-only edit can invalidate a case without changing a single imported file.
// A quoted string warrants inspection, even when the case checks that it is absent.
function retiredLabels(root: string, base: string, snapshot: Snapshot, edited: readonly string[]) {
  const files = edited.filter((file) => /^apps\/web\/messages\/[\w-]+\.json$/.test(file));
  if (!files.length || files.length > 16) return [];
  const labels = new Map<string, string>();
  for (const file of files) {
    const before = base + ':' + file;
    const after = snapshot.commit + ':' + file;
    const blobs = publicationBlobs(root, snapshot.env, [before, after]);
    const previous = readMessages(blobs.get(before)!, file);
    const current = new Set(Object.values(readMessages(blobs.get(after)!, file)));
    for (const [key, label] of Object.entries(previous)) {
      if (label.length < 4 || label.length > 128 || /[{}\x00-\x1f]/.test(label) || current.has(label)) continue;
      labels.set(label, posix.basename(file, '.json') + ' ' + key);
      if (labels.size > 1024) return [];
    }
  }
  if (!labels.size) return [];
  // Prefilter once per label, not once per quote style. Keep exact literals on the resulting lines.
  const matches = grepReferences(root, [...labels.keys()], snapshot, {
    paths: ['apps/web/tests/*.ts', 'apps/web/tests/*.tsx', 'apps/web/src/*.test.ts*', 'apps/web/src/*.stories.tsx'],
  });
  const advice = new Map<string, string>();
  for (const row of matches.split('\n')) {
    const [name, line, text] = row.split('\0');
    if (!name || !line || !text) continue;
    const file = name.slice(snapshot.commit.length + 1);
    for (const [, , value] of text.matchAll(/(['"`])(.*?)\1/g)) {
      const key = labels.get(value!);
      if (!key || advice.has(file)) continue;
      advice.set(file, `Review ${file}:${line} — still quotes the former text of ${key}.`);
    }
  }
  return [...advice.values()];
}

/** A changed case warrants comparing receipts, never an automatic rerun. */
export function publishedAcceptanceAdvice(
  root: string,
  env: NodeJS.ProcessEnv,
  base: string,
  tip: string,
  removed: readonly string[],
  edited: readonly string[],
) {
  const snapshot = { commit: tip, env };
  const references = acceptanceReferences(root, [...removed, ...edited], snapshot);
  let labels: string[] = [];
  try {
    labels = retiredLabels(root, base, snapshot, edited);
  } catch {
    // Unreadable or oversized catalogues must not hide direct references.
  }
  if (!references.length) return labels;
  const changed = Map.groupBy(references, ({ source }) => source);
  const priority: string[] = [];
  for (const file of removed) {
    for (const { inventory, line, via } of changed.get(file) ?? [])
      priority.push(`Review ${inventory}:${line} — ${via ? via + ' references' : 'still cites'} removed ${file}`);
    changed.delete(file);
  }

  // One bounded object read for both revisions. Keep file-level advice if a
  // large publication, missing parser or uncertain syntax prevents comparison.
  const storyEdits: string[] = [];
  const stories = [...changed].filter(([, refs]) => refs.some((ref) => !ref.via && ref.stories));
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
    const { inventory, line, stories: names } = journey ?? refs.find((ref) => !ref.via && ref.stories) ?? refs[0]!;
    const notices = journey ? priority : other;
    const callers = [...new Set(refs.flatMap(({ via }) => (via ? [via] : [])))];
    if (callers.length > 1) {
      const sample = callers
        .slice(0, 3)
        .map((file) => posix.basename(file))
        .join(', ');
      const path = source.replaceAll("'", "'\\''");
      notices.push(
        `Review ${inventory}:${line} — ${callers.length} cited files import a changed input. Compare before reuse. bun run guide --path '${path}' --all (${sample}${callers.length > 3 ? ', …' : ''})`,
      );
      continue;
    }
    const message = callers.length
      ? `${source} changed. Check ${callers[0]} before reusing evidence.`
      : names && names.length > 1
        ? `story input changed. Before reusing evidence, find its cases with bun run guide --path '${source}' --all`
        : `${source} changed. Compare affected observations before reusing evidence.`;
    notices.push(`Review ${inventory}:${line} — ${message}`);
  }
  return [...priority, ...storyEdits, ...labels, ...other];
}
