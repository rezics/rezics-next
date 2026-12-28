import { posix } from 'node:path';
import { lengths, type Study } from '../../packages/definitions/src/research-table.ts';

export type Candidate = {
  row: Pick<Study, 'title' | 'source' | 'finding' | 'answers'>;
  links: string[];
  sources: { href: string; hostname: string; label: string }[];
  change?: 'Added' | 'Revised' | 'Linked case';
};

export function publicSources(markdown: string) {
  const matches = markdown.matchAll(/(?:\[([^[\]]*))?\]\((https?:\/\/[^)\s]+)\)/g);
  return Array.from(matches, ([, label, target]) => {
    const { hostname, href } = new URL(target!);
    return {
      hostname,
      href,
      label: (label ?? '')
        .replace(/\*\*|`/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    };
  });
}

export function fileOf(target: string) {
  return target.split('#')[0]!;
}

// Keep the section in a path for a precise --owner query. Only compare files the author cites.
export function references(folder: string, text: string) {
  const paths = new Set<string>();
  for (const [, target] of text.matchAll(/\]\((\.\.?\/[^)\s]+)\)/g)) {
    const path = posix.join(folder, target!);
    if (!path.startsWith('../')) paths.add(path);
  }
  return [...paths];
}

export function finding(title: string, markdown: string, cases: string[] = []) {
  let text = markdown
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*|`/g, '')
    .replace(/([^\n])\n(?=[^\n])/g, '$1 ');
  if (cases.length) text += '\n\n' + cases.join('\n');
  if (text.length > lengths.finding) throw new Error('Shorten the finding for ' + title);
  return text;
}
