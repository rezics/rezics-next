import { developmentSites } from '../development-sites.ts';
import { matches } from '../guide-search.ts';

export const handbookOrigin = developmentSites.handbook;
export const storybookOrigin = developmentSites.storybook;
export const capacityTerms = [
  'capacity',
  '低容量假定',
  '低容量假设',
  '低容量假設',
  '大数据量',
  '大資料量',
  '大列表',
  '大量資料',
];

export function journeyPath(topic?: string) {
  if (topic === 'capacity') return '/journeys/#large-collections';
  return topic ? `/journeys/${topic}/` : '/journeys/';
}

type Reference = { label: string; source: string; url: string };
export type Journey = {
  id: string;
  topic: string;
  capacity?: string;
  leadInCapacity?: boolean;
  title: string;
  terms: string[];
  access: string;
  task: string;
  expected: string;
  source: string;
  url: string;
  owner: Reference & { heading: string };
  evidence: Reference;
  steps: { label: string; catalogue: string; story: string; url: string }[];
};

export type JourneyDirectory = {
  journeyTopics: { id: string; title: string; summary: string }[];
  journeys: Journey[];
};

export function inJourneyTopic(journey: Journey, topic?: string) {
  if (topic === 'capacity') return Boolean(journey.capacity);
  return !topic || journey.topic === topic;
}

export function managerId(catalogue: string, story: string) {
  return catalogue === 'web' ? story : catalogue + '_' + story;
}

function storyId(word: string) {
  if (!word.includes('/')) return word;
  try {
    const url = new URL(word, storybookOrigin);
    const path = url.searchParams.get('path') ?? url.pathname;
    const id = path.startsWith('/story/') ? path.slice('/story/'.length) : url.searchParams.get('id');
    if (!id) return word;
    const child = url.pathname.match(/^\/([\w-]+)\/(?:iframe|iframe\.html|index\.html)?$/)?.[1];
    return child ? managerId(child, id) : id;
  } catch {
    return word;
  }
}

// Keep the authored order, including all uses of one story in different tasks.
export function journeysByStory(journeys: Journey[]) {
  const byStory = new Map<string, Set<Journey>>();
  for (const journey of journeys) {
    for (const { catalogue, story } of journey.steps) {
      const id = managerId(catalogue, story);
      if (!byStory.has(id)) byStory.set(id, new Set());
      byStory.get(id)!.add(journey);
    }
  }
  return byStory;
}

export function indexJourneys(directory: JourneyDirectory) {
  const { journeys, journeyTopics } = directory;
  const byStory = journeysByStory(journeys);

  function findJourneys(words: string[], scope?: string) {
    const candidates = scope ? journeys.filter((item) => inJourneyTopic(item, scope)) : journeys;
    const query = words.join(' ').toLowerCase();
    const topic = journeyTopics.find(({ id, title }) => id === query || title.toLowerCase() === query);
    if (!words.length || topic || capacityTerms.includes(query)) {
      const group = topic?.id ?? (query ? 'capacity' : scope);
      const tasks = candidates.filter((item) => inJourneyTopic(item, group));
      if (group === 'capacity') tasks.sort((a, b) => Number(!!b.leadInCapacity) - Number(!!a.leadInCapacity));
      return tasks;
    }

    const headingMatches = candidates.filter(
      ({ owner, source, url, id }) =>
        owner.heading.toLowerCase() === query ||
        source.toLowerCase() === query ||
        id === query ||
        url.toLowerCase() === query ||
        owner.source.toLowerCase() === query ||
        owner.url.toLowerCase() === query,
    );
    if (headingMatches.length) return headingMatches;

    // A pasted URL identifies one catalogue entry. Allow partial IDs only while typing a bare name.
    const ids = words
      .filter((word) => word.includes('--'))
      .map((word) => {
        const id = storyId(word).toLowerCase();
        return { id, linked: byStory.get(id), partial: !word.includes('/') };
      });
    const text = words.filter((word) => !word.includes('--'));
    const results = candidates.filter((item) => {
      const { id, topic, title, terms, task, steps, capacity, expected, owner } = item;
      if (
        !ids.every(({ id, linked, partial }) =>
          linked ? linked.has(item) : partial && steps.some(({ story }) => story.includes(id)),
        )
      )
        return false;
      const extra = capacity ? [...capacityTerms, 'large collections', capacity] : [];
      return matches(
        [
          id,
          topic,
          title,
          ...terms,
          ...extra,
          task,
          expected,
          owner.heading,
          owner.label,
          ...steps.map(({ label }) => label),
        ].join(' '),
        text,
      );
    });
    const exact = ({ title, terms, owner }: Journey) =>
      [title, ...terms, owner.heading, owner.label].some((term) => term.toLowerCase() === query);
    return results.sort((a, b) => Number(exact(b)) - Number(exact(a)));
  }
  return { ...directory, findJourneys };
}
