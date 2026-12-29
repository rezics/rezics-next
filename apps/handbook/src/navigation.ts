import { defineRouteMiddleware, type StarlightRouteData } from '@astrojs/starlight/route-data';
import { getCollection } from 'astro:content';
import { pages } from './documents';

type Item = StarlightRouteData['sidebar'][number];
type Branch = { id: string; title?: string; children: Map<string, Branch> };

// A topic with a README can be opened in one click. Expand the current branch.
// Studies and module guides have full searchable directories on their landing pages.
async function tree() {
  const articles = await getCollection('docs');
  const titles = new Map(articles.map(({ id, data }) => [id, data.title]));
  const root: Branch = { id: '', children: new Map() };
  for (const [file, id] of pages) {
    if (!file.startsWith('docs/') || id === 'index' || id.startsWith('research/')) continue;
    let branch = root;
    for (const part of id.split('/')) {
      const path = branch.id ? branch.id + '/' + part : part;
      let child = branch.children.get(part);
      if (!child) {
        child = { id: path, title: titles.get(path), children: new Map() };
        branch.children.set(part, child);
      }
      branch = child;
    }
  }
  // Follow the sequence of section links in the repository homepage.
  const home = articles.find(({ id }) => id === 'index')?.body ?? '';
  const order = [...home.matchAll(/\]\(([\w-]+)\/README\.md\)/g)].map((match) => match[1]);
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? order.length : i;
  };
  const children = [...root.children.values()].sort((a, b) => rank(a.id) - rank(b.id));
  return [{ id: 'index', title: titles.get('index'), children: new Map() }, ...children];
}

let navigation: ReturnType<typeof tree> | undefined;

export const onRequest = defineRouteMiddleware(async ({ locals }) => {
  const route = locals.starlightRoute;
  const current = route.entry.id || 'index';
  const branches = await (import.meta.env.DEV ? tree() : (navigation ??= tree()));
  function items({ id, title, children }: Branch): Item[] {
    const selected = current === id;
    const active = selected || current.startsWith(id + '/');
    const entry: Item[] = title
      ? [
          {
            type: 'link',
            label: title,
            href: id === 'index' ? '/' : '/' + id + '/',
            isCurrent: selected,
            attrs: {},
            badge: undefined,
          },
        ]
      : [];
    if (!children.size || (title && !active && id.includes('/'))) return entry;
    const label = id.split('/').at(-1)!.replaceAll('-', ' ');
    return [
      {
        type: 'group',
        label: label.charAt(0).toUpperCase() + label.slice(1),
        collapsed: !active,
        badge: undefined,
        entries: [...entry, ...[...children.values()].flatMap(items)],
      },
    ];
  }
  route.sidebar = branches.flatMap(items);
});
