import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readJourneyDirectory } from '../../../scripts/storybook/read-journeys.ts';

// Inspect the actual rendered anchors. Markdown headings and raw task anchors take
// different routes through the renderer and an address can still load when one is lost.
const root = resolve(import.meta.dir, '../../..');
const { journeys } = readJourneyDirectory(root);
const pages = new Map<string, Set<string>>();
function check(url: string, from: string) {
  const { pathname, hash } = new URL(url);
  const file = resolve(root, 'apps/handbook/dist', '.' + pathname, 'index.html');
  if (!pages.has(file)) {
    const ids = readFileSync(file, 'utf8').matchAll(/\sid="([^"]+)"/g);
    pages.set(file, new Set(Array.from(ids, (id) => id[1]!)));
  }
  if (hash && !pages.get(file)!.has(decodeURIComponent(hash.slice(1))))
    throw new Error(`Missing Handbook anchor for ${from}: ${url}`);
}
check('https://handbook.rezics.com/journeys/#large-collections', 'Journeys');
for (const { source, url, owner, evidence } of journeys) {
  for (const target of [url, owner.url, evidence.url]) check(target, source);
}
console.log(`Checked ${journeys.length} journeys and their guide and evidence links across ${pages.size} pages.`);
