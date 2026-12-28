import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import { parseDocument, type DocumentNode } from '@rezics/document';
import * as v from 'valibot';
import { memoPortableBytes, memoPortableLimit, memoPortableVersion } from '../memo-portable-format';
import { admitMemoBody, hasMemoSpoiler } from '../memo-import-text';
import { knowledgeIdPattern } from '../public-address';
import { cellLimit } from './csv';
import { distinct } from './records';

const stamp = v.pipe(
  v.string(),
  v.maxLength(40),
  v.regex(/^(?!0000)\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/),
  v.check(
    (value) => Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value.slice(0, 19)),
  ),
);
const uuid = v.pipe(v.string(), v.regex(knowledgeIdPattern));
const entry = v.strictObject({
  memoId: uuid,
  versionId: uuid,
  revisionId: uuid,
  originalCapturedAt: v.optional(stamp),
  createdAt: stamp,
  savedAt: stamp,
  pinned: v.boolean(),
  tags: v.pipe(v.array(v.pipe(v.string(), v.maxLength(96))), v.maxLength(12)),
  body: v.unknown(),
});

type Issue = 'invalid' | 'unsupported' | 'structure' | 'repeated' | 'empty' | 'limit';
export type Survey = {
  number: number;
  heading: string;
  captured: string;
  saved: string;
  labels: string[];
  values: string[];
};
export type Candidate = Survey | { number: number; issue: Issue };
export type MemoFile = { name: string; candidates: Candidate[] };

// The heading from templateBody is local writing. Validate the calendar digits
// without converting the observation to this computer's timezone.
function observation(node: DocumentNode) {
  if (node.type !== 'heading' || node.attrs?.level !== 2 || node.content?.length !== 1) return;
  const run = node.content[0]!;
  if (run.type !== 'text' || run.marks?.length) return;
  const text = run.text ?? '';
  if (!/^(?!0000)\d{4}-\d\d-\d\d · \d\d:\d\d$/.test(text)) return;
  const iso = text.replace(' · ', 'T') + ':00.000Z';
  return Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString() === iso ? text : undefined;
}

// Recognize the complete emitted layout. Never scan answer text for more labels.
function answer(node: DocumentNode) {
  if (node.type !== 'paragraph' || !node.content?.length) return;
  const [prompt, ...rest] = node.content;
  if (prompt?.type !== 'text' || prompt.marks?.length !== 1 || prompt.marks[0]?.type !== 'bold') return;
  const match = /^([\p{L}][\p{L}\p{M}\p{N} ()（）°%+’'.,，、?？–-]{0,79}):$/u.exec(prompt.text ?? '');
  if (!match || match[1] !== match[1]!.trim() || /^(?:https?|mailto|tel|data|file|javascript)$/iu.test(match[1]!))
    return;
  if (rest.some((run) => run.type !== 'text' || run.marks?.length)) return;
  const raw = rest.map((run) => run.text).join('');
  if (/[\r\n\p{Cs}]/u.test(raw)) return;
  const value = raw.startsWith(' ') ? raw.slice(1) : raw;
  return { label: match[1]!, value: !value.trim() || value.trim() === '___' ? '' : value };
}

export async function readMemoSheet(file: File): Promise<MemoFile> {
  if (
    file.size > memoPortableBytes ||
    !/\.json$/i.test(file.name) ||
    file.name.length > 512 ||
    /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(file.name)
  )
    throw new Error('Expected memo JSON');
  const input = parseCatalogueJson(new Uint8Array(await file.arrayBuffer()), memoPortableBytes);
  const { memos } = v.parse(
    v.strictObject({
      version: v.literal(memoPortableVersion),
      memos: v.custom<unknown[]>(
        (value) => Array.isArray(value) && value.length > 0 && value.length <= memoPortableLimit,
      ),
    }),
    input,
    { abortEarly: true },
  );
  const entries = memos.map((raw) => {
    const parsed = v.safeParse(entry, raw, { abortEarly: true });
    return parsed.success ? parsed.output : undefined;
  });
  let bytes = 0;
  const candidates = entries.map((item, index): Candidate => {
    const number = index + 1;
    // A native export has one saved head per memo. File order cannot resolve conflicting revisions.
    if (!item || entries.some((other, i) => i !== index && other?.memoId === item.memoId))
      return { number, issue: 'invalid' };
    try {
      const body = parseDocument(item.body);
      const admitted = admitMemoBody(body, bytes);
      bytes += admitted.byteLength;
      if (hasMemoSpoiler(body.doc)) return { number, issue: 'unsupported' };
      const blocks = body.doc.content ?? [];
      if (admitted.text.length > 64_000 || blocks.length > 33) return { number, issue: 'limit' };
      if (
        body.doc.attrs?.conceal ||
        blocks.some((node) => node.attrs?.conceal || node.content?.some((child) => child.attrs?.conceal))
      )
        return { number, issue: 'unsupported' };
      const heading = blocks[0] && observation(blocks[0]);
      if (!heading || blocks.length < 2) return { number, issue: 'structure' };
      const labels: string[] = [];
      const values: string[] = [];
      for (const node of blocks.slice(1)) {
        const pair = answer(node);
        if (!pair) return { number, issue: 'structure' };
        if (pair.value.length > cellLimit) return { number, issue: 'limit' };
        labels.push(pair.label);
        values.push(pair.value);
      }
      if (!distinct(labels)) return { number, issue: 'repeated' };
      if (!values.some(Boolean)) return { number, issue: 'empty' };
      return {
        number,
        heading,
        labels,
        values,
        captured: item.originalCapturedAt ?? item.createdAt,
        saved: item.savedAt,
      };
    } catch {
      return { number, issue: 'invalid' };
    }
  });
  return { name: file.name, candidates };
}
