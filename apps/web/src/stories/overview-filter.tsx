import { findJourneys } from '../../../../scripts/storybook/journeys';
import { restoreCatalogueLink } from '../../../../scripts/storybook/overview-links';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { decisions, findDecisions, matches } from '../../../../scripts/storybook/component-choices';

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

// Use the guide's own wording and anchors so filtering keeps each destination,
// return focus and the manager's current toolbar settings.
export function OverviewFilter({ children, journeys = false }: { children: ReactNode; journeys?: boolean }) {
  const [status, setStatus] = useState('');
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
    const tasks = new Set(
      journeys ? findJourneys(terms).map(({ title }) => title) : findDecisions(terms).map(({ task }) => task),
    );
    let count = 0;
    for (const nav of guide.querySelectorAll<HTMLElement>('nav[data-catalogue-links]')) {
      const before = count;
      for (const row of nav.querySelectorAll<HTMLElement>(':scope > div:has(h2, h3)')) {
        if (row.dataset.journey) {
          row.hidden = !tasks.has(row.dataset.journey);
          if (!row.hidden) count++;
          continue;
        }
        const group = row.querySelector('h2, h3')!.textContent;
        const start = count;
        for (const link of row.querySelectorAll('a')) {
          const label = `${group} ${link.getAttribute('aria-label') || link.textContent} ${link.title}`.toLowerCase();
          const found = row.dataset.task ? tasks.has(row.dataset.task) : matches(label, terms);
          link.hidden = !found;
          if (found) count++;
        }
        row.hidden = count === start;
      }
      nav.hidden = count === before;
    }
    if (!terms.length) setStatus('');
    else if (!count) setStatus('No matches in this guide. Try fewer words.');
    else setStatus(count === 1 ? '1 match' : `${count} matches`);
  }
  return (
    <section ref={guideRef} data-catalogue-guide="" className="catalogue-examples" aria-label="Storybook examples">
      <div className="catalogue-filter">
        <input
          type="search"
          data-catalogue-filter=""
          autoComplete="off"
          aria-label={journeys ? 'Filter journeys' : 'Filter examples'}
          placeholder={journeys ? 'Filter by task, topic or story ID' : 'Filter examples by task or topic'}
          onInput={(event) => filter(event.currentTarget)}
        />
        <output>{status}</output>
      </div>
      {children}
    </section>
  );
}
