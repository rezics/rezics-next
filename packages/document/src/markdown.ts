// SPDX-License-Identifier: Apache-2.0
import MarkdownIt from 'markdown-it';
import { Schema } from 'prosemirror-model';
import { defaultMarkdownParser, MarkdownParser } from 'prosemirror-markdown';
import { withDocumentIds } from './input.ts';
import {
  documentVersion,
  normalizeDocument,
  type DocumentMark,
  type DocumentNode,
  type DocumentProfile,
  type DocumentSnapshot,
  type JsonValue,
} from './snapshot.ts';

const nodeNames: Record<string, string> = {
  bullet_list: 'bulletList',
  ordered_list: 'orderedList',
  list_item: 'listItem',
  code_block: 'codeBlock',
  horizontal_rule: 'horizontalRule',
  hard_break: 'hardBreak',
};
const markNames: Record<string, string> = { strong: 'bold', em: 'italic' };

interface FootnoteReferenceTokenMetadata {
  label: string;
}

function commonMark() {
  const tokenizer = new MarkdownIt('commonmark', { html: false });
  // Obtain the built-in rule through the public parser API; package internals are not exported by markdown-it 15.
  const quoteRules = new MarkdownIt.ParserBlock().ruler;
  quoteRules.enableOnly('blockquote');
  const blockquote = quoteRules.getRules('')[0]!;
  // Reddit's existing >!spoiler!< spelling starts like a CommonMark blockquote.
  tokenizer.block.ruler.at(
    'blockquote',
    (state, start, end, silent) => {
      const position = (state.bMarks[start] ?? 0) + (state.tShift[start] ?? 0);
      if (
        state.src.startsWith('>!', position) &&
        state.src.slice(position, state.eMarks[start] ?? position).includes('!<')
      )
        return false;
      return blockquote(state, start, end, silent);
    },
    { alt: ['paragraph', 'reference', 'blockquote', 'list'] },
  );
  tokenizer.inline.ruler.before('text', 'rezics_footnote_reference', (state, silent) => {
    const match = /^\[\^([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})\]/.exec(state.src.slice(state.pos, state.posMax));
    if (!match) return false;
    if (!silent) {
      const token = state.push('footnote_reference', '', 0);
      token.meta = { label: match[1]! } satisfies FootnoteReferenceTokenMetadata;
    }
    state.pos += match[0].length;
    return true;
  });
  tokenizer.inline.ruler.before('text', 'rezics_spoiler', (state, silent) => {
    if (!state.src.startsWith('>!', state.pos)) return false;
    const close = state.src.indexOf('!<', state.pos + 2);
    if (close < 0 || close + 2 > state.posMax || state.src.slice(state.pos, close).includes('\n')) return false;
    if (!silent) {
      state.push('spoiler_open', 'span', 1);
      const inner: typeof state.tokens = [];
      state.md.inline.parse(state.src.slice(state.pos + 2, close), state.md, state.env, inner);
      for (const token of inner) {
        const next = state.push(token.type, token.tag, token.nesting);
        next.content = token.content;
        next.attrs = token.attrs;
        next.children = token.children;
        next.markup = token.markup;
        next.info = token.info;
        next.meta = token.meta;
      }
      state.push('spoiler_close', 'span', -1);
    }
    state.pos = close + 2;
    return true;
  });

  return tokenizer;
}

const importSchema = new Schema({
  nodes: defaultMarkdownParser.schema.spec.nodes.addToEnd('footnoteReference', {
    inline: true,
    group: 'inline',
    atom: true,
    attrs: { label: {} },
    toDOM: (node) => ['sup', { 'data-footnote-reference': node.attrs.label }, node.attrs.label],
  }),
  marks: defaultMarkdownParser.schema.spec.marks.addToEnd('spoiler', {
    toDOM: () => ['span', { 'data-spoiler': 'true' }, 0],
  }),
});
const markdownParser = new MarkdownParser(
  importSchema,
  commonMark() as unknown as ConstructorParameters<typeof MarkdownParser>[1],
  {
    ...defaultMarkdownParser.tokens,
    footnote_reference: {
      node: 'footnoteReference',
      getAttrs: (token) => {
        const label = token.meta?.label;
        if (typeof label !== 'string') throw new Error('Footnote reference token has no label');
        return { label };
      },
    },
    spoiler: { mark: 'spoiler' },
  },
);

// Only this parser carries source evidence across inline decoding. An escaped or
// entity-encoded bracket can look identical to a task in the rendered paragraph.
const taskParser = new MarkdownParser(
  new Schema({
    nodes: importSchema.spec.nodes.update('list_item', {
      ...importSchema.spec.nodes.get('list_item')!,
      attrs: { marker: { default: null } },
    }),
    marks: importSchema.spec.marks,
  }),
  markdownParser.tokenizer,
  {
    ...markdownParser.tokens,
    // The document schema requires a positive start. Do not silently turn zero into one.
    ordered_list: {
      block: 'ordered_list',
      getAttrs: (token) => ({ order: Number(token.attrGet('start') ?? 1) }),
    },
    list_item: {
      block: 'list_item',
      getAttrs: (_, tokens, index) => {
        const inline = tokens[index + 2];
        if (tokens[index + 1]?.type !== 'paragraph_open' || inline?.type !== 'inline') return null;
        const marker = /^\[[ xX\t]\](?=[ \t\n])/u.exec(inline.content)?.[0];
        return marker ? { marker } : null;
      },
    },
  },
);

type TaskCounts = { total: number; checked: number; orderedMarkers: number };

/** Opt in to editable bullet tasks. A numbered item keeps its number and literal marker. */
export function fromMarkdownWithTasks(markdown: string, profile: DocumentProfile = 'blocks') {
  const counts = { total: 0, checked: 0, orderedMarkers: 0 };
  const body = parseMarkdown(markdown, profile, taskParser, counts);
  return { body, ...counts };
}

// Split only between runs of different item kinds. Nested lists have already
// been converted and stay under their own paragraph, including ordinary items.
function taskLists(source: DocumentNode, list: DocumentNode, counts: TaskCounts): DocumentNode[] {
  const runs: DocumentNode[] = [];
  for (const [index, item] of list.content!.entries()) {
    const marker = source.content![index]!.attrs?.marker;
    const paragraph = item.content?.[0];
    const first = paragraph?.content?.[0];
    if (
      typeof marker === 'string' &&
      paragraph?.type === 'paragraph' &&
      first?.type === 'text' &&
      !first.marks?.length &&
      first.text?.startsWith(marker) &&
      /[ \t\n]/u.test(first.text.charAt(marker.length))
    ) {
      if (list.type === 'orderedList') counts.orderedMarkers++;
      else {
        const checked = /[xX]/u.test(marker);
        counts.total++;
        if (checked) counts.checked++;
        item.type = 'taskItem';
        item.attrs = { checked };
        const rest = first.text.slice(marker.length + 1);
        if (rest) first.text = rest;
        else paragraph.content!.shift();
      }
    }
    if (list.type === 'orderedList') continue;
    const type = item.type === 'taskItem' ? 'taskList' : 'bulletList';
    const run = runs.at(-1);
    if (run?.type === type) run.content!.push(item);
    else runs.push({ type, content: [item] });
  }
  return list.type === 'orderedList' ? [list] : runs;
}

// Provider replies use pipe tables and TeX delimiters. Keep those extensions
// local to conversation imports. Math remains readable text in every profile.
const transcript = commonMark().enable('table');
const missingClosers = new WeakMap<object, Set<string>>();
transcript.inline.ruler.before('escape', 'tex', (state, silent) => {
  const start = state.pos;
  const opening = ['\\(', '\\[', '$$'].find((value) => state.src.startsWith(value, start));
  if (!opening) return false;
  const closing = opening === '\\(' ? '\\)' : opening === '\\[' ? '\\]' : '$$';
  if (missingClosers.get(state)?.has(closing)) return false;
  const end = state.src.indexOf(closing, start + opening.length);
  if (end < 0) {
    const absent = missingClosers.get(state) ?? new Set<string>();
    absent.add(closing);
    missingClosers.set(state, absent);
    return false;
  }
  if (end + closing.length > state.posMax) return false;
  state.pos = end + closing.length;
  if (!silent) state.push('text', '', 0).content = state.src.slice(start, state.pos);
  return true;
});
const transcriptParser = new MarkdownParser(
  new Schema({
    nodes: importSchema.spec.nodes.append({
      table: { group: 'block', content: 'tableRow+' },
      tableRow: { content: '(tableHeader | tableCell)+' },
      tableHeader: { content: 'inline*' },
      tableCell: { content: 'inline*' },
    }),
    marks: importSchema.spec.marks,
  }),
  transcript as unknown as ConstructorParameters<typeof MarkdownParser>[1],
  {
    ...markdownParser.tokens,
    table: { block: 'table' },
    thead: { ignore: true },
    tbody: { ignore: true },
    tr: { block: 'tableRow' },
    th: { block: 'tableHeader' },
    td: { block: 'tableCell' },
  },
);

export function fromConversationMarkdown(markdown: string) {
  return parseMarkdown(markdown, 'blocks', transcriptParser);
}

interface FootnoteDefinitionSource {
  label: string;
  body: string;
}

/** Remove top-level Markdown footnote definitions while retaining their source order and bodies. */
function extractFootnoteDefinitions(markdown: string): { body: string; definitions: FootnoteDefinitionSource[] } {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const body: string[] = [];
  const definitions: FootnoteDefinitionSource[] = [];
  let fence: { character: string; length: number } | null = null;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    const openingFence = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      body.push(line);
      const closing = new RegExp(`^ {0,3}${fence.character}{${fence.length},}[ \\t]*$`);
      if (closing.test(line)) fence = null;
      continue;
    }
    if (openingFence) {
      const marker = openingFence[1]!;
      fence = { character: marker[0]!, length: marker.length };
      body.push(line);
      continue;
    }

    const match = /^ {0,3}\[\^([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})\]:[ \t]*(.*)$/.exec(line);
    if (!match) {
      body.push(line);
      continue;
    }

    const continuation = [match[2]!];
    let next = index + 1;
    while (next < lines.length) {
      const candidate = lines[next]!;
      if (/^ {4}/.test(candidate)) {
        continuation.push(candidate.slice(4));
        next++;
        continue;
      }
      if (!candidate.trim() && /^ {4}/.test(lines[next + 1] ?? '')) {
        continuation.push('');
        next++;
        continue;
      }
      break;
    }
    definitions.push({ label: match[1]!, body: continuation.join('\n') });
    body.push('');
    index = next - 1;
  }
  return { body: body.join('\n'), definitions };
}

/** CommonMark import uses the maintained ProseMirror parser. HTML remains literal text. */
export function fromMarkdown(markdown: string, profile: DocumentProfile = 'blocks'): DocumentSnapshot {
  return parseMarkdown(markdown, profile, markdownParser);
}

function parseMarkdown(
  markdown: string,
  profile: DocumentProfile,
  parser: MarkdownParser,
  tasks?: TaskCounts,
): DocumentSnapshot {
  const extracted = extractFootnoteDefinitions(markdown);
  const source = parser.parse(extracted.body).toJSON() as DocumentNode;
  const marks = (items: DocumentMark[] | undefined): DocumentMark[] | undefined =>
    items?.map((mark) => ({
      ...mark,
      type: markNames[mark.type] ?? mark.type,
    }));
  const convert = (node: DocumentNode): DocumentNode[] => {
    const type = nodeNames[node.type] ?? node.type;
    let attrs: Record<string, JsonValue> | undefined;
    if (type === 'orderedList') attrs = { start: node.attrs?.order ?? 1 };
    if (type === 'heading') attrs = { level: node.attrs?.level ?? 1 };
    if (type === 'codeBlock') attrs = { language: node.attrs?.params || null };
    if (type === 'footnoteReference') attrs = { label: node.attrs?.label ?? '' };
    if (type === 'image')
      attrs = {
        src: node.attrs?.src ?? '',
        alt: node.attrs?.alt ?? null,
        title: node.attrs?.title ?? null,
      };
    const convertedMarks = marks(node.marks);
    const translated: DocumentNode = {
      type,
      ...(attrs ? { attrs } : {}),
      ...(node.text !== undefined ? { text: node.text } : {}),
      ...(convertedMarks ? { marks: convertedMarks } : {}),
    };
    const children = node.content?.flatMap(convert);
    if (children) translated.content = children;
    if (tasks && (type === 'bulletList' || type === 'orderedList')) return taskLists(node, translated, tasks);
    if (type === 'tableHeader' || type === 'tableCell')
      translated.content = [{ type: 'paragraph', content: children ?? [] }];
    // CommonMark images are inline; the Blocks profile gives each media object a stable block identity.
    if ((type === 'paragraph' || type === 'heading') && children?.some((child) => child.type === 'image')) {
      const result: DocumentNode[] = [];
      let chunk: DocumentNode[] = [];
      const flush = () => {
        if (chunk.length) result.push({ ...translated, content: chunk });
        chunk = [];
      };
      for (const child of children) {
        if (child.type === 'image') {
          flush();
          result.push(child);
        } else chunk.push(child);
      }
      flush();
      return result;
    }
    if (type === 'listItem' && translated.content?.[0]?.type !== 'paragraph') {
      translated.content = [{ type: 'paragraph' }, ...(translated.content ?? [])];
    }
    return [translated];
  };

  const root = convert(source)[0]!;
  const content = [...(root.content ?? [])];
  for (const definition of extracted.definitions) {
    const parsedBody = parser.parse(definition.body).toJSON() as DocumentNode;
    const body = parsedBody.content?.flatMap(convert) ?? [];
    content.push({
      type: 'footnoteDefinition',
      attrs: { label: definition.label },
      content: body.length ? body : [{ type: 'paragraph' }],
    });
  }
  const doc = withDocumentIds({ type: 'doc', content });
  return normalizeDocument({ version: documentVersion, profile, doc });
}
