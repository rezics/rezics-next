import { developmentSites, storyId, type DevelopmentEntry } from '../../../scripts/development-sites.ts';

const theme = document.querySelector<HTMLButtonElement>('#theme')!;
const system = matchMedia('(prefers-color-scheme: dark)');
function setTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  theme.setAttribute('aria-pressed', String(dark));
}
setTheme(system.matches);
try {
  const preference = localStorage.getItem('theme');
  if (preference) setTheme(preference === 'dark');
} catch {
  /* Storage is optional in private windows. */
}
theme.hidden = false;
theme.onclick = () => {
  setTheme(document.documentElement.dataset.theme !== 'dark');
  try {
    localStorage.setItem('theme', document.documentElement.dataset.theme!);
  } catch {
    /* Keep the session theme. */
  }
};

const sources = { handbook: 'Handbook', storybook: 'Storybook' };
type Source = keyof typeof sources;
type Result = DevelopmentEntry & { source: Source; key: string; label: string };
const sites = Object.keys(sources) as Source[];
const indexes = new Map<Source, Result[]>();
const failures = new Set<Source>();
const search = document.querySelector<HTMLElement>('search')!;
const query = document.querySelector<HTMLInputElement>('#query')!;
const directory = document.querySelector<HTMLElement>('#directory')!;
const results = document.querySelector<HTMLElement>('#results')!;
const filters = results.querySelectorAll<HTMLButtonElement>('[data-source]');
const list = results.querySelector('ul')!;
const pager = results.querySelector('nav')!;
const previous = results.querySelector<HTMLButtonElement>('#previous')!;
const next = results.querySelector<HTMLButtonElement>('#next')!;
const failure = results.querySelector<HTMLElement>('.failure')!;
const status = results.querySelector('output')!;
const pageSize = 12;
let page = 1;
let source: Source | 'all' = 'all';
let matches: Result[] = [];
let loading = false;

function normalize(text: string) {
  return text.toLowerCase().replace(/[\s_-]+/g, '');
}

async function load(site: Source) {
  const origin = developmentSites[site];
  try {
    const response = await fetch(origin + '/developer-index.json', {
      credentials: 'omit',
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error('Index unavailable');
    const entries: DevelopmentEntry[] = await response.json();
    if (!entries.length) throw new Error('Empty index');
    indexes.set(
      site,
      entries.map((entry) => {
        if (!entry.path.startsWith('/') || new URL(entry.path, origin).origin !== origin)
          throw new Error('Invalid destination');
        const label = normalize(entry.title);
        const key = normalize([entry.title, entry.section, entry.terms, entry.path].join(' '));
        return { ...entry, source: site, key, label };
      }),
    );
  } catch {
    failures.add(site);
  }
}

async function loadIndexes() {
  if (loading) return;
  loading = true;
  failures.clear();
  failure.hidden = true;
  await Promise.all(
    sites.map(async (site) => {
      if (indexes.has(site)) return;
      await load(site);
      if (loading && indexes.size === 1 && !matches.length) update();
    }),
  );
  loading = false;
  update();
}

function find(text: string) {
  const id = storyId(text);
  const words = id.split(/\s+/).map(normalize).filter(Boolean);
  if (!words.length) return [];
  const phrase = normalize(id);
  const ranked: Result[][] = [[], [], [], []];
  for (const site of sites) {
    if (source !== 'all' && source !== site) continue;
    for (const entry of indexes.get(site) ?? []) {
      if (id !== text) {
        // A pasted link should identify exactly one example, plus each journey that uses it.
        if (site === 'storybook' ? !entry.path.endsWith('/' + id) : !entry.terms?.split(' ').includes(id)) continue;
      } else if (!words.every((word) => entry.key.includes(word))) continue;
      const rank =
        entry.label === phrase || entry.path.endsWith('/' + id)
          ? 0
          : entry.label.startsWith(phrase) || entry.path.includes('#try-')
            ? 1
            : words.every((word) => entry.label.includes(word))
              ? 2
              : 3;
      ranked[rank]!.push(entry);
    }
  }
  return ranked.flat();
}

function remember() {
  history.replaceState({ query: query.value, source, page }, '');
}

function showPage() {
  const total = matches.length;
  const pages = Math.ceil(total / pageSize);
  const start = (page - 1) * pageSize;
  const visible = matches.slice(start, start + pageSize);
  status.textContent = total
    ? start + 1 + '–' + (start + visible.length) + ' of ' + total
    : loading
      ? 'Searching…'
      : failures.size
        ? 'No results available'
        : 'No results. Try another title or a Storybook link.';
  list.replaceChildren(
    ...visible.map((item) => {
      const row = document.createElement('li');
      const link = document.createElement('a');
      const destination = new URL(item.path, developmentSites[item.source]);
      // Carry the pasted example's toolbar settings only to that exact catalogue entry.
      if (item.source === 'storybook' && storyId(query.value) !== query.value) {
        const pasted = new URL(query.value, developmentSites.storybook);
        for (const key of ['globals', 'args']) {
          const value = pasted.searchParams.get(key);
          if (value) destination.searchParams.set(key, value);
        }
      }
      link.href = destination.href;
      link.textContent = item.title;
      const context = document.createElement('small');
      const site = sources[item.source];
      context.textContent = site === item.section ? site : site + ' / ' + item.section;
      link.append(context);
      row.append(link);
      return row;
    }),
  );
  pager.hidden = pages <= 1;
  pager.querySelector('span')!.textContent = 'Page ' + page + ' of ' + pages;
  previous.disabled = page <= 1;
  next.disabled = page >= pages;
  for (const filter of filters) filter.setAttribute('aria-pressed', String(source === filter.dataset.source));
  failure.hidden = !failures.size;
  failure.querySelector('span')!.textContent =
    Array.from(failures, (site) => sources[site]).join(' and ') + ' search unavailable.';
}

function update() {
  const text = query.value.trim();
  directory.hidden = Boolean(text);
  results.hidden = !text;
  if (!text) {
    page = 1;
    source = 'all';
    return;
  }
  if (!loading && !indexes.size && !failures.size) void loadIndexes();
  matches = find(text);
  if (!loading) page = Math.min(page, Math.ceil(matches.length / pageSize) || 1);
  showPage();
}

function move(direction: number) {
  page += direction;
  showPage();
  remember();
  list.querySelector('a')!.focus({ preventScroll: true });
  results.scrollIntoView();
}
next.onclick = () => move(1);
previous.onclick = () => move(-1);
results.querySelector<HTMLButtonElement>('#retry')!.onclick = () => {
  query.focus();
  void loadIndexes();
};
for (const filter of filters) {
  filter.onclick = () => {
    source = filter.dataset.source as typeof source;
    page = 1;
    update();
    remember();
  };
}

query.onfocus = () => {
  if (!indexes.size && !failures.size) void loadIndexes();
};
query.oninput = () => {
  page = 1;
  update();
};
// Save the current result page for Back without writing to history for every keystroke.
document.addEventListener('click', (event) => {
  if (event.target instanceof Element && event.target.closest('a')) remember();
});
document.addEventListener('keydown', (event) => {
  if (event.isComposing) return;
  const target = event.target;
  if (
    ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') ||
    (event.key === '/' && target !== query && !event.altKey && !event.ctrlKey && !event.metaKey)
  ) {
    event.preventDefault();
    query.focus();
    query.select();
  } else if (event.key === 'Escape' && !results.hidden) {
    event.preventDefault();
    query.value = '';
    update();
    remember();
    query.focus();
  } else if (!results.hidden && target === query && event.key === 'Enter') {
    list.querySelector('a')?.click();
  } else if (
    !results.hidden &&
    (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
    (target instanceof HTMLInputElement || (target instanceof HTMLAnchorElement && list.contains(target)))
  ) {
    const links = [query, ...list.querySelectorAll('a')];
    const index = links.indexOf(target);
    const link = links[index + (event.key === 'ArrowDown' ? 1 : -1)];
    if (link) {
      event.preventDefault();
      link.focus();
    }
  }
});
search.hidden = false;
if (/Mac|iPhone|iPad/.test(navigator.platform)) search.querySelector('kbd')!.textContent = '⌘ K';
if (history.state?.query) {
  query.value = history.state.query;
  source = history.state.source;
  page = history.state.page;
  update();
}
