import {
  documentTextOutsideSpoilers,
  normalizeReplyText,
  visibleTextExcerpt,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { passageLabel } from '../../passage-label';

export type Lookup = {
  phrase: string;
  pages: number[];
  selected?: { index: number; block: string };
};

type Hit = { block: string; position: number; excerpt: string; context: string };
export type PassagePage = { hits: Hit[]; count: number; page: number; pages: number };
const pageSize = 5;

// A match belongs to a single visible run of a citable block. Never concatenate across hidden text.
function visitPassages(body: DocumentSnapshot, visit: (id: string, runs: string[]) => void) {
  function walk(node: DocumentNode) {
    if (node.type === 'footnoteDefinition' || node.attrs?.conceal || node.marks?.some((m) => m.type === 'spoiler'))
      return;
    if (['heading', 'paragraph', 'codeBlock'].includes(node.type)) {
      const id = node.attrs?.id;
      if (typeof id !== 'string' || !id || id.length > 256) return;
      const runs = documentTextOutsideSpoilers({ ...body, doc: { type: 'doc', content: [node] } });
      if (runs.some((text) => text.trim())) visit(id, runs);
      return;
    }
    node.content?.forEach(walk);
  }
  walk(body.doc);
}

function excerpt(runs: string[], query: string) {
  for (const run of runs) {
    const match = visibleTextExcerpt(run, query);
    if (match) {
      const visible = normalizeReplyText(run);
      return visible.length <= 144 && visible.length === visible.toLowerCase().length ? visible : match;
    }
  }
}

export function stillMatches(body: DocumentSnapshot, block: string, phrase: string) {
  let matches = false;
  visitPassages(body, (id, runs) => {
    if (id === block) matches = !!excerpt(runs, normalizeReplyText(phrase).toLowerCase());
  });
  return matches;
}

export function findPassages(body: DocumentSnapshot, phrase: string, page: number): PassagePage {
  const query = normalizeReplyText(phrase).toLowerCase();
  const hits: Hit[] = [];
  let count = 0;
  let position = 0;
  let previous: string[] = [];
  visitPassages(body, (block, runs) => {
    position++;
    const text = excerpt(runs, query);
    if (text) {
      if (Math.floor(count / pageSize) === page - 1) {
        hits.push({ block, position, excerpt: text, context: passageLabel(previous.join(' … ').trim()) });
      }
      count++;
    }
    previous = runs;
  });
  const pages = Math.ceil(count / pageSize);
  if (page > Math.max(1, pages)) return findPassages(body, phrase, 1);
  return { hits, count, page, pages };
}
