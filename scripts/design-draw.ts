import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { developmentSites } from './development-sites.ts';
import { catalogueSources } from '../apps/web/.storybook/catalogues';

const count = Number(process.argv[2] ?? 20);
if (!Number.isSafeInteger(count) || count < 1) throw new Error('Expected a positive draw size');
const git = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' });
const dir = join(dirname(git.trim()), '.temp/design/draw');
mkdirSync(dir, { recursive: true });
const origin = developmentSites.storybook + '/';
async function load<T>(path: string): Promise<T> {
  const response = await fetch(origin + path);
  if (!response.ok) throw new Error(path + ' ' + response.status);
  return (await response.json()) as T;
}
type Story = {
  id: string;
  name: string;
  title: string;
  type: string;
  importPath: string;
  componentPath?: string;
  tags?: string[];
};
type Picked = Pick<Story, 'id' | 'name' | 'title'> & {
  catalogue: string;
  journey: string;
  url: string;
  source: string;
  component?: string;
  callers?: string[];
};
type RouteLead = { source: string; route: string; owner: string };
const callers = new Map<string, string[]>();
const routes: RouteLead[] = [];
const inventory = process.argv[3];
if (inventory) {
  const [header, ...rows] = readFileSync(inventory, 'utf8').trimEnd().split('\n');
  const fields = header!.split('\t');
  for (const name of ['source', 'route', 'owner', 'kind', 'callers', 'example leads', 'other caller samples']) {
    if (!fields.includes(name)) throw new Error('Expected a design-inventory TSV with ' + name);
  }
  for (const row of rows) {
    const columns = row.split('\t');
    const field = (name: string) => columns[fields.indexOf(name)] ?? '';
    const source = field('source');
    if (field('kind') === 'story' && field('other caller samples'))
      callers.set(source, field('other caller samples').split(' '));
    if (source.endsWith('.tsx') && field('kind') !== 'story') {
      const uses = field('callers')
        .split(' ')
        .filter((path) => path && !path.includes('/stories/') && !path.endsWith('.stories.tsx'));
      callers.set(source, uses.slice(0, 6));
    }
    if (field('kind') === 'component' && field('route') && !field('example leads'))
      routes.push({ source, route: field('route'), owner: field('owner') });
  }
}
const readBuild = () => load<{ commit: string }>('build.json');
const build = await readBuild();
if (!build.commit) throw new Error('Missing Storybook revision');
const candidates: Picked[] = [];
await Promise.all(
  catalogueSources.map(async ({ id: catalogue, workspace }) => {
    const base = catalogue === 'web' ? '' : catalogue + '/';
    const index = await load<{ entries: Record<string, Story> }>(base + 'index.json');
    const stories = Object.values(index.entries).filter(
      (s) => s.type === 'story' && !s.tags?.includes('interaction') && (!s.tags || s.tags.includes('dev')),
    );
    if (!stories.length) throw new Error('Empty catalogue ' + catalogue);
    for (const { id, title, name, importPath, componentPath } of stories) {
      const journey = catalogue + '/' + title.split('/').slice(0, 2).join('/');
      const source = join(workspace, importPath);
      // Other imports of the story (icons, headings) may have entirely unrelated callers.
      const component = componentPath && join(workspace, componentPath);
      candidates.push({
        source,
        component,
        callers: callers.get(component || source),
        catalogue,
        journey,
        id,
        title,
        name,
        url: origin + base + 'iframe.html?viewMode=story&id=' + id,
      });
    }
  }),
);
if ((await readBuild()).commit !== build.commit) throw new Error('Deployment changed. Retry.');

// New groups of stories join the least-drawn set automatically.
const files = readdirSync(dir).filter((f) => /^draw-\d+\.json$/.test(f));
const batches: { draw: Picked[]; routeLead?: RouteLead }[] = files.map((f) =>
  JSON.parse(readFileSync(join(dir, f), 'utf8')),
);
const history = batches.flatMap((batch) => batch.draw);
// First cover distinct page titles. A new state of one page should not displace an unseen page.
const page = (item: Picked) => item.catalogue + '/' + item.title;
const visits = Map.groupBy(history, page);
const pages = Map.groupBy(candidates, page);
const times = (key: string) => visits.get(key)?.length ?? 0;
const pass = Math.min(...Array.from(pages.keys(), times));
const unseen = Array.from(pages).filter(([key]) => times(key) === pass);
const eligible = Map.groupBy(unseen, ([, stories]) => stories[0]!.journey);
const turns = new Map<string, number>();
const previousCount = (key: string) => turns.get(key) ?? 0;
for (const { journey } of history) turns.set(journey, previousCount(journey) + 1);
const choose = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)]!;
const routeVisits = Map.groupBy(batches, (batch) => batch.routeLead?.source);
const routeCount = (route: RouteLead) => routeVisits.get(route.source)?.length ?? 0;
const leastVisited = Math.min(...routes.map(routeCount));
const routeLead = routes.length ? choose(routes.filter((route) => routeCount(route) === leastVisited)) : undefined;
const group = (key: string) => (key.startsWith('web/') ? key.split('/')[1]! : key.split('/')[0]!);
// Rotate areas before comparing journey counts. Otherwise many new component groups can
// keep every established product out of consecutive batches despite unseen pages.
const pool = Map.groupBy([...eligible.keys()], group);
const draw: Picked[] = [];
while (pool.size && draw.length < count) {
  const round = [...pool.keys()];
  while (round.length && draw.length < count) {
    const area = choose(round);
    round.splice(round.indexOf(area), 1);
    const journeys = pool.get(area)!;
    const minimum = Math.min(...journeys.map(previousCount));
    const key = choose(journeys.filter((journey) => previousCount(journey) === minimum));
    const titles = eligible.get(key)!;
    const selected = choose(titles);
    titles.splice(titles.indexOf(selected), 1);
    const [title, stories] = selected;
    turns.set(key, minimum + 1);
    if (!titles.length) journeys.splice(journeys.indexOf(key), 1);
    if (!journeys.length) pool.delete(area);
    const previous = visits.get(title) ?? [];
    if (previous.length) {
      const fresh = stories.filter((s) => !previous.some((p) => p.id === s.id));
      draw.push(choose(fresh.length ? fresh : stories));
      continue;
    }
    // A mixed list such as “Pending, resolved and withheld” is a useful first visit.
    // Keep transitional snapshots eligible if they are the only examples or this title returns.
    const settled = stories.filter((s) => !/^(loading|preparing|checking)\b|^pending$/i.test(s.name));
    const examples = settled.length ? settled : stories;
    const ordinary = examples.filter(
      (s) =>
        !/recovery|unavailable|denied|empty|error|invalid|conflict|prototype|archive|failure|signed out|controls|stress|interrupted|long multilingual/i.test(
          s.name,
        ),
    );
    const options = ordinary.length ? ordinary : examples;
    draw.push(options.find((s) => s.id.startsWith('pages-')) ?? options[0]!);
  }
}
const path = join(dir, 'draw-' + (Math.max(0, ...files.map((file) => Number(file.slice(5, -5)))) + 1) + '.json');
writeFileSync(
  path,
  JSON.stringify(
    { build, pass: pass + 1, titles: pages.size, remainingTitles: unseen.length - draw.length, routeLead, draw },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
);
console.log(path);
