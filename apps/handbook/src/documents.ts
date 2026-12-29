import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { researchContract } from '../../../scripts/docs-research';

// Astro loads this module from both its source and a generated server chunk.
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
export const repository = pathToFileURL(root + '/');
export const upstream = 'https://github.com/rezics/rezics-next';
export const directory = '../../';
const git = (...args: string[]) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
export const revision = git('rev-parse', 'HEAD').trim();
// Only indexed regular files are publishable. Never follow a symlink out of the checkout.
const files = new Set(
  git('ls-files', '--stage', '-z')
    .split('\0')
    .filter((entry) => entry.startsWith('100'))
    .map((entry) => entry.slice(entry.indexOf('\t') + 1)),
);
const folders = new Set<string>();
for (const file of files) {
  for (let index = file.indexOf('/'); index >= 0; index = file.indexOf('/', index + 1)) {
    folders.add(file.slice(0, index));
  }
}

export function sourceURL(path: string, tree = false) {
  return `${upstream}/${tree ? 'tree' : 'blob'}/${revision}/${path}`;
}

function route(file: string): string | undefined {
  if (!file.endsWith('.md')) return;
  if (file === 'CONTRIBUTING.md') return 'engineering/contributing';
  if (file === 'docs/README.md') return 'index';
  // Only source guides outside docs/ get an extra namespace.
  const source = !file.startsWith('docs/');
  let path: string;
  if (file.startsWith('docs/')) path = file.slice(5);
  else if (/^(?:apps|services|packages)\/[^/]+\//.test(file)) {
    if (file.endsWith('/THIRD_PARTY_NOTICES.md') || file.includes('/project.inlang/') || file.includes('/public/'))
      return;
    path = file.replace(/^([^/]+\/[^/]+)\/docs\//, '$1/').replace('/.storybook/', '/storybook/configuration/');
  } else if (/^(?:examples|ref|scripts|specs|tools)\//.test(file)) {
    path = file.replace(/^scripts\/docs\//, 'scripts/');
  } else return;
  return (
    (source ? 'engineering/' : '') +
    path
      .replace(/\/README\.md$|\.md$/, '')
      .toLowerCase()
      .replaceAll(/[._]/g, '-')
  );
}

export const pages = new Map<string, string>();
export const destinations = new Set<string>();
for (const file of files) {
  const slug = route(file);
  if (!slug) continue;
  if (destinations.has(slug)) throw new Error(`Duplicate handbook address /${slug}/ for ${file}`);
  pages.set(file, slug);
  destinations.add(slug);
}

// Take the destination from the study itself. A second list can drift after a move.
export const contracts = new Map<string, string>();
for (const [file, slug] of pages) {
  if (referenceKind(slug) !== 'research') continue;
  const source = new URL(file, repository);
  const link = researchContract(readFileSync(source, 'utf8'));
  const owner = link && documentLink(link, source);
  if (!owner) throw new Error(`Add a current contract to ${file}`);
  contracts.set(slug, owner);
}

export function referenceKind(id: string) {
  if (id.startsWith('engineering/ref/')) return 'references';
  if (id.startsWith('research/')) return 'research';
  if (id.startsWith('development/performance/')) return 'measurements';
  if (id.startsWith('areas/') && (id.endsWith('-capabilities') || id.split('/').length > 2)) return 'acceptance';
}

/** Keep published navigation local and tie other files to the revision used for this build. */
export function documentLink(href: string, from: URL): string | undefined {
  if (!href || href.startsWith('#') || href.startsWith('//')) return;
  if (/^(?:mailto|https?|tel):/i.test(href)) return;
  if (href.startsWith('/') || /^[a-z][\w+.-]*:/i.test(href))
    throw new Error(`Use a relative repository link in ${from.pathname}: ${href}`);
  const target = new URL(href, from);
  if (!target.href.startsWith(repository.href))
    throw new Error(`Link leaves the repository in ${from.pathname}: ${href}`);
  const path = target.pathname.slice(repository.pathname.length).replace(/\/$/, '');
  const file = decodeURIComponent(path);
  const slug = pages.get(file) ?? pages.get(file + '/README.md');
  const suffix = target.search + target.hash;
  if (/^#L\d+(?:-L\d+)?$/.test(target.hash) && files.has(file)) return sourceURL(path) + suffix;
  if (slug) return (slug === 'index' ? '/' : `/${slug}/`) + suffix;
  if (!files.has(file) && !folders.has(file)) throw new Error(`Untracked target in ${from.pathname}: ${href}`);
  return sourceURL(path, folders.has(file)) + suffix;
}
