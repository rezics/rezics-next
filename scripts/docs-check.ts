import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lstatSync as fsLstatSync } from 'node:fs';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { researchContract } from './docs-research';

type Budget = { path: string; kind: 'file' | 'directory'; bytes: number };
type BudgetFile = { version: 1; budgets: Budget[] };
type Baseline = { version: 1; entries: { path: string; bytes: number }[] };
type Link = { target: string; line: number };
type ParsedMarkdown = { links: Link[]; anchors: string[] };
type DiffEntry = { status: string; oldPath: string; newPath?: string };
type RunResult = { exitCode: 0 | 1 | 2; lines: string[] };

export const BUDGETS_PATH = 'docs/budgets.json';
export const BASELINE_PATH = 'docs/budgets-baseline.json';

const CACHE_PATH = '.cache/docs-check/links';
const REFERENCE_DEFINITION = /^\s{0,3}\[([^\]]+)\]:\s*(<[^>]+>|\S+)/;

function runGit(root: string, args: string[], input?: string): string {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    ...(input === undefined ? {} : { input }),
  });
}

function splitGitPaths(value: string): string[] {
  return value.split('\0').filter(Boolean);
}

function addParentDirectories(file: string, directories: Set<string>) {
  let directory = path.posix.dirname(file);
  while (directory !== '.' && !directories.has(directory)) {
    directories.add(directory);
    directory = path.posix.dirname(directory);
  }
}

function parseDiff(root: string, base: string): DiffEntry[] {
  const value = runGit(root, ['diff', '--name-status', '-z', '--find-renames', base, '--']);
  const parts = splitGitPaths(value);
  const result: DiffEntry[] = [];
  for (let index = 0; index < parts.length;) {
    const status = parts[index++];
    if (!status) continue;
    if (status.startsWith('R') || status.startsWith('C')) {
      result.push({ status, oldPath: parts[index++] ?? '', newPath: parts[index++] });
    } else {
      result.push({ status, oldPath: parts[index++] ?? '' });
    }
  }
  return result;
}

function parseGlob(pattern: string): RegExp {
  let source = '^';
  for (let index = 0; index < pattern.length; index++) {
    const char = pattern[index];
    if (char === '*' && pattern[index + 1] === '*') {
      index++;
      if (pattern[index + 1] === '/') {
        index++;
        source += '(?:.*/)?';
      } else source += '.*';
    } else if (char === '*') source += '[^/]*';
    else if (char === '?') source += '[^/]';
    else source += char.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
  }
  return new RegExp(`${source}$`);
}

function json<T>(text: string, file: string): T {
  try {
    return JSON.parse(text) as T;
  } catch (error) {
    throw new Error(`${file}: invalid JSON (${String(error)})`);
  }
}

function ownerDocument(file: string): boolean {
  if (!file.endsWith('.md')) return false;
  if (file === 'AGENTS.md' || file === 'CONTRIBUTING.md' || file === 'README.md' || file.startsWith('docs/'))
    return true;
  if (/^(apps|packages|services|scripts|tools)\/(?:.*\/)?(?:README\.md|(?:docs|src|performance)\/.+\.md)$/.test(file))
    return true;
  return file.startsWith('.agents/skills/') && (file.endsWith('/SKILL.md') || file.includes('/references/'));
}

function proseLines(text: string): string[] {
  let fence: string | undefined;
  return text.split(/\r?\n/).map((line) => {
    const marker = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
      return '';
    }
    return fence || /^(?: {4}|\t)/.test(line) ? '' : line;
  });
}

function generatedBlocks(text: string) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: { source: string; body: string }[] = [];
  let pending: { source: string; line: number } | undefined;
  let incomplete = false;
  for (const [index, line] of proseLines(text).entries()) {
    const opening = /^\s{0,3}<!-- generated: (\S+) -->\s*$/.exec(line);
    if (opening) {
      if (pending) incomplete = true;
      pending = { source: opening[1], line: index };
    } else if (/^\s{0,3}<!-- \/generated -->\s*$/.test(line)) {
      if (!pending) incomplete = true;
      else blocks.push({ source: pending.source, body: lines.slice(pending.line + 1, index).join('\n') });
      pending = undefined;
    }
  }
  return { blocks, incomplete: incomplete || pending !== undefined };
}

function extractOwnerViolations(text: string): { rule: string; detail: string }[] {
  const errors: { rule: string; detail: string }[] = [];
  const lines = proseLines(text);
  for (const [index, line] of lines.entries()) {
    if (/^\s{0,3}#{1,6}\s+.*\b\d{4}-\d{2}-\d{2}\b/.test(line)) {
      errors.push({ rule: 'owner-dated-heading', detail: `line ${index + 1} has a dated heading` });
    }
    const prose = line
      .replace(REFERENCE_DEFINITION, '[$1]:')
      .replace(/`+[^`]*`+/g, '')
      .replace(/\]\([^)\n]*\)/g, ']');
    if (
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i.test(prose) ||
      /\b(?:TASK|GOAL|TICKET|ISSUE)[-_][A-Z0-9]{4,}(?:-[A-Z0-9]+)*\b/.test(prose)
    ) {
      errors.push({ rule: 'owner-task-id', detail: `line ${index + 1} contains a task ID` });
    }
    if (
      line.includes('.temp/') &&
      (/\b(?:read|see|load|consult)\s+(?:the\s+)?[`'"]?(?:\.\.\/)*\.temp\//i.test(line) ||
        parseMarkdown(line).links.some(({ target }) => /(?:^|\/)\.temp\//.test(target)))
    ) {
      errors.push({ rule: 'owner-temp-path', detail: `line ${index + 1} contains a temporary path` });
    }
  }
  return errors;
}

function slugHeading(heading: string): string {
  return heading
    .replace(/<[^>]*>/g, '')
    .replace(/\{#[^}]+\}\s*$/, '')
    .trim()
    .toLocaleLowerCase('en')
    .replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '')
    .replace(/\s/g, '-');
}

function parseMarkdown(text: string): ParsedMarkdown {
  const links: Link[] = [];
  const anchors: string[] = [];
  const lines = text.split(/\r?\n/);
  let fence: string | undefined;
  const definitions = new Map<string, { target: string; line: number }>();
  const visibleLines = lines.map((line, index) => {
    const open = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (open) {
      if (!fence) fence = open[1][0];
      else if (open[1][0] === fence) fence = undefined;
      return '';
    }
    if (fence) return '';
    const heading = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const explicit = heading[1].match(/\s*\{#([^}]+)\}\s*$/)?.[1];
      let base = explicit ?? slugHeading(heading[1]);
      if (base) {
        let value = base;
        let suffix = 0;
        while (anchors.includes(value)) value = `${base}-${++suffix}`;
        anchors.push(value);
      }
    }
    for (const match of line.matchAll(
      /<([a-zA-Z][\w+.-]*):\/\/[^>]*>|\bid=["']([^"']+)["']|\bname=["']([^"']+)["']/g,
    )) {
      const id = match[2] ?? match[3];
      if (id) anchors.push(id);
    }
    const definition = line.match(REFERENCE_DEFINITION);
    if (definition) {
      const target = definition[2].replace(/^<|>$/g, '');
      definitions.set(definition[1].trim().toLocaleLowerCase('en'), { target, line: index + 1 });
    }
    return line.replace(/`+[^`]*`+/g, '').replace(/<!--.*?-->/g, '');
  });

  for (const value of definitions.values()) links.push(value);
  for (const [lineIndex, line] of visibleLines.entries()) {
    for (const match of line.matchAll(/!?\[[^\]]*\]\((<[^>]+>|[^)\s]+)(?:\s+[^)]*)?\)/g)) {
      links.push({ target: match[1].replace(/^<|>$/g, ''), line: lineIndex + 1 });
    }
    const reference = /!?\[([^\]]+)\](?:\[([^\]]*)\])?/g;
    for (const match of line.matchAll(reference)) {
      const label = (match[2] || match[1]).trim().toLocaleLowerCase('en');
      const definition = definitions.get(label);
      if (
        definition &&
        !line.slice(Math.max(0, (match.index ?? 0) - 1), (match.index ?? 0) + match[0].length + 1).includes('(')
      ) {
        links.push({ target: definition.target, line: lineIndex + 1 });
      }
    }
  }
  return { links, anchors: [...new Set(anchors)] };
}

function gitBlobHash(bytes: Uint8Array): string {
  const header = Buffer.from(`blob ${bytes.byteLength}\0`);
  return createHash('sha1').update(header).update(bytes).digest('hex');
}

function liveMarkdown(file: string): boolean {
  return file.endsWith('.md') && !file.startsWith('.temp/');
}

async function parsedMarkdown(
  root: string,
  file: string,
  memory: Map<string, ParsedMarkdown>,
  stat: typeof lstat = lstat,
): Promise<ParsedMarkdown> {
  const present = memory.get(file);
  if (present) return present;
  const empty: ParsedMarkdown = { links: [], anchors: [] };
  const fullPath = path.join(root, file);
  let info: Awaited<ReturnType<typeof lstat>>;
  try {
    info = await stat(fullPath);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) {
      memory.set(file, empty);
      return empty;
    }
    throw new Error(`docs-check: cannot stat ${file}: ${String(error)}`, { cause: error });
  }
  if (!info.isFile() || info.isSymbolicLink()) {
    memory.set(file, empty);
    return empty;
  }
  const bytes = await readFile(fullPath);
  const hash = gitBlobHash(bytes);
  const cacheFile = path.join(root, CACHE_PATH, `${hash}.json`);
  let parsed: ParsedMarkdown;
  try {
    parsed = JSON.parse(await readFile(cacheFile, 'utf8')) as ParsedMarkdown;
  } catch {
    parsed = parseMarkdown(bytes.toString('utf8'));
    await mkdir(path.dirname(cacheFile), { recursive: true });
    await writeFile(cacheFile, JSON.stringify(parsed));
  }
  memory.set(file, parsed);
  return parsed;
}

function isExternal(target: string): boolean {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target);
}

function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function linkCandidates(root: string, source: string, target: string) {
  if (isExternal(target)) return undefined;
  const hashAt = target.indexOf('#');
  const rawPath = (hashAt < 0 ? target : target.slice(0, hashAt)).split('?')[0];
  const anchor = hashAt < 0 ? '' : decoded(target.slice(hashAt + 1));
  const sourcePath = path.join(root, source);
  const siteRoot = source.match(/^(apps\/[^/]+\/public)\//)?.[1];
  const resolved = !rawPath
    ? sourcePath
    : siteRoot && rawPath.startsWith('/')
      ? path.resolve(root, siteRoot, `.${decoded(rawPath)}`)
      : path.resolve(path.dirname(sourcePath), decoded(rawPath));
  const relative = path.relative(root, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return { candidates: [], fallback: relative, anchor };

  const candidates = [resolved];
  if (!path.extname(resolved)) candidates.push(`${resolved}.md`);
  candidates.push(path.join(resolved, 'README.md'), path.join(resolved, 'index.md'));
  const files = candidates.map((candidate) => path.relative(root, candidate).split(path.sep).join('/'));
  return { candidates: files, fallback: files[0]!, anchor };
}

function linkTarget(root: string, source: string, target: string): { file: string; anchor: string } | undefined {
  const link = linkCandidates(root, source, target);
  if (!link) return;
  const file = link.candidates.find((candidate) => {
    try {
      return fsLstatSync(path.join(root, candidate)).isFile();
    } catch {
      return false;
    }
  });
  return { file: file ?? link.fallback, anchor: link.anchor };
}

export function researchStudy(file: string) {
  return file.startsWith('docs/research/') && file.endsWith('.md') && file !== 'docs/research/README.md';
}

/** Resolve the same Markdown links in the checkout and in a published Git tree. */
export function researchOwnerCandidates(root: string, source: string, text: string) {
  const target = researchContract(text);
  return target ? (linkCandidates(root, source, target)?.candidates ?? []).filter((file) => !file.includes('\0')) : [];
}

export function researchOwnerIssue(file: string, owner: string | undefined) {
  if (owner?.endsWith('.md') && !owner.startsWith('docs/research/')) return;
  return safeLine(
    'research-contract',
    file,
    'missing current owner',
    'link [Current contract] below the title to a tracked owner outside research',
  );
}

export function* localDocumentLinks(root: string, source: string, text: string) {
  for (const { target, line } of parseMarkdown(text).links) {
    const local = linkTarget(root, source, target);
    if (local) yield { ...local, line };
  }
}

function baselineMap(baseline: Baseline): Map<string, number> {
  return new Map(baseline.entries.map((entry) => [entry.path, entry.bytes]));
}

function safeLine(rule: string, file: string, detail: string, remedy: string): string {
  return `${rule} | ${file} | ${detail} | remedy: ${remedy}`;
}

/** Select the same size rules for a complete checkout or a published set of changed paths. */
export function documentSizePolicy(budgetFile: BudgetFile, baseline: Baseline, touched?: ReadonlySet<string>) {
  if (
    budgetFile.version !== 1 ||
    !Array.isArray(budgetFile.budgets) ||
    baseline.version !== 1 ||
    !Array.isArray(baseline.entries)
  )
    return undefined;

  const budgets = budgetFile.budgets.map((budget) => ({ ...budget, pattern: parseGlob(budget.path) }));
  const fileBudgets = budgets.filter((budget) => budget.kind === 'file');
  const changed = touched ? [...touched] : [];
  const directoryBudgets = budgets.filter(
    (budget) => budget.kind === 'directory' && (!touched || changed.some((file) => budget.pattern.test(file))),
  );
  const initial = baselineMap(baseline);
  const files = changed.filter(
    (file) =>
      !file.startsWith('.temp/') && (initial.has(file) || fileBudgets.some((budget) => budget.pattern.test(file))),
  );

  function review(sizes: ReadonlyMap<string, number>, lower = false) {
    const entries = new Map(initial);
    const violations: string[] = [];
    for (const [file, size] of sizes) {
      if (file.startsWith('.temp/') || (touched && !touched.has(file))) continue;
      const applicable = fileBudgets.filter((budget) => budget.pattern.test(file));
      if (!applicable.length) continue;
      const specificity = Math.max(...applicable.map((budget) => budget.path.replace(/[?*]/g, '').length));
      const budget = applicable
        .filter((candidate) => candidate.path.replace(/[?*]/g, '').length === specificity)
        .sort((a, b) => a.bytes - b.bytes)[0]!;
      checkSize(file, size, budget.bytes);
    }
    for (const budget of directoryBudgets) {
      const size = [...sizes].reduce((sum, [file, bytes]) => sum + (budget.pattern.test(file) ? bytes : 0), 0);
      checkSize(budget.path, size, budget.bytes);
    }

    function checkSize(file: string, size: number, cap: number) {
      const current = entries.get(file);
      if (size <= cap) {
        if (current === undefined) return;
        if (lower) entries.delete(file);
        else
          violations.push(
            safeLine(
              'budget-shrank',
              file,
              `size ${size} bytes fits cap ${cap} bytes`,
              'run bun scripts/docs-check.ts --update-baseline to remove the exception',
            ),
          );
      } else if (current === undefined) {
        violations.push(
          safeLine('budget-cap', file, `size ${size} bytes exceeds cap ${cap} bytes`, 'reduce the size to its cap'),
        );
      } else if (size > current) {
        violations.push(
          safeLine(
            'budget-growth',
            file,
            `size ${size} bytes exceeds baseline ${current} bytes`,
            'shrink the content or raise the baseline with a reason trailer',
          ),
        );
      } else if (size < current) {
        if (lower) entries.set(file, size);
        else
          violations.push(
            safeLine(
              'budget-shrank',
              file,
              `size ${size} bytes is below baseline ${current} bytes`,
              'run bun scripts/docs-check.ts --update-baseline and commit',
            ),
          );
      }
    }

    for (const [file, previous] of [...entries]) {
      if (file.includes('*') || sizes.has(file) || (touched && !touched.has(file))) continue;
      if (lower) entries.delete(file);
      else
        violations.push(
          safeLine(
            'budget-shrank',
            file,
            `size 0 bytes is below baseline ${previous} bytes`,
            'run bun scripts/docs-check.ts --update-baseline and commit',
          ),
        );
    }
    return { entries, violations };
  }

  return { files, directories: directoryBudgets.map((budget) => budget.path), review };
}

export async function runDocsCheck(
  root = process.cwd(),
  argv = process.argv.slice(2),
  io: { markdownStat?: typeof lstat } = {},
): Promise<RunResult> {
  const mode = argv[0];
  if (mode !== undefined && mode !== '--changed' && mode !== '--update-baseline') {
    return {
      exitCode: 2,
      lines: ['usage | docs-check | expected --changed <base> or --update-baseline'],
    };
  }
  if (mode === '--changed' && (!argv[1] || argv.length !== 2)) {
    return { exitCode: 2, lines: ['usage | --changed | expected: --changed <base>'] };
  }
  if (mode === '--update-baseline' && argv.length !== 1) {
    return { exitCode: 2, lines: ['usage | --update-baseline | does not accept other arguments'] };
  }

  const violations: string[] = [];
  const changedMode = mode === '--changed';
  const baselineRef = changedMode ? argv[1] : 'HEAD';
  let tracked: string[];
  let untracked: string[];
  let diff: DiffEntry[];
  try {
    tracked = splitGitPaths(runGit(root, ['ls-files', '-z']));
    untracked = splitGitPaths(runGit(root, ['ls-files', '--others', '--exclude-standard', '-z']));
    diff = parseDiff(root, baselineRef);
    if (!changedMode) {
      try {
        diff.push(...parseDiff(root, 'HEAD^'));
      } catch {
        // A one-commit repository has no prior committed changes to inspect.
      }
    }
  } catch (error) {
    return {
      exitCode: 2,
      lines: [`git | repository | ${String(error).split('\n')[0]} | remedy: run from a Git worktree`],
    };
  }

  const allFiles = [...new Set([...tracked, ...untracked])].sort();
  const sizes = new Map<string, number>();
  await Promise.all(
    allFiles.map(async (file) => {
      if (file.startsWith('.temp/')) return;
      try {
        const info = await (file.endsWith('.md') ? (io.markdownStat ?? lstat) : lstat)(path.join(root, file));
        if (info.isFile()) sizes.set(file, info.size);
      } catch (error) {
        // A tracked deletion has no current size. Live document failures must retain the path and cause.
        if (!['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? ''))
          throw new Error(`docs-check: cannot stat ${file}: ${String(error)}`, { cause: error });
      }
    }),
  );
  try {
    const stagedTemp = runGit(root, ['ls-files', '-s', '-z', '--', '.temp']);
    const objectIds = stagedTemp
      .split('\0')
      .filter(Boolean)
      .map((entry) => entry.match(/^\d+ ([0-9a-f]+) \d+\t/)?.[1])
      .filter((value): value is string => Boolean(value));
    if (objectIds.length) {
      const objectSizes = runGit(
        root,
        ['cat-file', '--batch-check=%(objectname) %(objectsize)'],
        `${objectIds.join('\n')}\n`,
      );
      const sizeByObject = new Map(
        objectSizes
          .trim()
          .split('\n')
          .map((line) => {
            const [object, bytes] = line.split(' ');
            return [object, Number(bytes)] as const;
          }),
      );
      for (const entry of stagedTemp.split('\0').filter(Boolean)) {
        const match = entry.match(/^\d+ ([0-9a-f]+) \d+\t(.*)$/);
        if (match) sizes.set(match[2], sizeByObject.get(match[1]) ?? 0);
      }
    }
  } catch {
    return { exitCode: 2, lines: [`git | .temp | unable to read tracked blob sizes | remedy: repair the Git index`] };
  }
  const budgetsPath = path.join(root, BUDGETS_PATH);
  const baselinePath = path.join(root, BASELINE_PATH);

  let budgetFile: BudgetFile;
  let baseline: Baseline;

  try {
    for (const configPath of [budgetsPath, baselinePath]) {
      const info = await lstat(configPath);
      if (!info.isFile() || info.isSymbolicLink())
        throw new Error(`${path.relative(root, configPath)} must be a regular file`);
    }
    budgetFile = json<BudgetFile>(await readFile(budgetsPath, 'utf8'), BUDGETS_PATH);
    baseline = json<Baseline>(await readFile(baselinePath, 'utf8'), BASELINE_PATH);
  } catch (error) {
    return {
      exitCode: 2,
      lines: [`configuration | docs | ${String(error).split('\n')[0]} | remedy: repair the budgets and baseline JSON`],
    };
  }
  const policy = documentSizePolicy(budgetFile, baseline);
  if (!policy) {
    return {
      exitCode: 2,
      lines: [
        'configuration | docs/budgets.json | unsupported data version | remedy: use version 1 budgets and baseline files',
      ],
    };
  }

  const currentEntries = baselineMap(baseline);
  const baseEntries = new Map<string, number>();
  let baseBaselineExists = false;
  try {
    const baseText = runGit(root, ['show', `${baselineRef}:${BASELINE_PATH}`]);
    const parsed = json<Baseline>(baseText, `${baselineRef}:${BASELINE_PATH}`);
    for (const entry of parsed.entries) baseEntries.set(entry.path, entry.bytes);
    baseBaselineExists = true;
  } catch {
    // The first tracked baseline has no prior budget state to raise.
  }
  const baselineModified = (() => {
    try {
      return runGit(root, ['status', '--porcelain', '--', BASELINE_PATH]).trim().length > 0;
    } catch {
      return true;
    }
  })();
  let headMessage = '';
  try {
    headMessage = runGit(root, ['log', '-1', '--format=%B', 'HEAD']);
  } catch {
    // Initial repository fixture.
  }
  const hasRaiseTrailer = /^Budget-Raise:\s*\S.*$/m.test(headMessage);

  for (const [file, bytes] of currentEntries) {
    const previous = baseEntries.get(file);
    if (baseBaselineExists && previous !== undefined && bytes > previous && !(hasRaiseTrailer && !baselineModified)) {
      violations.push(
        safeLine(
          'baseline-raise',
          file,
          `size ${bytes} bytes raises the committed baseline from ${previous} bytes`,
          'add a Budget-Raise: <reason> commit trailer',
        ),
      );
    } else if (baseBaselineExists && previous === undefined && bytes > 0 && !(hasRaiseTrailer && !baselineModified)) {
      violations.push(
        safeLine(
          'baseline-raise',
          file,
          `size ${bytes} bytes adds a committed baseline entry`,
          'add a Budget-Raise: <reason> commit trailer',
        ),
      );
    }
  }
  if (baseBaselineExists && !baselineModified && !hasRaiseTrailer) {
    let parentBaseline = '';
    try {
      parentBaseline = runGit(root, ['show', `HEAD^:${BASELINE_PATH}`]);
    } catch {
      parentBaseline = '';
    }
    if (parentBaseline) {
      try {
        const parent = baselineMap(json<Baseline>(parentBaseline, `HEAD^:${BASELINE_PATH}`));
        for (const [file, bytes] of currentEntries) {
          if (bytes > (parent.get(file) ?? 0)) {
            violations.push(
              safeLine(
                'baseline-raise',
                file,
                `committed size ${bytes} bytes exceeds the parent baseline`,
                'add a Budget-Raise: <reason> commit trailer',
              ),
            );
          }
        }
      } catch {
        // The current baseline is validated above; a malformed parent is unrelated to this change.
      }
    }
  }

  const result = policy.review(sizes, mode === '--update-baseline');
  for (const issue of result.violations) violations.push(issue);
  if (mode === '--update-baseline') {
    const { entries } = result;
    const lowered = baseline.entries.filter(
      (entry) => (entries.get(entry.path) ?? 0) < entry.bytes || !entries.has(entry.path),
    );
    if (lowered.length) {
      baseline.entries = [...entries]
        .map(([path, bytes]) => ({ path, bytes }))
        .sort((a, b) => a.path.localeCompare(b.path));
      await writeFile(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`);
      for (const entry of lowered)
        violations.push(
          safeLine(
            'baseline-lowered',
            entry.path,
            entries.has(entry.path) ? `size lowered to ${entries.get(entry.path)} bytes` : 'removed obsolete exception',
            'commit the lower baseline',
          ),
        );
    }
    violations.splice(0, violations.length, ...violations.filter((line) => !line.startsWith('budget-shrank |')));
  }

  const diffPaths = new Set<string>();
  for (const entry of diff) {
    diffPaths.add(entry.oldPath);
    if (entry.newPath) diffPaths.add(entry.newPath);
  }
  const newlyTrackedTemp = diff.filter(
    (entry) =>
      (entry.status.startsWith('A') || entry.status.startsWith('R')) &&
      (entry.newPath ?? entry.oldPath).startsWith('.temp/'),
  );
  for (const entry of newlyTrackedTemp) {
    const file = entry.newPath ?? entry.oldPath;
    violations.push(
      safeLine(
        'tracked-temp',
        file,
        'newly tracked temporary file',
        'remove it from the index and keep temporary state untracked',
      ),
    );
  }

  const markdownMemory = new Map<string, ParsedMarkdown>();
  for (const file of allFiles) {
    if (!researchStudy(file)) continue;
    if (!sizes.has(file)) {
      if (fsLstatSync(path.join(root, file), { throwIfNoEntry: false })?.isSymbolicLink())
        violations.push(
          safeLine('research-source', file, 'a study cannot be a symlink', 'track a regular Markdown file'),
        );
      continue;
    }
    const candidates = researchOwnerCandidates(root, file, await readFile(path.join(root, file), 'utf8'));
    const owner = candidates.find((candidate) => sizes.has(candidate));
    const issue = researchOwnerIssue(file, owner && tracked.includes(owner) ? owner : undefined);
    if (issue) violations.push(issue);
  }

  const allMarkdown = allFiles.filter((file) => liveMarkdown(file) && sizes.has(file));
  const changedMarkdown = new Set<string>();
  if (changedMode) {
    for (const file of diffPaths) if (liveMarkdown(file) && sizes.has(file)) changedMarkdown.add(file);
    for (const file of untracked) if (liveMarkdown(file)) changedMarkdown.add(file);
  }
  const ownerFiles = changedMode ? [...changedMarkdown].filter(ownerDocument) : allMarkdown.filter(ownerDocument);
  for (const file of ownerFiles) {
    try {
      const text = await readFile(path.join(root, file), 'utf8');
      for (const error of extractOwnerViolations(text))
        violations.push(
          safeLine(error.rule, file, error.detail, 'remove the dated heading, task ID or temporary path'),
        );
      const generated = generatedBlocks(text);
      if (generated.incomplete) {
        violations.push(
          safeLine(
            'generated-block',
            file,
            'generated block markers are incomplete',
            'pair each generated marker around its rendered source bytes',
          ),
        );
      }
      for (const block of generated.blocks) {
        const source = block.source;
        const sourcePath = path.resolve(root, source);
        const sourceRelative = path.relative(root, sourcePath);
        if (source.startsWith('/') || sourceRelative.startsWith('..') || source.startsWith('.temp/')) {
          violations.push(
            safeLine(
              'generated-block',
              file,
              `source ${source} is outside the readable worktree`,
              'use a repository-relative regular-file source',
            ),
          );
          continue;
        }
        try {
          const sourceInfo = await lstat(sourcePath);
          if (!sourceInfo.isFile() || sourceInfo.isSymbolicLink()) throw new Error('source must be a regular file');
          const sourceText = (await readFile(sourcePath, 'utf8')).replace(/\r\n/g, '\n').trimEnd();
          const body = block.body.replace(/^\n|\n$/g, '');
          if (sourceText !== body) {
            violations.push(
              safeLine(
                'generated-block',
                file,
                `render from ${source} differs from the block`,
                'regenerate the block from its repository-relative source',
              ),
            );
          }
        } catch {
          violations.push(
            safeLine(
              'generated-block',
              file,
              `source ${source} is missing`,
              'restore the source and regenerate the block',
            ),
          );
        }
      }
    } catch {
      // A deleted owner document has no current content to inspect.
    }
  }

  const trackedDirectories = new Set<string>();
  for (const file of tracked) if (sizes.has(file)) addParentDirectories(file, trackedDirectories);
  const linkSources = new Map<string, Set<string>>();
  const sourceSet = changedMode ? new Set(changedMarkdown) : new Set(allMarkdown);
  // A moved heading breaks incoming links even if the filename is unchanged.
  if (changedMode && diffPaths.size) {
    // Git reports files. A directory link also breaks when it loses its last tracked file.
    const parents = new Set<string>();
    for (const { status, oldPath } of diff) {
      if (/^[DRT]/.test(status)) addParentDirectories(oldPath, parents);
    }
    for (const directory of parents) if (!trackedDirectories.has(directory)) diffPaths.add(directory);

    for (const source of allMarkdown) {
      const parsed = await parsedMarkdown(root, source, markdownMemory, io.markdownStat);
      for (const link of parsed.links) {
        const resolved = linkTarget(root, source, link.target);
        if (resolved && diffPaths.has(resolved.file)) {
          // Temporary notes can be absent locally. Keep incoming links to assets and directories.
          if (resolved.file.endsWith('.md') && !liveMarkdown(resolved.file)) continue;
          sourceSet.add(source);
          const targets = linkSources.get(source) ?? new Set<string>();
          targets.add(link.target);
          linkSources.set(source, targets);
        }
      }
    }
  }
  for (const source of sourceSet) {
    const parsed = await parsedMarkdown(root, source, markdownMemory, io.markdownStat);
    const inboundOnly = changedMode && !changedMarkdown.has(source) ? linkSources.get(source) : undefined;

    for (const link of parsed.links) {
      if (inboundOnly && !inboundOnly.has(link.target)) continue;
      const resolved = linkTarget(root, source, link.target);
      if (!resolved) continue;
      if (resolved.file.startsWith('..') || path.isAbsolute(resolved.file)) {
        violations.push(
          safeLine(
            'link-target',
            source,
            `target ${link.target} leaves the worktree (line ${link.line})`,
            'use a repository-relative link',
          ),
        );
        continue;
      }
      const targetPath = path.join(root, resolved.file);
      let targetStat: Awaited<ReturnType<typeof lstat>> | undefined;
      try {
        targetStat = await lstat(targetPath);
      } catch {
        // Report below with a stable missing-target rule.
      }
      if (targetStat?.isDirectory() && !resolved.anchor && trackedDirectories.has(resolved.file)) continue;
      if (!targetStat?.isFile() || targetStat.isSymbolicLink()) {
        violations.push(
          safeLine(
            'link-target',
            source,
            `target ${link.target} does not resolve (line ${link.line})`,
            'fix the relative link or restore the target',
          ),
        );
        continue;
      }
      if (resolved.anchor && resolved.file.endsWith('.md') && !/^L\d+(?:-L\d+)?$/.test(resolved.anchor)) {
        const targetMarkdown = await parsedMarkdown(root, resolved.file, markdownMemory, io.markdownStat);
        if (
          !targetMarkdown.anchors.includes(resolved.anchor) &&
          !targetMarkdown.anchors.includes(resolved.anchor.toLocaleLowerCase('en'))
        ) {
          violations.push(
            safeLine(
              'link-anchor',
              source,
              `target ${link.target} has no matching anchor (line ${link.line})`,
              'use an existing heading anchor or add the intended heading',
            ),
          );
        }
      }
    }
  }

  const unique = [...new Set(violations)].sort((a, b) => a.localeCompare(b));
  const failures = unique.filter((line) => !/^(?:baseline-lowered|budget-shrank) \|/.test(line));
  return { exitCode: failures.length ? 1 : 0, lines: unique };
}

if (import.meta.main) {
  const result = await runDocsCheck();
  for (const line of result.lines) console.log(line);
  process.exitCode = result.exitCode;
}
