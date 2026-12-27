import { advance, decision, destination, type Position, type Visit } from '@rezics/narrata';
import { ReaderFailure, type GamebookSource } from './contract';
import type { StoryNode, StoryStep } from './contents/route';
import type { NarrataReaderCopy } from './reader-copy';
import { chapterReader, type ChapterRead, type Reading, type Stop } from './session';

// Equal chapter positions can offer different choices or return to different callers.
// Local numeric identities keep state out of navigation links and rendered attributes.
function positionKey({ occurrenceId, point }: Position) {
  return occurrenceId + '/' + point;
}

/** The reader's recent confirmed visits are distinct, even where the chapter graph joins or loops.
 * Spoiler previews are advisory. They have no save capability and only resolve a requested destination. */
export async function localRoute(
  source: GamebookSource,
  reading: Reading,
  copy: NarrataReaderCopy,
  center = reading.step,
) {
  const chapter = chapterReader(source, reading.preference, reading.chapter);
  let targets = new Map<string, { position: Position; visit?: Visit }>();
  let identities = new Map<string, string>();
  function keyOf(visit: Visit) {
    const state = JSON.stringify([
      positionKey(visit.position),
      visit.returns.map(positionKey),
      visit.ended,
      visit.counters.map(({ key, value }) => [key, value] as const).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ]);
    let id = identities.get(state);
    if (!id) {
      id = String(identities.size);
      identities.set(state, id);
    }
    return id;
  }
  const stops: Stop[] = [];
  for await (const stop of reading.timeline.path(6, center)) stops.push(stop);
  const rows = await Promise.all(
    stops.map(({ visit }) =>
      chapter(visit.position.occurrenceId).catch((error: unknown) => {
        if (error instanceof ReaderFailure && error.kind === 'denied') return null;
        throw error;
      }),
    ),
  );

  function node(visit: Visit, body: ChapterRead, taken: readonly string[] = [], returned = false): StoryNode {
    const view = decision(body.program, visit);
    function remember(position: Position, selection: string[]) {
      let key: string;
      try {
        // A preview inherits the fork and call stack, both bounded by this synthetic parent.
        const next = advance(body.program, visit, visit.parent, selection);
        key = keyOf(next);
        if (!targets.has(key)) targets.set(key, { position, visit: next });
      } catch {
        // A locked path or an incomplete multi-selection has no single resulting state.
        key = 'preview/' + positionKey(position);
        if (!targets.has(key)) targets.set(key, { position });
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
      id: keyOf(visit),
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
      if (!body) return { step, id: keyOf(visit), title: copy.unavailableChapter, choices: [] };
      return { step, ...node(visit, body, next?.selected, !!next && !next.selected.length) };
    })
    .reverse();
  // Each disclosure can share simultaneous reads of the same branch. A new
  // disclosure needs fresh authority even if the private save has not moved.
  const confirmedTargets = new Map(targets);
  const confirmedIdentities = new Map(identities);
  let preview = chapterReader(source, reading.preference);
  return {
    steps,
    hide() {
      preview = chapterReader(source, reading.preference);
      targets = new Map(confirmedTargets);
      identities = new Map(confirmedIdentities);
    },
    async expand(id: string): Promise<StoryNode> {
      const target = targets.get(id);
      if (!target) throw new Error('Unknown route branch');
      const read = preview;
      const body = await read(target.position.occurrenceId);
      if (read !== preview) throw new ReaderFailure('denied');
      if (!target.visit) return { id, title: body.title, href: body.href, choices: [] };
      return node(target.visit, body);
    },
  };
}
