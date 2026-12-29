import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseMarkdown } from '../../../scripts/docs-check.ts';
import { storybookOrigin } from '../../../scripts/storybook/journeys.ts';
import { storybookTarget } from '../../../scripts/storybook/read-journeys.ts';

type Entry = { id: string; type: string; tags: string[] };

// Check the authored manager links against this artifact, including on cache hits. A 200
// from the manager shell alone cannot distinguish a visible story from a missing one.
export function checkHandbookExamples(root: string, indexes: Map<string, Record<string, Entry>>) {
  for (const entry of readdirSync(join(root, 'docs'), { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const path = join(entry.parentPath, entry.name);
    const body = readFileSync(path, 'utf8');
    if (!body.includes(storybookOrigin)) continue;
    for (const { target, line } of parseMarkdown(body).links) {
      if (!target.startsWith(storybookOrigin + '/') || target === storybookOrigin + '/') continue;
      const { catalogue, story, kind } = storybookTarget(target);
      const item = indexes.get(catalogue)?.[story];
      if (item?.id !== story || item.type !== kind || !item.tags.includes('dev'))
        throw new Error(`${relative(root, path)}:${line} needs a visible ${catalogue} ${kind}: ${target}`);
    }
  }
}
