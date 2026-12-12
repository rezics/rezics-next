import { installReactGlobals } from './support/dom-globals.ts';
import { m as messages } from '../src/paraglide/messages.js';
import { expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { WorkNamesView } from '../src/features/catalogue/work-names/view';
import { workNames } from '../src/features/catalogue/work-names/model';
import { work } from './work-title-variants.test';

test('mounted disclosure exposes native language groups, copy controls and retired state without another heading', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window();
  const restoreDomGlobals = installReactGlobals(window, {}, { preserveWritability: true });
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    const props = { names: workNames(work(), 'en'), locale: 'en', sourcesHref: '/en/subjects/work/title/sources' };
    await act(async () => root.render(createElement(WorkNamesView, props)));
    expect(host.querySelector('summary')?.textContent).toBe('Titles and aliases');
    expect(host.querySelectorAll('h1')).toHaveLength(0);
    expect(host.querySelector('[lang="zh-Hant"]')?.getAttribute('dir')).toBe('auto');
    expect(host.textContent).toContain('Unknown');
    expect(host.textContent).toContain('fallback');
    const group = host.querySelectorAll('details')[1]!;
    group.open = true;
    const copy = group.querySelector('button')!;
    copy.focus();
    expect(document.activeElement).toBe(copy);
    expect(host.querySelector(`a[href="${props.sourcesHref}"]`)).not.toBeNull();
    await act(async () => root.render(createElement(WorkNamesView, { ...props, retired: true })));
    expect(host.textContent).not.toContain('海の物語');
    expect(host.textContent).toContain(messages.people_names_retired());
  } finally {
    await act(async () => root.unmount());
    restoreDomGlobals();
    await window.happyDOM.close();
  }
});
