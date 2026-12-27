import type { Node } from '@tiptap/pm/model';
import type { Selection } from '@tiptap/pm/state';

export type DraftSection = {
  from: number;
  to: number;
  first: number;
  last: number;
  level: number;
  title: string;
  parent: DraftSection | undefined;
  excerpt: string;
  movable: boolean;
};

function visibleText(block: Node) {
  let text = '';
  block.descendants((node) => {
    if (node.isText) text += node.marks.some((mark) => mark.type.name === 'spoiler') ? '…' : node.text;
    else if (node.isLeaf || node.isBlock) text += ' ';
  });
  return text.trim();
}

/** Only headings in the document flow delimit a section. A heading inside a quote travels with its quote. */
export function draftSections(doc: Node) {
  const sections: DraftSection[] = [];
  const stack: DraftSection[] = [];
  const previous = new Map<number, DraftSection>();
  function finish(level: number, to: number, end: number) {
    while (stack.length && stack.at(-1)!.level >= level) {
      const section = stack.pop()!;
      section.to = to;
      section.last = end - 1;
    }
  }
  doc.forEach((node, from, first) => {
    if (node.type.name !== 'heading') {
      const active = stack.at(-1);
      if (active && !active.excerpt) active.excerpt = visibleText(node).slice(0, 90);
      return;
    }
    const level = Number(node.attrs.level);
    finish(level, from, first);
    const parent = stack.at(-1);
    const peer = previous.get(level);
    const section: DraftSection = {
      from,
      first,
      level,
      parent,
      title: visibleText(node) || 'H' + level,
      to: from,
      last: first,
      excerpt: '',
      movable: false,
    };
    if (peer && peer.parent === parent) peer.movable = section.movable = true;
    previous.set(level, section);
    sections.push(section);
    stack.push(section);
  });
  finish(0, doc.content.size, doc.childCount);
  return sections;
}

/** A continuous selection must still describe the same passage after the two spans trade places. */
export function splitsSelection(selection: Selection, source: DraftSection, gap: number) {
  return [source.from, source.to, gap].some((boundary) => selection.from < boundary && selection.to > boundary);
}
