import { pageFilterGroups, matchesPageFilter } from '@rezics/blog';
import { hydrateRoot, createRoot } from 'react-dom/client';
import { ArticleBody, type BodyProps } from './body.tsx';
import { words } from './labels.ts';
import { selection, type SearchRecord, type SearchSetup } from './search.ts';

const article = document.getElementById('blog-document');
const payload = document.getElementById('blog-data');
if (article && payload) {
  const props: BodyProps = JSON.parse(payload.textContent!);
  hydrateRoot(article, <ArticleBody {...props} />);
}

/** One bounded scan per activation. The URL retains the first shard on reload or browser Back. */
async function searchResults({ index, language, shards, classification }: SearchSetup) {
  const text = words(language);
  const params = new URLSearchParams(location.search);
  const criteria = selection(params);
  for (const [name, value] of Object.entries(criteria)) {
    const field = document.querySelector(`#blog-search [name="${name}"]`);
    if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) field.value = value;
  }
  const groups = pageFilterGroups(classification, criteria);
  if (!groups) return <p>{text.empty}</p>;
  const term = criteria.query?.toLowerCase();
  const start = Number(params.get('start'));
  const first = Number.isSafeInteger(start) && start > 0 && start < shards ? start : 0;
  let next = first;
  const results: SearchRecord[] = [];
  while (next < Math.min(first + 5, shards) && !results.length) {
    const response = await fetch(index + next + '.json');
    if (!response.ok) throw new Error();
    const records: SearchRecord[] = await response.json();
    results.push(
      ...records.filter(
        (entry) =>
          matchesPageFilter(entry.choices, groups) &&
          (!criteria.month || entry.month === criteria.month) &&
          (!term || [entry.title, entry.summary, entry.body].some((value) => value.toLowerCase().includes(term))),
      ),
    );
    next++;
  }
  params.set('start', String(next));
  return (
    <>
      {results.map((entry) => (
        <article key={entry.href}>
          <h2>
            <a href={entry.href}>{entry.title}</a>
          </h2>
          {entry.summary && <p>{entry.summary}</p>}
        </article>
      ))}
      {!results.length && next === shards && <p>{text.empty}</p>}
      {next < shards && (
        <a rel="next" href={'?' + params.toString()}>
          {results.length ? text.next : text.more}
        </a>
      )}
    </>
  );
}

const search = document.getElementById('blog-search-results');
if (search && payload) {
  const setup: SearchSetup = JSON.parse(payload.textContent!);
  const root = createRoot(search);
  root.render(<p>{words(setup.language).searching}</p>);
  void searchResults(setup).then(
    (content) => root.render(content),
    () => root.render(<p>{words(setup.language).error}</p>),
  );
}
