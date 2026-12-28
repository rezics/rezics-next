import type { DocumentNode, DocumentSnapshot } from '@rezics/document';
import { admitWriting, PortableWritingError } from '../threads/portable-writing';
import { hostedImportLimits, readUtf8 } from './hosted-import-archive';

export type IntakeIssue = 'file' | 'size' | 'empty' | 'read' | 'range' | 'format' | 'limit';
export type Passage = { first: number; last: number };
export type Boundary = Passage & { title: string; level?: number; parentIndex?: number };
export type ManuscriptSource = { lines: string[]; headings: Boundary[] };
export type IntakeSelection = Passage & { markdown: boolean; moveTitle: boolean };
export type IntakeDraft = { body: DocumentSnapshot; title: string | null };

const maxLines = 100_000;
const maxBytes = 4 * 1024 * 1024;

/** Read one complete local grant. Never index a partial read or decode malformed bytes as replacement text. */
export async function readManuscriptSource(file: File): Promise<ManuscriptSource | IntakeIssue> {
  if (!/\.(txt|md|markdown)$/iu.test(file.name)) return 'file';
  if (file.size > maxBytes) return 'size';
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength !== file.size) return 'read';
    let raw: string;
    try {
      raw = readUtf8(bytes);
    } catch {
      return 'file';
    }
    if (raw.includes('\0')) return 'file';
    if (!raw.trim()) return 'empty';
    const lines = raw.split(/\r\n?|\n/u, maxLines + 1);
    if (lines.length > maxLines) return 'size';
    if (/\.txt$/iu.test(file.name)) return { lines, headings: [] };
    const { indexSections } = await import('@rezics/document/markdown-outline');
    // Share parent titles by index. A long parent can have thousands of children in the worker reply.
    const latest: number[] = [];
    const headings = indexSections(raw).map(({ line, lastLine, level, parent, title }, index) => {
      latest[level] = index;
      return {
        first: line,
        last: lastLine,
        level,
        title,
        ...(parent ? { parentIndex: latest[parent.level]! } : {}),
      };
    });
    return { lines, headings };
  } catch {
    return 'read';
  }
}

/** A prefix is literal, case-sensitive and anchored to the start of a line. Keep duplicates in source order. */
export function manuscriptBoundaries(source: ManuscriptSource, prefix: string | null): Boundary[] {
  const { lines, headings } = source;
  const ranges: Boundary[] = [];
  if (prefix === null) return headings;
  if (!prefix.trim() || prefix.length > 256) return ranges;
  for (const [offset, title] of lines.entries()) {
    if (!title.startsWith(prefix)) continue;
    const previous = ranges.at(-1);
    if (previous) previous.last = offset;
    ranges.push({ first: offset + 1, last: lines.length, title });
  }
  return ranges;
}

// Only a simple, single-line name can move into a title that might later appear in Contents.
export function intakeTitle({ lines, headings }: ManuscriptSource, { first, last }: Passage) {
  const raw = lines[first - 1]?.trim();
  if (!raw || raw.length > 512 || first >= last) return null;
  const heading = headings.find((item) => item.first === first);
  const title = heading ? heading.title : raw;
  if (!title || [...title].length > 256 || /[\p{Cc}<>\[\]*_`~\\]/u.test(title)) return null;
  let skip = 1;
  if (heading && !/^#{1,6}(?:\s|$)/u.test(raw)) {
    if (raw !== title || !/^ {0,3}(?:=+|-+)\s*$/u.test(lines[first] ?? '')) return null;
    skip++;
  }
  return first + skip <= last ? { title, skip } : null;
}

function hasReference(node: DocumentNode): boolean {
  return Boolean(node.marks?.some((mark) => mark.type === 'link') || node.content?.some(hasReference));
}

/** No address or metadata comes from the file. The caller owns the blank editor and any subsequent save. */
export function prepareManuscriptPassage(
  source: ManuscriptSource,
  selection: IntakeSelection,
): IntakeDraft | IntakeIssue {
  const { first, last, moveTitle, markdown } = selection;
  if (
    !Number.isSafeInteger(first) ||
    !Number.isSafeInteger(last) ||
    first < 1 ||
    first > last ||
    last > source.lines.length
  )
    return 'range';
  const moved = moveTitle ? intakeTitle(source, selection) : null;
  if (moveTitle && !moved) return 'range';
  const text = source.lines.slice(first - 1 + (moved?.skip ?? 0), last).join('\n');
  if (!text.trim()) return 'empty';
  if (new TextEncoder().encode(text).byteLength > hostedImportLimits.sourceBytes) return 'limit';
  // A reference definition can vanish during conversion even if its destination is never used.
  if (markdown && /\]:/u.test(text)) return 'format';
  try {
    const result = admitWriting(text, markdown ? 'markdown' : 'text');
    if (result.nodes > hostedImportLimits.documentNodes) return 'limit';
    if (Object.values(result.repairs).some(Boolean) || hasReference(result.body.doc)) return 'format';
    if (!result.text.trim()) return 'empty';
    if (!markdown && result.text !== text) return 'read';
    return { title: moved?.title ?? null, body: result.body };
  } catch (error) {
    if (error instanceof PortableWritingError && ['size', 'expanded', 'depth'].includes(error.code)) return 'limit';
    return markdown ? 'format' : 'read';
  }
}
