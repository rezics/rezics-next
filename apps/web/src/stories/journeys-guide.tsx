import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useLayoutEffect, useRef, useState } from 'react';
import { journeyPath, managerId } from '../../../../scripts/storybook/journeys';
import { catalogueQuery, restoreCatalogueLink } from '../../../../scripts/storybook/overview-links';
import { CatalogueSearch, findJourneys, journeys, journeyTopics } from './overview-filter';
import './overview.css';

export function JourneyGuide({ topic }: { topic?: string }) {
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
        {!current && `Search ${journeys.length} tasks. `}
        {topic === 'capacity' && 'Start with a short preview. Try finding the first item it leaves out. '}
        Each step opens a fresh sample. Use <strong>Back</strong> to return.
      </div>
      <CatalogueSearch
        label="Filter journeys"
        placeholder={
          topic === 'capacity'
            ? 'Try ratings, tags or a story link'
            : current
              ? 'Try a heading, story ID or link'
              : 'Try a task, heading or story link'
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
          {results.map(({ id, title, task, steps, capacity, owner, url, expected, access }, index) => (
            <details key={id} data-journey={title} open={index === 0 || results.length <= 3}>
              <NativeDisclosureSummary className="min-h-12 justify-between py-2">
                <h2>{title}</h2>
              </NativeDisclosureSummary>
              <p>
                <strong>{access}</strong> · {task}
              </p>
              {topic === 'capacity' && <p>{capacity}</p>}
              <ol>
                {steps.map(({ label, story, catalogue }) => (
                  <li key={managerId(catalogue, story)}>
                    <a href={'/?path=/story/' + managerId(catalogue, story)} target="_parent">
                      {label}
                    </a>
                  </li>
                ))}
              </ol>
              <p>{expected}</p>
              <div className="journey-reading">
                <a href={owner.url} target="_blank" rel="noreferrer">
                  {owner.label}
                </a>
                <a href={url} target="_blank" rel="noreferrer" aria-label={'Handbook walkthrough for ' + title}>
                  Walkthrough
                </a>
              </div>
            </details>
          ))}
        </nav>
      )}
    </section>
  );
}
