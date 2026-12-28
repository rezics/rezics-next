import { fileURLToPath } from 'node:url';

export const folder = 'docs/research/opportunities';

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

export function* jobSections(name: string, text: string) {
  const seen = new Set<string>();
  for (const section of text.split(/(?=^#{1,3} )/m)) {
    if (!section.startsWith('### ')) continue;
    const [heading, ...lines] = section.trim().split(/\r?\n/);
    const title = heading!.slice(4).trim();
    const body = lines.join('\n').trim();
    const slug = title
      .toLocaleLowerCase('en')
      .replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '')
      .replace(/\s/g, '-');
    if (!slug || seen.has(slug)) throw new Error(`Check the heading in ${name} · ${title}`);
    seen.add(slug);
    yield { title, body, path: `${folder}/${name}#${slug}` };
  }
  if (!seen.size) throw new Error(`No opportunities in ${name}`);
}

// Only read the old study text. A moved or renamed anchor counts as a new link.
export function previousCases(revision: string) {
  const snapshot = new Map<string, string>();
  const tree = git('ls-tree', '-l', '-z', commit(revision), '--', folder + '/');
  for (const entry of tree.split('\0')) {
    if (!entry.endsWith('.md')) continue;
    const [meta, path] = entry.split('\t');
    const [mode, type, blob, bytes] = meta!.split(/ +/);
    if (!path || !mode?.startsWith('100') || type !== 'blob' || !blob || !(Number(bytes) <= 100_000)) {
      throw new Error('Expected a regular article within the research file budget in ' + folder);
    }
    const name = path.slice(folder.length + 1);
    for (const job of jobSections(name, git('cat-file', 'blob', blob))) {
      snapshot.set(job.path, job.title + '\n' + job.body);
    }
  }
  return snapshot;
}
