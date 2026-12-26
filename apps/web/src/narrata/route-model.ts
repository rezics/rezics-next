import { advance, destination, passage, type Position, type Visit } from '@rezics/narrata';
import type { GamebookSource } from './contract';
import type { StoryNode, StoryStep } from './contents/route';
import type { NarrataReaderCopy } from './reader-copy';
import { chapterReader, type ChapterRead, type Reading, type Stop } from './session';

const keyOf = ({ occurrenceId, point }: Position) => occurrenceId + '/' + point;

/** The reader's recent confirmed visits are distinct, even where the chapter graph joins or loops.
 * Spoiler previews are advisory. They have no save capability and only resolve a requested destination. */
export async function localRoute(source: GamebookSource, reading: Reading, copy: NarrataReaderCopy) {
  const chapter = chapterReader(source, reading.preference, reading.chapter);
  const targets = new Map<string, { position: Position; visit?: Visit }>();
  const stops: Stop[] = [];
  for await (const stop of reading.timeline.path(6)) stops.push(stop);
  const rows = await Promise.all(stops.map(({ visit }) => chapter(visit.position.occurrenceId).catch(() => null)));

  function node(visit: Visit, body: ChapterRead, taken: readonly string[] = [], returned = false): StoryNode {
    const view = passage(body.program, visit);
    function remember(position: Position, selection: string[]) {
      const key = keyOf(position);
      if (!targets.has(key)) {
        // A disabled path or a partial multi-selection has no single resulting state. Show its chapter only.
        try {
          targets.set(key, { position, visit: advance(body.program, visit, 0, selection) });
        } catch {
          targets.set(key, { position });
        }
      }
      return key;
    }
    const choices: StoryNode['choices'][number][] = view.options.map((option) => {
      const next = destination(visit, option);
      return {
        id: option.id,
        label: option.label,
        taken: taken.includes(option.id),
        disabled: option.disabled,
        ...(next && { target: remember(next, [option.id]) }),
      };
    });
    if (view.status === 'return')
      choices.push({ id: 'return', label: copy.detour, taken: returned, target: remember(destination(visit)!, []) });
    return {
      id: keyOf(visit.position),
      title: body.title,
      href: body.href,
      ending: view.status === 'finished',
      choices,
    };
  }

  const steps: StoryStep[] = stops
    .map(({ step, visit }, i) => {
      const body = rows[i];
      const next = stops[i - 1]?.visit;
      if (!body) return { step, id: keyOf(visit.position), title: copy.unavailable, choices: [] };
      return { step, ...node(visit, body, next?.selected, !!next && !next.selected.length) };
    })
    .reverse();
  return {
    steps,
    async expand(id: string): Promise<StoryNode> {
      const target = targets.get(id);
      if (!target) throw new Error('Unknown route branch');
      const body = await chapter(target.position.occurrenceId);
      if (!target.visit) return { id, title: body.title, href: body.href, choices: [] };
      return node(target.visit, body);
    },
  };
}
