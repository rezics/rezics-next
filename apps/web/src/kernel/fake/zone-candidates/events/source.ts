import type { EventScope } from '@rezics/filter';
import type { Timeline } from './catalogue';
import { indexExample } from './index-series';
import { mathematicsExample } from './mathematics';

export const examples = [mathematicsExample, indexExample];
const math = mathematicsExample.timelines[0]!;
const fermat = mathematicsExample.timelines[1]!;
const all = [...math.entries, ...indexExample.timelines.flatMap((page) => page.entries)];

/** The same source supports the public demos, Search and the editor after an owner changes a page. */
export function exampleSource(source: Timeline['source'], scope: EventScope) {
  if (scope.contextId && scope.contextId !== math.scope.contextId) return;
  return { scope, source, entries: source === 'collection' ? fermat.entries : all };
}
