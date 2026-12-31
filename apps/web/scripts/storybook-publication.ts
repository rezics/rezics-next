import { cpSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { managerId, type DevelopmentEntry } from '../../../scripts/development-sites.ts';
import { childCatalogues } from '../.storybook/catalogues.ts';
import { checkHandbookExamples } from './storybook-handbook.ts';
import { checkStorybookMetadata, publishStorybookMetadata } from './storybook-metadata.ts';

export const catalogues = ['', ...childCatalogues.map(({ id }) => id)];
const mib = 1024 * 1024;

const previewScript = /<script type="module"[^>]* src="(\.\/assets\/iframe-[\w-]+\.js)"/;

export function previewSource(html: string): string {
  const source = html.match(previewScript)?.[1];
  if (!source) throw new Error('Missing Storybook preview module.');
  return source;
}

export function previewMarker(identity: string) {
  return `<script data-rezics-preview="${identity}">`;
}

/** A static preview needs to be able to recover even when its first module never runs. */
export function installPreviewRecovery(site: string, identity: string) {
  const guard = readFileSync(join(import.meta.dir, '../.storybook/preview-recovery.js'), 'utf8');
  for (const id of catalogues) {
    const path = join(site, id, 'iframe.html');
    const html = readFileSync(path, 'utf8');
    if (!existsSync(join(site, id, previewSource(html)))) throw new Error(`Missing preview entry for ${path}.`);
    // The HTML preloads omit chunks imported only when a story opens. Keep the full list off the normal load path.
    const assets = readdirSync(join(site, id, 'assets'))
      .filter((name) => /\.(js|css)$/.test(name))
      .sort();
    writeFileSync(join(site, id, `preview-assets-${identity}.json`), JSON.stringify(assets));
    writeFileSync(
      path,
      html.replace(previewScript, (tag) => `${previewMarker(identity)}${guard}</script>\n${tag}`),
    );
  }
}

/** Keep the standalone manifest debuggers in Storybook's original build and out of the published tree. */
export function stageStorybookSite(source: string, destination: string) {
  const debuggers = new Set(catalogues.map((id) => join(source, id, 'manifests/components.html')));
  cpSync(source, destination, { recursive: true, filter: (path) => !debuggers.has(path) });
  const examples: DevelopmentEntry[] = [];
  for (const id of catalogues) {
    const catalogue = childCatalogues.find((item) => item.id === id)?.title ?? 'Web';
    const { entries }: { entries: Record<string, Entry> } = JSON.parse(
      readFileSync(join(destination, id, 'index.json'), 'utf8'),
    );
    for (const entry of Object.values(entries)) {
      if (!entry.tags.includes('dev') || !['story', 'docs'].includes(entry.type)) continue;
      const parts = entry.title.split('/');
      const group = parts.pop()!;
      examples.push({
        section: [catalogue, ...parts].join(' / '),
        title: entry.name === 'Docs' || entry.name === group ? group : group + ' · ' + entry.name,
        path: '/?path=/' + entry.type + '/' + managerId(id || 'web', entry.id),
      });
    }
    const { apis, shared, scenarios } = publishStorybookMetadata(join(destination, id));
    console.log(
      `Storybook ${id || 'web'}: ${apis} component APIs, ${shared} shared references, ${scenarios} story-only groups.`,
    );
  }
  writeFileSync(join(destination, 'developer-index.json'), JSON.stringify(examples));
}

type Entry = { id: string; type: string; tags: string[]; title: string; name: string };
type Shard = { stories?: Record<string, unknown>; reactComponentMeta?: { props?: Record<string, unknown> } };

/** Follow Storybook's native references, including attached MDX, without building a second manifest. */
function verifyCatalogue(root: string) {
  const manifests = join(root, 'manifests');
  if (existsSync(join(manifests, 'components.html'))) {
    throw new Error(`Unexpected Storybook debugger in the public catalogue: ${root}`);
  }
  const services = join(root, 'services') + sep;
  const stories = new Set<string>();
  let hasProps = false;
  function readReference(ref: string) {
    const [path = '', pointer] = ref.split('#');
    const file = resolve(manifests, path);
    if (!file.startsWith(services) || !pointer?.startsWith('/')) {
      throw new Error(`Invalid Storybook service reference in ${root}: ${ref}`);
    }
    let value = JSON.parse(readFileSync(file, 'utf8'));
    for (const part of pointer.slice(1).split('/')) {
      const key = decodeURIComponent(part).replaceAll('~1', '/').replaceAll('~0', '~');
      if (!value || !Object.hasOwn(value, key)) throw new Error(`Unresolved Storybook reference: ${ref}`);
      value = value[key];
    }
    return value as Shard;
  }

  for (const file of ['components.json', 'docs.json']) {
    const data = JSON.parse(readFileSync(join(manifests, file), 'utf8'), (key, value) => {
      if (key === '$ref') {
        const shard = readReference(value);
        for (const id of Object.keys(shard.stories ?? {})) stories.add(id);
        if (Object.keys(shard.reactComponentMeta?.props ?? {}).length) hasProps = true;
      }
      return value;
    });
    if (data.v !== 1) throw new Error(`Expected a Storybook v1 manifest: ${join(manifests, file)}`);
    if (file === 'components.json' && (!hasProps || !stories.size)) {
      throw new Error(`Expected a native Storybook v1 manifest with component props in ${root}`);
    }
  }
  checkStorybookMetadata(root);
  const index: { entries: Record<string, Entry> } = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'));
  for (const entry of Object.values(index.entries)) {
    if (entry.type === 'story' && entry.tags.includes('manifest') && !stories.has(entry.id)) {
      throw new Error(`Missing Storybook story documentation for ${entry.id} in ${root}`);
    }
  }
  return index.entries;
}

/** Run on both newly staged and reused sites before packaging for Workers Static Assets. */
export function checkStorybookSite(
  root: string,
  repository: string,
  warn: (line: string) => void = console.warn,
): number {
  let bytes = 0;
  const oversized: string[] = [];
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const size = statSync(path).size;
    bytes += size;
    if (size < 20 * mib) continue;
    const detail = `${relative(root, path)} (${(size / mib).toFixed(2)} MiB)`;
    if (size > 25 * mib) oversized.push(detail);
    else warn(`Storybook asset approaching the 25 MiB limit: ${detail}`);
  }
  if (oversized.length) throw new Error(`Storybook assets exceed the 25 MiB limit: ${oversized.join(', ')}`);
  const indexes = new Map(catalogues.map((id) => [id || 'web', verifyCatalogue(join(root, id))]));
  checkHandbookExamples(repository, indexes);
  return bytes;
}
