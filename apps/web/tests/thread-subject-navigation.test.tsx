import { expect, test } from 'bun:test';
import { act } from 'react';
import type { CoverSummary } from '@rezics/ui/cover';
import { ThreadSubjects } from '../src/threads/thread-subjects';
import type { ThreadSubject } from '../src/threads/subjects';
import { getLocale, setLocale } from '../src/paraglide/runtime.js';
import recorded from '../src/kernel/recorded/subject.json';
import uncovered from '../src/kernel/recorded/subject-uncovered.json';

test('subject navigation follows current admission and retires replaced or withdrawn subjects', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://rezics.test/en/threads/current' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const locale = getLocale();
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const covered: ThreadSubject = {
    id: recorded.subject.id,
    types: recorded.summary.types,
    label: null,
    labels: { en: 'Original subject' },
    cover: { ...(recorded.summary.cover as CoverSummary), withheld: 'suitability' },
  };
  const missing: ThreadSubject = { ...covered, id: uncovered.subject.id, labels: { en: 'Other subject' }, cover: null };
  const render = async (subjects: ThreadSubject[], subjectReturn?: string, review = false) => {
    await act(async () => {
      root.render(<ThreadSubjects subjects={subjects} subjectReturn={subjectReturn} review={review} />);
    });
  };
  const followed: string[] = [];
  host.addEventListener('click', (event) => {
    const anchor = (event.target as HTMLElement).closest('a');
    if (anchor) {
      event.preventDefault();
      followed.push(anchor.getAttribute('href')!);
    }
  });
  const destinations = (id: string, slug: string) => {
    const subject = `/en/subjects/${id}/${slug}`;
    return [subject, `${subject}/questions`];
  };
  const follow = () => host.querySelectorAll('a').forEach((anchor) => anchor.click());
  try {
    setLocale('en', { reload: false });
    await render([covered, missing]);
    follow();
    expect(followed.splice(0)).toEqual([
      ...destinations(covered.id, 'original-subject'),
      ...destinations(missing.id, 'other-subject'),
    ]);
    expect(host.querySelectorAll('button')).toHaveLength(1);
    await render([{ ...covered, labels: { en: 'Current subject' } }, missing]);
    follow();
    expect(followed.splice(0)).toEqual([
      ...destinations(covered.id, 'current-subject'),
      ...destinations(missing.id, 'other-subject'),
    ]);
    expect(host.textContent).not.toContain('Original subject');
    await render([missing]);
    follow();
    expect(followed.splice(0)).toEqual(destinations(missing.id, 'other-subject'));
    expect(host.textContent).not.toContain('Current subject');
    expect(host.querySelectorAll('button, img, source')).toHaveLength(0);
    const origin = `/en/subjects/${missing.id}/other-subject/reviews?stars=4#subject-community-reviews`;
    await render([missing], origin, true);
    follow();
    expect(followed.splice(0)).toEqual([origin]);
    await render([covered], origin, true);
    follow();
    expect(followed.splice(0)).toEqual([`/en/subjects/${covered.id}/original-subject`]);
    await render([], origin, true);
    expect(host.querySelectorAll('ul, a, button')).toHaveLength(0);
  } finally {
    await act(async () => root.unmount());
    setLocale(locale, { reload: false });
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    await window.happyDOM.close();
  }
});
