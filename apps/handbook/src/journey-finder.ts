import { handbookOrigin, indexJourneys, type Journey, type JourneyDirectory } from '../../../scripts/journeys';

function link(label: string, href: string) {
  const anchor = document.createElement('a');
  anchor.textContent = label;
  const url = new URL(href);
  anchor.href = url.origin === handbookOrigin ? url.pathname + url.search + url.hash : href;
  return anchor;
}

function result(journey: Journey, open: boolean) {
  const row = document.createElement('details');
  row.dataset.task = journey.id;
  row.open = open;
  const summary = document.createElement('summary');
  summary.textContent = journey.title;
  const goal = document.createElement('p');
  const reader = document.createElement('strong');
  reader.textContent = journey.access;
  goal.append(reader, ' · ', journey.task);
  const examples = document.createElement('ol');
  examples.setAttribute('aria-label', 'Storybook examples');
  for (const { label, url } of journey.steps) {
    const item = document.createElement('li');
    item.append(link(label, url));
    examples.append(item);
  }
  const expected = document.createElement('p');
  expected.textContent = journey.expected;
  row.append(summary, goal, examples, expected);
  if (journey.capacity) {
    const boundary = document.createElement('p');
    boundary.textContent = 'Large collections · ' + journey.capacity;
    row.append(boundary);
  }
  const reading = document.createElement('p');
  reading.append(
    link('Walkthrough', journey.url),
    ' · ',
    link(journey.owner.label, journey.owner.url),
    ' · ',
    link(journey.evidence.label, journey.evidence.url),
  );
  row.append(reading);
  return row;
}

export function mountJourneyFinder(finder: HTMLElement) {
  const directory: JourneyDirectory = JSON.parse(finder.querySelector('script')!.textContent!);
  const { findJourneys } = indexJourneys(directory);
  const input = finder.querySelector('input')!;
  const topic = finder.querySelector('select')!;
  const status = finder.querySelector('output')!;
  const clear = finder.querySelector('button')!;
  const results = finder.querySelector<HTMLElement>('.matches')!;
  const saved = history.state?.journey;
  const scope = new URLSearchParams(location.search).get('topic');
  if (scope && directory.journeyTopics.some(({ id }) => id === scope)) topic.value = scope;
  input.value = saved?.query ?? '';
  finder.hidden = false;

  function filter(expanded?: string[]) {
    const words = input.value.trim().split(/\s+/).filter(Boolean);
    const active = words.length || topic.value;
    clear.hidden = !active;
    const matches = active ? findJourneys(words, topic.value || undefined) : [];
    status.textContent = active
      ? matches.length === 1
        ? '1 match'
        : matches.length + ' matches'
      : directory.journeys.length + ' journeys';
    if (active && !matches.length) {
      results.textContent = topic.value
        ? 'Try all topics or fewer words.'
        : 'Try fewer words or paste a Storybook link.';
      return;
    }
    results.replaceChildren(
      ...matches.map((item, i) => result(item, expanded?.includes(item.id) ?? (i === 0 || matches.length <= 3))),
    );
  }

  input.addEventListener('input', () => {
    if (history.state?.journey) history.replaceState({ ...history.state, journey: undefined }, '');
    filter();
  });
  function changeTopic() {
    const url = new URL(location.href);
    if (topic.value) url.searchParams.set('topic', topic.value);
    else url.searchParams.delete('topic');
    url.hash = '';
    history.replaceState({ ...history.state, journey: undefined }, '', url);
    filter();
  }
  topic.addEventListener('change', changeTopic);
  clear.addEventListener('click', () => {
    input.value = '';
    topic.value = '';
    changeTopic();
    input.focus();
  });
  filter(saved?.expanded);

  // A shared story can occur in two tasks. Save the exact task and step in this history entry.
  finder.addEventListener('click', (event) => {
    const anchor = event.target instanceof Element && event.target.closest('a');
    const task = anchor && anchor.closest('details');
    if (!anchor || !task) return;
    const journey = {
      query: input.value,
      expanded: [...results.querySelectorAll('details[open]')].map((row) => row.getAttribute('data-task')),
      task: task.dataset.task,
      step: [...task.querySelectorAll('a')].indexOf(anchor),
      href: anchor.href,
    };
    history.replaceState({ ...history.state, journey }, '');
  });
  window.addEventListener('pageshow', () => {
    const journey = history.state?.journey;
    if (!journey || document.activeElement !== document.body) return;
    const task = [...results.querySelectorAll('details')].find((row) => row.dataset.task === journey.task);
    const anchor = task?.querySelectorAll('a')[journey.step];
    if (anchor && anchor.href === journey.href) anchor.focus();
  });
}
