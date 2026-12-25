import { useState, type ReactNode } from 'react';

// Use the guide's own wording and anchors so filtering keeps each destination,
// return focus and the manager's current toolbar settings.
export function OverviewFilter({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState('');
  function filter(input: HTMLInputElement) {
    const terms = input.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const guide = input.closest('section')!;
    let count = 0;
    for (const nav of guide.querySelectorAll<HTMLElement>('nav[data-catalogue-links]')) {
      const before = count;
      for (const row of nav.querySelectorAll<HTMLElement>(':scope > div:has(h3)')) {
        const group = row.querySelector('h3')!.textContent;
        const start = count;
        for (const link of row.querySelectorAll('a')) {
          const label = `${group} ${link.getAttribute('aria-label') || link.textContent}`.toLowerCase();
          const matches = terms.every((term) => label.includes(term));
          link.hidden = !matches;
          if (matches) count++;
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
    <section className="catalogue-examples" aria-label="Storybook examples">
      <div className="catalogue-filter">
        <input
          type="search"
          autoComplete="off"
          aria-label="Filter examples"
          placeholder="Filter examples by task or topic"
          onInput={(event) => filter(event.currentTarget)}
        />
        <output>{status}</output>
      </div>
      {children}
    </section>
  );
}
