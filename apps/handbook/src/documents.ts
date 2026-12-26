import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import registry from '../../../docs/research/registry.json';
import { products } from './products';

// Astro loads this module from both its source and a generated server chunk.
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
export const repository = pathToFileURL(root + '/');
export const upstream = 'https://github.com/rezics/rezics-next';
export const directory = '../../';
const productRoot = 'docs/products/';
const git = (...args: string[]) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
const revision = git('rev-parse', 'HEAD').trim();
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
  if (file.startsWith(productRoot)) return file.slice(productRoot.length, -3);
  if (file === 'CONTRIBUTING.md') return 'engineering/contributing';
  if (file === 'docs/README.md') return 'engineering/overview';
  if (file === 'docs/reference.md') return 'engineering';
  if (file === 'docs/architecture/README.md') return 'engineering/architecture/modules';
  const workspace = /^(?:(?:apps|services|packages)\/[^/]+|scripts)\/(?:README\.md|docs\/.+\.md)$/.test(file);
  if (!workspace && !file.startsWith('docs/')) return;
  const path = workspace ? file.replace('/docs/', '/') : file.slice(5);
  return 'engineering/' + path.replace(/\/README\.md$|\.md$/, '').replaceAll('.', '-');
}

export const pages = new Map<string, string>();
const slugs = new Set<string>();
for (const file of files) {
  const slug = route(file);
  if (!slug) continue;
  if (slugs.has(slug)) throw new Error(`Duplicate handbook address /${slug}/ for ${file}`);
  pages.set(file, slug);
  slugs.add(slug);
}

export const reports = new Map(registry.reports.map((report) => [pages.get(report.path), report]));

const productPages = new Set(['index', ...products.flatMap((group) => group.items)]);
for (const [path, slug] of pages) {
  if (path.startsWith(productRoot) && !productPages.has(slug)) throw new Error(`Choose a navigation group for ${path}`);
}

export function archive(id: string) {
  if (id.startsWith('engineering/research/')) return 'research';
  if (id.startsWith('engineering/development/performance/')) return 'measurements';
  if (id.startsWith('engineering/search/proposals/')) return 'proposal';
  if (id === 'engineering/development/continuous-improvement' || id.startsWith('engineering/development/observations/'))
    return 'observations';
  if (id.startsWith('engineering/areas/') && (id.endsWith('-capabilities') || id.split('/').length > 3))
    return 'acceptance';
}

/** A null target is unavailable in Git. Preserve its label without sending the reader to a dead page. */
export function documentLink(href: string, from: URL): string | undefined | null {
  if (!href || href.startsWith('#') || href.startsWith('//')) return;
  if (/^(?:mailto|https?|tel):/i.test(href)) return;
  if (href.startsWith('/') || /^[a-z][\w+.-]*:/i.test(href)) return null;
  const target = new URL(href, from);
  if (!target.href.startsWith(repository.href)) return null;
  const path = target.pathname.slice(repository.pathname.length).replace(/\/$/, '');
  const file = decodeURIComponent(path);
  const slug = pages.get(file) ?? pages.get(file + '/README.md');
  const suffix = target.search + target.hash;
  if (/^#L\d+(?:-L\d+)?$/.test(target.hash) && files.has(file)) return sourceURL(path) + suffix;
  if (slug) return (slug === 'index' ? '/' : `/${slug}/`) + suffix;
  if (!files.has(file) && !folders.has(file)) return null;
  return sourceURL(path, folders.has(file)) + suffix;
}
