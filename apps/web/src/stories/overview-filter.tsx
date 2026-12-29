import directory from 'virtual:rezics-journeys';
import { indexJourneys } from '../../../../scripts/storybook/journeys';
import { restoreCatalogueLink } from '../../../../scripts/storybook/overview-links';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { decisions, findDecisions, matches } from '../../../../scripts/storybook/component-choices';

export const { findJourneys, journeyTopics, journeys } = indexJourneys(directory);

// The UI guide and the composed directory lead to the same comparisons.
export function ComponentChoices() {
  return decisions.map(({ task, choices, related, example, ui }) => (
    <div key={task} data-task={task}>
      <h3>{task}</h3>
      {choices.map(({ name, label, example, use, webSource, webExample }) => (
        <a
          key={name}
          href={'/?path=/story/' + (webSource || webExample ? '' : 'ui_') + example}
          target="_parent"
          title={name + ' · ' + use}
        >
          {label ?? name.replace(/([a-z])([A-Z])/g, '$1 $2')}
        </a>
      ))}
      <a href={'/?path=/story/' + (ui ? 'ui_' : '') + example} target="_parent">
        {related}
      </a>
    </div>
  ));
}

export function CatalogueSearch({
  label,
  placeholder,
  query,
  count,
  onInput,
}: {
  label: string;
  placeholder: string;
  query?: string;
  count: number | undefined;
  onInput: (input: HTMLInputElement) => void;
}) {
  let status = '';
  if (count === 0) status = 'No matches in this guide. Try fewer words.';
  else if (count) status = count === 1 ? '1 match' : `${count} matches`;
  return (
    <div className="catalogue-filter">
      <input
        type="search"
        data-catalogue-filter=""
        autoComplete="off"
        aria-label={label}
        defaultValue={query}
        placeholder={placeholder}
        onInput={(event) => onInput(event.currentTarget)}
      />
      <output>{status}</output>
    </div>
  );
}

// Keep the MDX links in place while filtering so Back can restore the exact occurrence.
export function OverviewFilter({ children }: { children: ReactNode }) {
  const [matchesCount, setMatchesCount] = useState<number>();
  const guideRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const guide = guideRef.current;
    restoreCatalogueLink(guide, (query) => {
      const input = guide?.querySelector<HTMLInputElement>('[data-catalogue-filter]');
      if (!input) return;
      input.value = query;
      filter(input);
    });
  }, []);
  function filter(input: HTMLInputElement) {
    const terms = input.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const guide = input.closest('section')!;
    const tasks = new Set(findDecisions(terms).map(({ task }) => task));
    const hasJourney = findJourneys(terms).length > 0;
    let count = 0;
    for (const nav of guide.querySelectorAll<HTMLElement>('nav[data-catalogue-links]')) {
      const before = count;
      for (const row of nav.querySelectorAll<HTMLElement>(':scope > div:has(h2, h3)')) {
        const group = row.querySelector('h2, h3')!.textContent;
        const start = count;
        for (const link of row.querySelectorAll('a')) {
          const label = `${group} ${link.getAttribute('aria-label') || link.textContent} ${link.title}`.toLowerCase();
          const found = row.dataset.task
            ? tasks.has(row.dataset.task)
            : matches(label, terms) || (link.hasAttribute('data-journeys') && hasJourney);
          link.hidden = !found;
          if (found) count++;
        }
        row.hidden = count === start;
      }
      nav.hidden = count === before;
    }
    setMatchesCount(terms.length ? count : undefined);
  }
  return (
    <section ref={guideRef} data-catalogue-guide="" className="catalogue-examples" aria-label="Storybook examples">
      <CatalogueSearch
        label="Filter examples"
        placeholder="Filter examples by task or topic"
        count={matchesCount}
        onInput={filter}
      />
      {children}
    </section>
  );
}
