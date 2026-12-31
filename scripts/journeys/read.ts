import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { childCatalogues } from '../../apps/web/.storybook/catalogues.ts';
import { handbookRoute, slugHeading } from '../handbook.ts';
import { handbookOrigin, managerId, storybookOrigin, type JourneyDirectory } from './index.ts';

const base = 'docs/journeys';
export const journeyHome = base + '/README.md';

function handbookLink(source: string) {
  const [file, anchor] = source.split('#');
  const route = handbookRoute(file!);
  if (!route) throw new Error(`No Handbook page for ${source}`);
  return handbookOrigin + '/' + (route === 'index' ? '' : route + '/') + (anchor ? '#' + anchor : '');
}

/** A child index stores the local ID. Only a composed Web manager URL carries its prefix. */
export function storybookTarget(href: string) {
  const url = new URL(href);
  const path = url.searchParams.get('path') ?? '';
  const match = /^\/(story|docs)\/([\w-]+)$/.exec(path);
  if (url.origin !== storybookOrigin || !match) throw new Error(`Expected a published Storybook manager link: ${href}`);
  const kind = match[1]!;
  const id = match[2]!;
  const standalone = childCatalogues.find(({ id }) => url.pathname === '/' + id + '/');
  const composed = childCatalogues.find((child) => id.startsWith(child.id + '_'));
  if ((!standalone && url.pathname !== '/') || (standalone && composed))
    throw new Error(`Invalid Storybook catalogue or composed prefix: ${href}`);
  const catalogue = (standalone ?? composed)?.id ?? 'web';
  const story = composed ? id.slice(composed.id.length + 1) : id;
  // Keep the authored example's visitor and other toolbar choices in every entry point.
  if (standalone) {
    url.pathname = '/';
    url.searchParams.set('path', '/' + kind + '/' + managerId(catalogue, story));
  }
  return { catalogue, story, kind, url: url.href };
}

function oneLine(text: string) {
  return text.replace(/\s+/g, ' ').trim();
}

// Parse the Handbook authoring format once for the site, CLI and Storybook backlinks.
export function readJourneyDirectory(root: string): JourneyDirectory {
  const sources = new Map<string, string>();
  function read(file: string) {
    if (!sources.has(file)) {
      const path = join(root, file);
      sources.set(file, readFileSync(path, 'utf8').replaceAll('\r\n', '\n'));
    }
    return sources.get(file)!;
  }

  function reference(markdown: string, at: string) {
    const link = /^\[([^\]]+)\]\(([^\s)]+\.md(?:#[^\s)]+)?)\)$/.exec(markdown);
    if (!link) throw new Error(`Expected a guide or evidence link in ${at}: ${markdown}`);
    const source = posix.join(base, link[2]!);
    return { label: link[1]!, source, url: handbookLink(source) };
  }
  function ownerHeading(source: string) {
    const [file, anchor] = source.split('#');
    const sourceText = read(file!);
    const heading = anchor
      ? Array.from(sourceText.matchAll(/^##+ (.+)$/gm), (m) => m[1]!).find((text) => slugHeading(text) === anchor)
      : (sourceText.match(/^# (.+)$/m)?.[1] ?? sourceText.match(/^title: ["']?(.+?)["']?$/m)?.[1]);
    if (!heading) throw new Error(`No journey owner heading at ${source}`);
    return heading;
  }

  const journeyTopics: JourneyDirectory['journeyTopics'] = [];
  const journeys: Journey[] = [];
  const keys = new Set<string>();
  const listing = read(journeyHome).split('## Choose a topic\n')[1]?.split('\n## ')[0]?.trim();
  if (!listing) throw new Error(`Add topics to ${journeyHome}`);
  for (const row of listing.split('\n')) {
    const topic = /^- \[([^\]]+)\]\((?:([\w-]+)\.md|#large-collections)\) (.+)$/.exec(row);
    if (!topic) throw new Error(`Invalid journey topic in ${journeyHome}: ${row}`);
    const id = topic[2] ?? 'capacity';
    if (journeyTopics.some((entry) => entry.id === id)) throw new Error(`Duplicate journey topic: ${id}`);
    journeyTopics.push({ id, title: topic[1]!, summary: topic[3]! });
    if (id === 'capacity') continue;
    const file = base + '/' + id + '.md';
    const text = read(file);
    const [intro, ...tasks] = text.split(/^<a id="try-/m);
    if (!tasks.length || !intro!.startsWith('# ' + topic[1] + '\n') || tasks.length !== text.match(/^## /gm)?.length)
      throw new Error(`Expected the listed title and a stable anchor before each task in ${file}`);

    for (const block of tasks) {
      const [key, heading, terms, prompt, links, result, ...tail] = block.trim().split(/\n\s*\n/);
      const taskId = /^([a-z0-9-]+)"><\/a>$/.exec(key!)?.[1];
      const title = /^## (.+)$/.exec(heading ?? '')?.[1];
      const aliases = /^<!-- terms: (.+) -->$/.exec(terms ?? '')?.[1];
      const context = /^\*\*([^*]+)\*\* · (.+)$/.exec(oneLine(prompt ?? ''));
      const source = file + '#try-' + taskId;
      if (!taskId || keys.has(taskId) || !title || !aliases || !context || !links || !result)
        throw new Error(`Expected one unique task, heading, search terms, audience, steps and result at ${source}`);
      keys.add(taskId);
      const steps = links.split('\n').map((line, index) => {
        const step = /^(\d+)\. \[([^\]]+)\]\((\S+)\)$/.exec(line);
        if (!step || Number(step[1]) !== index + 1) throw new Error(`Invalid step at ${source}: ${line}`);
        const { kind, ...target } = storybookTarget(step[3]!);
        if (kind !== 'story') throw new Error(`A step must open a story at ${source}`);
        return { label: step[2]!, ...target };
      });
      const refs = tail.pop()?.split(/\s+·\s+/);
      const capacity = tail.length
        ? /^> \*\*(Large collections|Start with this large collection)\*\* (.+)$/.exec(
            oneLine(tail[0]!.replaceAll('\n> ', ' ')),
          )
        : undefined;
      if (refs?.length !== 2 || (tail.length && (!capacity || tail.length > 1)))
        throw new Error(`Expected an optional capacity note and links to the owner and evidence at ${source}`);
      const owner = reference(refs[0]!, source);
      journeys.push({
        id: taskId,
        topic: id,
        source,
        url: handbookLink(source),
        title,
        terms: aliases.split(' | '),
        access: context[1]!,
        task: context[2]!.replace(/\*\*([^*]+)\*\*/g, '$1'),
        steps,
        expected: oneLine(result),
        owner: { ...owner, heading: ownerHeading(owner.source) },
        evidence: reference(refs[1]!, source),
        ...(capacity && { capacity: capacity[2]!, leadInCapacity: capacity[1]!.startsWith('Start') }),
      });
    }
  }
  return { journeyTopics, journeys };
}

// Storybook needs only the names and addresses of the tasks that use each example.
export function relatedGuides(root: string) {
  const links: Record<string, { title: string; url: string }[]> = {};
  for (const { title, url, steps } of readJourneyDirectory(root).journeys) {
    const ids = new Set(steps.map(({ catalogue, story }) => managerId(catalogue, story)));
    for (const id of ids) (links[id] ??= []).push({ title, url });
  }
  return links;
}
