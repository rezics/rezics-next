import type { DocumentNode, DocumentSnapshot } from '@rezics/document';

export const outlineInputLimit = 16_000;
const outlineRowLimit = 100;
const maxDepth = 6;

type Heading = { level: number; title: string };
type OutlineRow = Heading & { line: number };
export type OutlineReviewRow = OutlineRow &
  ({ kind: 'addition'; parentLine: number | null } | { kind: 'duplicate' | 'unmatched' });
type Anchor = { line: number | null; children: Map<string, Anchor> };

function headingKey(title: string): string {
  return title.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

function existingHeadingText(node: DocumentNode): string {
  if (node.type === 'hardBreak') return ' ';
  return node.text ?? node.content?.map(existingHeadingText).join('') ?? '';
}

function parseLine(raw: string): Heading {
  const trimmed = raw.trim();
  const markdown = /^(#+)(?:\s+|$)(.*)$/u.exec(trimmed);
  if (markdown) return { level: markdown[1]!.length, title: markdown[2]!.trim() };
  const indent = /^[ \t]*/u.exec(raw)![0].replaceAll('\t', '  ').length;
  return { level: indent % 2 === 0 ? indent / 2 + 1 : 0, title: trimmed };
}

/** Review a bounded list against the document's top-level headings in append order. */
export function reviewOutlineImport(text: string, body: DocumentSnapshot): OutlineReviewRow[] | null {
  if (text.length > outlineInputLimit) return null;
  const source = text
    .split(/\r\n?|[\n\u2028\u2029]/u)
    .flatMap((raw, index) => (raw.trim() ? [{ ...parseLine(raw), line: index + 1 }] : []));
  if (source.length > outlineRowLimit) return null;

  const root: Anchor = { line: null, children: new Map() };
  const path: (Anchor | undefined)[] = [root];
  for (const node of body.doc.content ?? []) {
    if (node.type !== 'heading') continue;
    const level = typeof node.attrs?.level === 'number' ? node.attrs.level : 1;
    const parent = path[level - 1];
    path.length = level;
    const anchor: Anchor = { line: null, children: new Map() };
    parent?.children.set(headingKey(existingHeadingText(node)), anchor);
    path[level] = anchor;
  }

  return source.map((row): OutlineReviewRow => {
    if (!row.title || row.level < 1 || row.level > maxDepth) return { ...row, kind: 'unmatched' };
    const parent = path[row.level - 1];
    const currentSibling = path[row.level];
    path.length = row.level;
    if (!parent) return { ...row, kind: 'unmatched' };
    const key = headingKey(row.title);
    const duplicate = parent.children.get(key);
    if (duplicate) {
      // Only the currently open matching section can accept children at the end of the draft.
      if (duplicate === currentSibling) path[row.level] = duplicate;
      return { ...row, kind: 'duplicate' };
    }
    const anchor: Anchor = { line: row.line, children: new Map() };
    parent.children.set(key, anchor);
    path[row.level] = anchor;
    return { ...row, kind: 'addition', parentLine: parent.line };
  });
}

/** Keep the preview's order and require the imported parent of every selected child. */
export function selectedOutlineRows(rows: readonly OutlineReviewRow[], excluded: ReadonlySet<number>) {
  const selected = new Set<number>();
  for (const row of rows) {
    if (
      row.kind === 'addition' &&
      !excluded.has(row.line) &&
      (row.parentLine === null || selected.has(row.parentLine))
    )
      selected.add(row.line);
  }
  return selected;
}

export function outlineHeadingBlocks(headings: readonly Heading[]): DocumentNode[] {
  return headings.map(({ level, title }) => ({
    type: 'heading',
    attrs: { id: crypto.randomUUID(), level },
    content: [{ type: 'text', text: title }],
  }));
}
