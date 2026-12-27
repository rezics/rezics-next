import { documentVersion, normalizeDocument, withDocumentIds, type DocumentNode } from '@rezics/document';
import { day } from './memo-days';
import { savedMemoText } from './memo-selection';
import type { MemoDetail, MemoReceipt } from './memo';

export type Prompt = { label: string; blank: boolean };
export type Template = {
  fields: Prompt[];
  tags: string[];
  source?: MemoReceipt & { savedAt: string };
  filename?: string;
};

// A reviewed label can cross the boundary. Never keep the answer or expand markup in either input.
function prompts(text: string, file: boolean): Prompt[] | undefined {
  if (text.length > 64_000) return;
  const fields: Prompt[] = [];
  for (const line of text.split(/\r\n?|\n/u)) {
    if (!line.trim()) continue;
    const end = line.search(/[:：]/u);
    const label = end > 0 ? line.slice(0, end).trim() : '';
    const rest = line.slice(end + 1).trim();
    const blank = !rest || rest === '___';
    if (
      !/^[\p{L}][\p{L}\p{M}\p{N} ()（）°%+’'.,，、?？–-]{0,79}$/u.test(label) ||
      /^(?:https?|mailto|tel|data|file|javascript)$/iu.test(label) ||
      rest.startsWith('//')
    ) {
      if (file) return;
      continue;
    }
    if ((file && !blank) || fields.length === 32) return;
    fields.push({ label, blank });
  }
  return fields.length ? fields : undefined;
}

export function savedTemplate(selected: MemoReceipt, detail: MemoDetail) {
  const checked = savedMemoText(selected, detail);
  if (checked.state !== 'ready') return checked.state;
  const fields = prompts(checked.text, false);
  if (!fields) return 'empty';
  const { memoId, versionId, revisionId, savedAt, tags } = detail;
  return { fields, tags, source: { memoId, versionId, revisionId, savedAt } };
}

export async function readTemplateFile(file: File): Promise<Template | undefined> {
  if (!/\.txt$/iu.test(file.name) || file.size > 16_384) return;
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  if (/[^\S \r\n]|[\p{Cf}\p{Cs}]/u.test(text)) return;
  const fields = prompts(text, true);
  if (fields) return { fields, tags: [], filename: file.name };
}

export function templateFile(fields: Prompt[]) {
  return fields.map(({ label }) => label + ': ___\n').join('');
}

export function localStamp(now = new Date()) {
  return day(now.toISOString()) + 'T' + now.toTimeString().slice(0, 5);
}

export function templateHeading(stamp: string) {
  // A local label is writing, never a capture instant. Reject normalized dates and skipped clock times.
  if (!/^(?!0000)\d{4}-\d\d-\d\dT\d\d:\d\d$/u.test(stamp)) return;
  const date = new Date(stamp);
  if (Number.isFinite(date.getTime()) && localStamp(date) === stamp) return stamp.replace('T', ' · ');
}

export function templateBody(heading: string, fields: Prompt[]) {
  const content: DocumentNode[] = [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: heading }] },
    ...fields.map(({ label }) => ({
      type: 'paragraph',
      content: [
        { type: 'text', text: label + ':', marks: [{ type: 'bold' }] },
        { type: 'text', text: ' ___' },
      ],
    })),
  ];
  return normalizeDocument({
    version: documentVersion,
    profile: 'text',
    doc: withDocumentIds({ type: 'doc', content }),
  });
}
