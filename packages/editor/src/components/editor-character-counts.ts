import type { Node as DocumentNode } from '@tiptap/pm/model';

type Counts = { withoutSpaces: number; withSpaces: number };
type Checkpoint = Counts & { position: number; text: string; offset: number };

const checkpointInterval = 512;
const nonWhitespace = /\S/u;

function include(counts: Counts, character: string) {
  counts.withSpaces++;
  if (nonWhitespace.test(character)) counts.withoutSpaces++;
}

/** ProseMirror positions include structure and use UTF-16. Only actual text contributes code points. */
export function characterIndex() {
  const points: Checkpoint[] = [];
  const total: Counts = { withoutSpaces: 0, withSpaces: 0 };

  function addBlock(block: DocumentNode, position: number) {
    block.descendants((node, relative) => {
      if (!node.text) return;
      const start = position + 1 + relative;
      let offset = 0;
      for (const character of node.text) {
        if (offset === 0 || total.withSpaces % checkpointInterval === 0) {
          points.push({ ...total, position: start + offset, text: node.text, offset });
        }
        include(total, character);
        offset += character.length;
      }
    });
  }

  // A checkpoint at each text node keeps both endpoints within one short slice each.
  function before(position: number): Counts {
    let low = 0;
    let high = points.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (points[middle]!.position <= position) low = middle + 1;
      else high = middle;
    }
    const point = points[low - 1];
    if (!point) return { withoutSpaces: 0, withSpaces: 0 };
    const counts = { withoutSpaces: point.withoutSpaces, withSpaces: point.withSpaces };
    const end = point.offset + position - point.position;
    for (const character of point.text.slice(point.offset, end)) include(counts, character);
    return counts;
  }

  function between(from: number, to: number): Counts {
    const start = before(from);
    const end = before(to);
    return { withoutSpaces: end.withoutSpaces - start.withoutSpaces, withSpaces: end.withSpaces - start.withSpaces };
  }

  return { addBlock, total, between };
}
