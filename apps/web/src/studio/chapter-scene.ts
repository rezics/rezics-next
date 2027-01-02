import {
  documentText,
  normalizeDocument,
  serializeDocument,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { hostedImportLimits } from './hosted-import-archive';
import { freshBlock, portableProse } from './manuscript-prose';

export type SceneRange = { first: number; last: number };
type Row = SceneRange & { label: string | null; level: number; parent?: string | undefined };

function visible(node: DocumentNode, depth = 1): boolean {
  return (
    depth <= hostedImportLimits.documentDepth &&
    portableProse(node) &&
    node.attrs?.conceal !== true &&
    !node.marks?.some((mark) => mark.type === 'spoiler') &&
    (node.content?.every((child) => visible(child, depth + 1)) ?? true)
  );
}

// A heading inside a list or quote belongs to that block. Keep even a
// restricted top-level heading as a boundary, without projecting its text.
export function sceneIndex(body: DocumentSnapshot) {
  const blocks: Row[] = [];
  const sections: Row[] = [];
  const stack: Row[] = [];
  const content = body.doc.content ?? [];
  for (const [i, node] of content.entries()) {
    const level = node.type === 'heading' ? Number(node.attrs?.level ?? 1) : 0;
    const label = visible(node) ? documentText({ ...body, doc: { type: 'doc', content: [node] } }).trim() : null;
    const row = { first: i + 1, last: i + 1, level, label };
    blocks.push(row);
    if (!level) continue;
    while (stack.length && stack.at(-1)!.level >= level) stack.pop()!.last = i;
    const section = { ...row, last: content.length, parent: stack.at(-1)?.label?.slice(0, 96) };
    sections.push(section);
    stack.push(section);
  }
  return { body, blocks, sections };
}

// Only a label already admitted for display may supply context. Never reuse folded offsets
// when a locale changed the length of the original text.
export function sceneExcerpt(row: Row, query: string, locale: string) {
  const text = row.label?.normalize();
  if (!text) return;
  const folded = text.toLocaleLowerCase(locale);
  const needle = query.trim().normalize().toLocaleLowerCase(locale);
  const start = folded.indexOf(needle);
  if (!needle || start < 0 || text.length !== folded.length) return;
  const end = start + needle.length;
  const match = text.slice(start, end);
  if (match.toLocaleLowerCase(locale) !== needle) return;
  const before = text.slice(Math.max(0, start - 60), start).replace(/^[\uDC00-\uDFFF]/, '');
  const after = text.slice(end, end + 60).replace(/[\uD800-\uDBFF]$/, '');
  return {
    before: (start > before.length ? '…' : '') + before,
    match,
    after: after + (end + after.length < text.length ? '…' : ''),
  };
}

export function matchingSceneRows(rows: Row[], query: string, locale: string) {
  const needle = query.trim().normalize().toLocaleLowerCase(locale);
  return needle ? rows.filter((row) => row.label?.normalize().toLocaleLowerCase(locale).includes(needle)) : rows;
}

export function prepareScene(source: ReturnType<typeof sceneIndex>, { first, last }: SceneRange) {
  if (
    !Number.isSafeInteger(first) ||
    !Number.isSafeInteger(last) ||
    first < 1 ||
    last < first ||
    last > source.blocks.length
  )
    return 'range';
  const selected = source.blocks.slice(first - 1, last);
  const blocked = selected.find((row) => row.label === null);
  if (blocked) return blocked.first;
  if (!selected.some((row) => row.label)) return 'empty';
  try {
    const { body } = source;
    const content = body.doc.content!.slice(first - 1, last);
    // Check the selected tree before allocating new identities for its nested blocks.
    let nodes = 1;
    const fits = (node: DocumentNode): boolean =>
      ++nodes <= hostedImportLimits.documentNodes && (node.content?.every(fits) ?? true);
    if (!content.every(fits)) return 'limit';
    const result = normalizeDocument({ ...body, profile: 'blocks', doc: freshBlock({ ...body.doc, content }) });
    if (new TextEncoder().encode(serializeDocument(result)).byteLength > hostedImportLimits.documentBytes)
      return 'limit';
    return result;
  } catch {
    return 'limit';
  }
}
