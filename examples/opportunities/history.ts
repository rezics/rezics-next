import { fileURLToPath } from 'node:url';

export const folder = 'docs/research/opportunities';
export const ideaFile = 'docs/research/index/switching.md';

function git(...args: string[]) {
  const result = Bun.spawnSync(['git', '--no-lazy-fetch', '--literal-pathspecs', ...args], {
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
  });
  if (!result.success) throw new Error(result.stderr.toString().trim() || 'Could not read local Git history.');
  return result.stdout.toString();
}

function commit(revision: string) {
  if (!revision.trim()) throw new Error('Use a local commit or branch for the comparison.');
  return git('rev-parse', '--verify', '--end-of-options', revision + '^{commit}').trim();
}

export function changedFiles(revision: string, paths: string[]) {
  const base = commit(revision);
  const changed = new Set<string>();
  for (let i = 0; i < paths.length; i += 128) {
    const names = git(
      'diff',
      '--no-renames',
      '--no-ext-diff',
      '--name-only',
      '-z',
      base,
      '--',
      ...paths.slice(i, i + 128),
    );
    for (const name of names.split('\0')) if (name) changed.add(name);
  }
  return changed;
}

export function* sections(file: string, text: string) {
  const seen = new Set<string>();
  let group = '';
  for (const section of text.split(/(?=^#{1,3} )/m)) {
    if (section.startsWith('## ')) group = section.split('\n', 1)[0]!.slice(3).trim();
    if (!section.startsWith('### ')) continue;
    const [heading, ...lines] = section.trim().split(/\r?\n/);
    const title = heading!.slice(4).trim();
    const body = lines.join('\n').trim();
    const slug = title
      .toLocaleLowerCase('en')
      .replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '')
      .replace(/\s/g, '-');
    if (!slug || seen.has(slug)) throw new Error(`Check the heading in ${file} · ${title}`);
    seen.add(slug);
    const version = (file === ideaFile ? group + '\n' : '') + title + '\n' + body;
    yield { group, title, body, version, path: file + '#' + slug };
  }
  if (!seen.size) throw new Error(`No opportunities in ${file}`);
}

export function changeSince(snapshot: Map<string, string> | undefined, section: { path: string; version: string }) {
  if (!snapshot) return;
  const old = snapshot.get(section.path);
  snapshot.delete(section.path);
  if (old !== section.version) return old === undefined ? 'Added' : 'Revised';
}

// Only read the old study text. A moved or renamed anchor counts as a new link.
export function previousSections(revision: string, ideas: boolean) {
  const snapshot = new Map<string, string>();
  const paths = ideas ? [folder + '/', ideaFile] : [folder + '/'];
  const tree = git('ls-tree', '-l', '-z', commit(revision), '--', ...paths);
  for (const entry of tree.split('\0')) {
    if (!entry.endsWith('.md')) continue;
    const [meta, path] = entry.split('\t');
    const [mode, type, blob, bytes] = meta!.split(/ +/);
    if (!path || !mode?.startsWith('100') || type !== 'blob' || !blob || !(Number(bytes) <= 100_000)) {
      throw new Error('Expected a regular article within the research file budget in ' + path);
    }
    for (const section of sections(path, git('cat-file', 'blob', blob))) snapshot.set(section.path, section.version);
  }
  return snapshot;
}
