import { documentText, normalizeDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { hostedImportLimits, readUtf8 } from '../studio/hosted-import-archive';
import { admitWriting, portableWritingLimits, writingFormat } from '../threads/portable-writing';

export const notebookPageLimit = 10;
const pageLineLimit = 10_000;
const formattedBytes = 128 * 1024;
export type PageFile = { number: number; name: string } & (
  | { issue: 'size' | 'invalid' | 'empty' | 'expanded' }
  | { source: string }
);
export type NotebookPage = {
  title: string;
  literal: DocumentSnapshot;
  formatted?: DocumentSnapshot;
  removed?: boolean;
};

/** Keep a bounded local selection, indexed by position even when names and headings collide. */
export async function readPageFiles(files: readonly File[], signal: AbortSignal): Promise<PageFile[]> {
  if (files.length > notebookPageLimit) throw new RangeError('Too many notebook pages');
  const rows: PageFile[] = [];
  for (const file of files) {
    signal.throwIfAborted();
    const row = { number: rows.length + 1, name: file.name };
    try {
      if (writingFormat(file.name) !== 'markdown') rows.push({ ...row, issue: 'invalid' });
      else if (file.size > portableWritingLimits.fileBytes) rows.push({ ...row, issue: 'size' });
      else {
        const buffer = await file.arrayBuffer();
        signal.throwIfAborted();
        if (buffer.byteLength !== file.size) throw new Error('Incomplete file');
        const source = readUtf8(new Uint8Array(buffer));
        if (source.includes('\0')) rows.push({ ...row, issue: 'invalid' });
        else if (!source.trim()) rows.push({ ...row, issue: 'empty' });
        else if (source.split(/\r\n?|\n/u, pageLineLimit + 1).length > pageLineLimit)
          rows.push({ ...row, issue: 'expanded' });
        else rows.push({ ...row, source });
      }
    } catch {
      signal.throwIfAborted();
      rows.push({ ...row, issue: 'invalid' });
    }
  }
  return rows;
}

// Reference definitions can disappear or expand a repeated destination many times.
// Keep the source literal for these and for constructs outside the page codec.
function needsLiteral(source: string) {
  // An inline target is repeated for every formatted span in its label.
  // Leave unusually long link lines literal before the shared projection expands them.
  if (source.includes('](') && source.split('\n').some((line) => line.length > 4096 && line.includes('](')))
    return true;
  return (
    /^---[ \t]*\r?\n/u.test(source) ||
    /\]:|\[\^|\[\[|<\/?[a-z][\w-]*(?:\s|\/?>)|~~[^~\n]/iu.test(source) ||
    /^ {0,3}(?:[-*+] \[[ xX]\] |\|?[ \t]*:?-{3,}:?[ \t]*\|)/mu.test(source)
  );
}

/** Only convert the page the writer opened. The portable reader already removes images and unsafe URLs. */
export function reviewNotebookPage(file: PageFile & { source: string }, existingTitle?: string): NotebookPage | null {
  const { source, name } = file;
  let literal: DocumentSnapshot;
  try {
    const text = admitWriting(source, 'text');
    if (text.nodes > hostedImportLimits.documentNodes || text.text !== source.replace(/\r\n?/g, '\n')) return null;
    literal = text.body;
  } catch {
    return null;
  }
  const stem = name.replace(/\.(?:md|markdown)$/iu, '').trim() || name;
  const fallback = { literal, title: existingTitle ?? stem };
  if (new TextEncoder().encode(source).byteLength > formattedBytes || needsLiteral(source)) return fallback;
  try {
    const { body, repairs, nodes, text } = admitWriting(source, 'markdown');
    // Unparsed targets (for example, an unescaped space in a local path) would
    // otherwise enter a formatted note as ordinary prose without a warning.
    if (!text.trim() || nodes > hostedImportLimits.documentNodes || /!\[|\]\(|\]\[/u.test(text)) return fallback;
    // An empty link label can leave the parser with no mark to inspect.
    let removed = !!(repairs.attachments || repairs.links || source.includes(']('));
    // Even a safe relative href would point at the notebook host instead of the export folder.
    function inert(node: DocumentNode): DocumentNode {
      const marks = node.marks?.filter((mark) => mark.type !== 'link');
      if (marks?.length !== node.marks?.length) removed = true;
      return {
        ...node,
        ...(marks && { marks }),
        ...(node.content && { content: node.content.map(inert) }),
      };
    }
    const doc = inert(body.doc);
    const [first, ...rest] = doc.content ?? [];
    const heading =
      first?.type === 'heading' &&
      first.attrs?.level === 1 &&
      first.content?.length === 1 &&
      first.content[0]?.type === 'text' &&
      !first.content[0].marks?.length
        ? first.content[0].text?.trim()
        : undefined;
    if (existingTitle === undefined && heading && heading.length <= 512 && rest.length) {
      const formatted = normalizeDocument({ ...body, doc: { ...doc, content: rest } });
      if (documentText(formatted).trim()) return { literal, formatted, title: heading, removed };
    }
    return { ...fallback, formatted: normalizeDocument({ ...body, doc }), removed };
  } catch {
    return fallback;
  }
}
