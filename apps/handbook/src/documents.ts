import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { products } from './products';

export const repository = new URL('../../../', import.meta.url);
export const upstream = 'https://github.com/rezics/rezics-next';
export const directory = '../../';
const productRoot = 'docs/products/';
const git = (...args: string[]) => execFileSync('git', args, { cwd: fileURLToPath(repository), encoding: 'utf8' });
const revision = git('rev-parse', 'HEAD').trim();
const files = git(
  'ls-files',
  '-z',
  '--',
  'docs',
  'apps/*/README.md',
  'services/*/README.md',
  'packages/*/README.md',
  'CONTRIBUTING.md',
)
  .split('\0')
  .filter((file) => file.endsWith('.md'));

export function sourceURL(path: string, tree = false) {
  return `${upstream}/${tree ? 'tree' : 'blob'}/${revision}/${path}`;
}

function route(file: string): string | undefined {
  if (file.startsWith(productRoot)) return file.slice(productRoot.length, -3);
  if (file === 'CONTRIBUTING.md') return 'engineering/contributing';
  if (/^(apps|services|packages)\/[^/]+\/README\.md$/.test(file)) return 'engineering/' + file.slice(0, -10);
  if (!file.startsWith('docs/')) return;
  // Dated studies and raw run records stay in Git. Publish their directories and current decision links.
  if (/^docs\/(research|development\/performance)\//.test(file) && !file.endsWith('/README.md')) return;
  if (file === 'docs/README.md') return 'engineering/overview';
  if (file === 'docs/reference.md') return 'engineering';
  if (file === 'docs/architecture/README.md') return 'engineering/architecture/modules';
  return (
    'engineering/' +
    file
      .slice(5)
      .replace(/\/README\.md$|\.md$/, '')
      .replaceAll('.', '-')
  );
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

const productPages = new Set(['index', ...products.flatMap((group) => group.items)]);
for (const [path, slug] of pages) {
  if (path.startsWith(productRoot) && !productPages.has(slug)) throw new Error(`Choose a navigation group for ${path}`);
}

export function documentLink(href: string, from: URL): string | undefined {
  if (!href || href.startsWith('#') || href.startsWith('/') || /^[a-z][\w+.-]*:/i.test(href)) return;
  const target = new URL(href, from);
  if (!target.href.startsWith(repository.href)) return;
  const file = decodeURIComponent(target.pathname.slice(repository.pathname.length));
  if (file.startsWith('.') && !file.startsWith('.agents/')) return;
  const slug = pages.get(file) ?? pages.get(file.replace(/\/?$/, '/README.md'));
  const url = slug
    ? slug === 'index'
      ? '/'
      : `/${slug}/`
    : sourceURL(target.pathname.slice(repository.pathname.length), file.endsWith('/'));
  return url + target.search + target.hash;
}
