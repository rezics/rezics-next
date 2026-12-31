import { useEffect, useState } from 'react';
import { developmentSites } from '../../../../scripts/development-sites';
import { matches } from '../../../../scripts/guide-search';
import { decisions, findDecisions, type Choice } from '../../../../scripts/storybook/component-choices';
import type { UiModule } from '../../../../scripts/storybook/ui-inventory';

declare const __UI_MODULES__: UiModule[];
const modules = __UI_MODULES__;
const byName = new Map(modules.flatMap((item) => item.names.map((name) => [name, item] as const)));
const repo = 'https://github.com/rezics/rezics-next/blob/dev/';
const web = location.pathname.startsWith('/ui/') ? '../' : developmentSites.storybook + '/';

type Example = {
  id: string;
  type: 'story' | 'docs';
  tags: string[];
  title: string;
  name: string;
  importPath: string;
  componentPath?: string;
};

function uiSource(item: UiModule) {
  return repo + 'packages/ui/' + item.source.slice(2);
}

function Decision({ choice }: { choice: Choice }) {
  const item = byName.get(choice.name);
  const source = choice.webSource
    ? {
        label: 'Web · ' + choice.webSource,
        url: repo + 'apps/web/src/' + choice.webSource,
      }
    : item && { label: item.entry, url: uiSource(item) };
  return (
    <div className="ui-choice">
      <a
        href={(choice.webSource || choice.webExample ? web : './') + '?path=/story/' + choice.example}
        target="_blank"
        rel="noopener"
      >
        {choice.name}
      </a>
      <span>{choice.use}</span>
      {source && (
        <a
          className="ui-source"
          aria-label={'Source for ' + choice.name + ' · ' + source.label}
          href={source.url}
          target="_blank"
          rel="noopener"
        >
          <span>{source.label}</span>
          <span>Source</span>
        </a>
      )}
      {choice.caller && (
        <a className="ui-source ui-caller" href={repo + choice.caller} target="_blank" rel="noopener">
          Used in {choice.caller.split('/').at(-1)}
        </a>
      )}
    </div>
  );
}

// Task words like “pager” should surface the underlying Pagination import.
// A specific name like RatingInput should point at its own example first.
function findModules(index: Example[], tasks: typeof decisions, words: string[]) {
  const choices = tasks.flatMap(({ choices }) => choices);
  const consumers = decisions.flatMap(({ choices }) => choices).filter((choice) => choice.webExample);
  const preferred = choices.find((choice) => choice.name.toLowerCase() === words.join(''));
  const examples = words.length
    ? [preferred?.example, ...choices.map(({ example }) => example), ...tasks.map(({ example }) => example)]
    : [];

  return modules
    .flatMap((item) => {
      const stories = index.filter(
        (entry) =>
          entry.type === 'story' &&
          (entry.componentPath === item.source || entry.importPath === item.story || entry.id === item.shownIn),
      );
      const rank = examples.findIndex((id) => stories.some((entry) => entry.id === id));
      const matched =
        rank === -1
          ? stories.find((entry) => matches(entry.title.split('/').at(-1) + ' ' + entry.name, words))
          : stories.find((entry) => entry.id === examples[rank]);
      const consumer = consumers.find((choice) => item.names.includes(choice.name));
      if (
        !matched &&
        !(consumer && choices.includes(consumer)) &&
        !matches([item.entry, ...item.names].join(' '), words)
      )
        return [];
      const story = matched ?? stories[0];
      const docs =
        story &&
        story.id !== item.shownIn &&
        index.find((entry) => entry.type === 'docs' && entry.title === story.title);
      return [{ item, story, docs, consumer, rank: rank === -1 ? examples.length : rank }];
    })
    .sort((a, b) => a.rank - b.rank);
}

export function ComponentFinder() {
  const [index, setIndex] = useState<Example[] | null>();
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);

  useEffect(() => {
    const request = new AbortController();
    fetch('./index.json', { signal: request.signal })
      .then((response) => response.json())
      .then(({ entries }: { entries: Record<string, Example> }) =>
        setIndex(Object.values(entries).filter((entry) => entry.tags.includes('dev'))),
      )
      .catch(() => {
        if (!request.signal.aborted) setIndex(null);
      });
    return () => request.abort();
  }, []);

  const tasks = findDecisions(words, ({ choices, example, ui }) => {
    const entries = choices.map(({ name }) => byName.get(name)?.entry ?? '');
    if (ui) {
      const story = index?.find((entry) => entry.id === example);
      entries.push(modules.find((item) => item.source === story?.componentPath)?.entry ?? '');
    }
    return entries;
  });
  const results = all || words.length ? findModules(index ?? [], tasks, words) : [];
  const counts = [
    tasks.length && (tasks.length === 1 ? '1 task' : tasks.length + ' tasks'),
    results.length && (results.length === 1 ? '1 import' : results.length + ' imports'),
  ].filter(Boolean);

  return (
    <section className="ui-finder" aria-label="Find a component">
      <div className="ui-lookup">
        <input
          type="search"
          aria-label="Find a task, component or import"
          placeholder="Find a task, component or import"
          value={query}
          onChange={(event) => {
            setAll(false);
            setQuery(event.target.value);
          }}
        />
        <button
          type="button"
          onClick={() => {
            setQuery('');
            setAll(!all && !words.length);
          }}
        >
          {all ? 'Show tasks' : words.length ? 'Clear search' : 'All imports'}
        </button>
      </div>
      <output>{words.length > 0 && (counts.join(' · ') || 'No matches. Try “pager”, “avatar” or “button”.')}</output>
      {!all && tasks.length > 0 && (
        <div className="ui-tasks">
          {tasks.map(({ task, related, example, ui, choices, rule }) => (
            <section key={task}>
              <div className="ui-task">
                <h3>{task}</h3>
                <a href={(ui ? './' : web) + '?path=/story/' + example} target="_blank" rel="noopener">
                  {related}
                </a>
                <a href={repo + rule} target="_blank" rel="noopener">
                  When to use each
                </a>
              </div>
              {choices.map((choice) => (
                <Decision choice={choice} key={choice.name} />
              ))}
            </section>
          ))}
        </div>
      )}
      {(all || words.length > 0) && (
        <>
          {index === null && <p>Examples could not load. You can still open the package sources.</p>}
          {results.length > 0 && <h3>Package imports</h3>}
          {results.map(({ item, story, docs, consumer }) => (
            <div key={item.entry} className="ui-module">
              <div>
                <a href={uiSource(item)} target="_blank" rel="noopener">
                  {item.entry}
                </a>
                <span>{item.names.join(', ')}</span>
              </div>
              {story ? (
                <div className="ui-demo">
                  <a
                    href={'./?path=/story/' + story.id}
                    aria-label={story.name + ' · ' + story.title}
                    target="_blank"
                    rel="noopener"
                  >
                    {story.name}
                  </a>
                  {docs && (
                    <a
                      href={'./?path=/docs/' + docs.id}
                      aria-label={story.title + ' docs'}
                      target="_blank"
                      rel="noopener"
                    >
                      Docs
                    </a>
                  )}
                </div>
              ) : consumer ? (
                <a href={web + '?path=/story/' + consumer.example} target="_blank" rel="noopener">
                  {consumer.label ?? consumer.name}
                </a>
              ) : (
                index && <span>Source only</span>
              )}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
