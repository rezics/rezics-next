import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { catalogueSources } from '../apps/web/.storybook/catalogues';

const count = Number(process.argv[2] ?? 20);
if (!Number.isSafeInteger(count) || count < 1) throw new Error('Expected a positive draw size');
const git = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' });
const dir = join(dirname(git.trim()), '.temp/design/direct/draw');
mkdirSync(dir, { recursive: true });
const origin = 'https://storybook.rezics.com/';
async function load<T>(path: string): Promise<T> {
  const response = await fetch(origin + path);
  if (!response.ok) throw new Error(path + ' ' + response.status);
  return (await response.json()) as T;
}
type Story = { id: string; name: string; title: string; type: string };
type Picked = { catalogue: string; journey: string; id: string; title: string; name: string; url: string };
const readBuild = () => load<{ commit: string }>('build.json');
const build = await readBuild();
if (!build.commit) throw new Error('Missing Storybook revision');
const journeys = new Map<string, Picked[]>();
await Promise.all(
  catalogueSources
    .filter((c) => c.id !== 'ui')
    .map(async ({ id: catalogue }) => {
      const base = catalogue === 'web' ? '' : catalogue + '/';
      const index = await load<{ entries: Record<string, Story> }>(base + 'index.json');
      const stories = Object.values(index.entries).filter((s) => s.type === 'story');
      if (!stories.length) throw new Error('Empty catalogue ' + catalogue);
      for (const { id, title, name } of stories) {
        const journey = catalogue + '/' + title.split('/').slice(0, 2).join('/');
        if (!journeys.has(journey)) journeys.set(journey, []);
        journeys
          .get(journey)!
          .push({ catalogue, journey, id, title, name, url: origin + base + 'iframe.html?viewMode=story&id=' + id });
      }
    }),
);
if ((await readBuild()).commit !== build.commit) throw new Error('Deployment changed. Retry.');

// New groups of stories join the least-drawn set automatically.
const files = readdirSync(dir).filter((f) => /^draw-\d+\.json$/.test(f));
const history: Picked[] = files.flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')).draw);
const visits = (key: string) => history.filter((p) => p.journey === key);
const minimum = Math.min(...Array.from(journeys.keys(), (key) => visits(key).length));
const pool = Array.from(journeys.keys()).filter((key) => visits(key).length === minimum);

const choose = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)]!;
const group = (key: string) => (key.startsWith('web/') ? key.split('/')[1]! : key.split('/')[0]!);
const draw: Picked[] = [];
const used = new Set<string>();
while (pool.length && draw.length < count) {
  const groups = [...new Set(pool.map(group))];
  if (groups.every((g) => used.has(g))) used.clear();
  const available = groups.filter((g) => !used.has(g));
  const products = available.filter((g) => catalogueSources.some((c) => c.id === g));
  const selected = choose(products.length ? products : available);
  used.add(selected);
  const key = choose(pool.filter((k) => group(k) === selected));
  pool.splice(pool.indexOf(key), 1);
  const stories = journeys.get(key)!;
  const previous = visits(key);
  if (previous.length) {
    const fresh = stories.filter((s) => !previous.some((p) => p.id === s.id));
    draw.push(choose(fresh.length ? fresh : stories));
    continue;
  }
  // Prefer a page in catalogue order before trying an isolated pattern.
  const ordinary = stories.filter(
    (s) =>
      !/recovery|unavailable|denied|loading|empty|error|invalid|conflict|prototype|archive|failure|pending|signed out|family|controls|stress|interrupted|long multilingual/i.test(
        s.title + ' ' + s.name,
      ),
  );
  const candidates = ordinary.length ? ordinary : stories;
  draw.push(candidates.find((s) => s.id.startsWith('pages-')) ?? candidates[0]!);
}
const path = join(dir, 'draw-' + (files.length + 1) + '.json');
writeFileSync(path, JSON.stringify({ build, remaining: pool.length, draw }, null, 2) + '\n', { flag: 'wx' });
console.log(path);
