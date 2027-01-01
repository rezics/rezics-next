import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseMarkdown } from '../../../scripts/docs-check.ts';
import { handbookRoute, trackedHandbookSources } from '../../../scripts/handbook.ts';
import { storybookOrigin } from '../../../scripts/journeys/index.ts';
import { storybookTarget } from '../../../scripts/journeys/read.ts';
import { catalogueSources } from '../.storybook/catalogues.ts';

type Entry = { id: string; type: string; tags: string[] };
const hub = 'apps/developer-hub/src/index.html';

// Remote build snapshots contain the source tree without a Git index.
function* snapshotFiles(root: string, prefix = ''): Generator<string> {
  for (const entry of readdirSync(join(root, prefix), { withFileTypes: true })) {
    const file = prefix + entry.name;
    if (entry.isFile()) yield file;
    else if (
      entry.isDirectory() &&
      !['node_modules', '.temp', 'dist', 'storybook-static', 'target'].includes(entry.name)
    )
      yield* snapshotFiles(root, file + '/');
  }
}

function links(file: string, body: string) {
  const links = parseMarkdown(body).links;
  for (const [index, line] of body.split('\n').entries()) {
    for (const match of line.matchAll(/\bhref=["']([^"']+)["']/g)) {
      links.push({
        target: file === hub ? match[1]!.replace('{{storybook}}', storybookOrigin) : match[1]!,
        line: index + 1,
      });
    }
  }
  return links;
}

// Validate the destinations on every publication, even when the six indexes came from cache.
// The manager shell returns HTTP 200 for missing and hidden stories too.
export function checkStorybookLinks(root: string, indexes: Map<string, Record<string, Entry>>) {
  const files = existsSync(join(root, '.git')) ? trackedHandbookSources(root) : snapshotFiles(root);
  for (const file of files) {
    const catalogue = file.endsWith('.mdx')
      ? catalogueSources.find(({ sources }) => sources.some((source) => file.startsWith(source + '/src/')))
      : undefined;
    if (!catalogue && file !== hub && !handbookRoute(file)) continue;
    const body = readFileSync(join(root, file), 'utf8');
    if (!catalogue && file !== hub && !body.includes(storybookOrigin)) continue;
    const base =
      catalogue && catalogue.id !== 'web' ? storybookOrigin + '/' + catalogue.id + '/' : storybookOrigin + '/';
    for (const { target, line } of links(file, body)) {
      if (!target.startsWith(storybookOrigin + '/') && !(catalogue && target.includes('?path='))) continue;
      const url = new URL(target, base);
      if (url.origin !== storybookOrigin || url.href === storybookOrigin + '/') continue;
      const { catalogue: owner, story, kind } = storybookTarget(url.href);
      const item = indexes.get(owner)?.[story];
      if (item?.id !== story || item.type !== kind || !item.tags.includes('dev'))
        throw new Error(`${file}:${line} needs a visible ${owner} ${kind}: ${target}`);
    }
  }
}
