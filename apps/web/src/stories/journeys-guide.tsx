import { useLayoutEffect, useRef, useState } from 'react';
import {
  findJourneys,
  journeyPath,
  journeys,
  journeyTopics,
  type JourneyTopic,
} from '../../../../scripts/storybook/journeys';
import { catalogueQuery, restoreCatalogueLink } from '../../../../scripts/storybook/overview-links';
import { CatalogueSearch } from './overview-filter';
import './overview.css';

export function JourneyGuide({ topic }: { topic?: JourneyTopic }) {
  const guide = useRef<HTMLElement>(null);
  const [query, setQuery] = useState(catalogueQuery);
  const current = journeyTopics.find(({ id }) => id === topic);
  const terms = query.trim().split(/\s+/).filter(Boolean);
  const results = findJourneys(terms, topic);

  useLayoutEffect(() => restoreCatalogueLink(guide.current), []);

  return (
    <section ref={guide} data-catalogue-guide="" className="catalogue-examples" aria-label="Reader journeys">
      {current && (
        <nav data-catalogue-links="" className="catalogue-parent" aria-label="Journey directory">
          <a href={'/?path=' + journeyPath()} target="_parent">
            All journeys
          </a>
        </nav>
      )}
      <h1>{current?.title ?? 'Reader journeys'}</h1>
      <div className="catalogue-intro">
        {!current && `Search all ${journeys.length} tasks. `}
        {topic === 'capacity' && 'Start with a short preview. Try finding the first item it leaves out. '}
        Each step uses fresh sample data. Use <strong>Back</strong> to return.
      </div>
      <CatalogueSearch
        label="Filter journeys"
        placeholder={
          topic === 'capacity'
            ? 'Try ratings, tags or a story link'
            : current
              ? 'Filter by task, story ID or link'
              : 'Try a task, topic, story ID or link'
        }
        query={query}
        count={terms.length ? results.length : undefined}
        onInput={(input) => setQuery(input.value)}
      />
      {!current && !terms.length ? (
        <nav data-catalogue-links="" className="catalogue-topics" aria-label="Journey topics">
          {journeyTopics.map(({ id, title, summary }) => (
            <a key={id} href={'/?path=' + journeyPath(id)} target="_parent" aria-label={title} aria-describedby={id}>
              <strong>{title}</strong>
              <span id={id}>{summary}</span>
            </a>
          ))}
        </nav>
      ) : (
        <nav data-catalogue-links="" className="catalogue-journeys" aria-label="Reader tasks">
          {results.map(({ title, task, steps, capacity }, index) => (
            <details key={title} data-journey={title} open={index === 0 || results.length <= 3}>
              <summary>
                <h2>{title}</h2>
              </summary>
              {topic === 'capacity' && <p>{capacity}</p>}
              <p>{task}</p>
              <ol>
                {steps.map(({ label, story }) => (
                  <li key={story}>
                    <a href={'/?path=/story/' + story} target="_parent">
                      {label}
                    </a>
                  </li>
                ))}
              </ol>
            </details>
          ))}
        </nav>
      )}
    </section>
  );
}
