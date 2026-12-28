// SPDX-License-Identifier: Apache-2.0
import { mapDefinition } from './subject-maps.ts';
import { atlasDefinition, isAtlasReference } from './atlas-reference.ts';
import { boardDefinition, subjectDefinition, subjectExtension, previewUploads } from './subject-boards.ts';
import canonicalize from 'canonicalize';
import { Fragment, type Node as ProseMirrorNode } from 'prosemirror-model';
import { TableMap } from 'prosemirror-tables';
import {
  identifiableNodeNames,
  schemaForProfile,
  topLevelNodeNames,
  validDocumentAttributes,
  wireNodeChecker,
} from './schema.ts';
import { blockTablesFitBudget } from './table-map-budget.ts';
import {
  documentVersion,
  type DocumentNode,
  type DocumentParagraph,
  type DocumentProfile,
  type DocumentSnapshot,
} from './types.ts';

export * from './types.ts';
export {
  blocksDocumentSchema,
  blocksNodeNames,
  documentSchema,
  identifiableNodeNames,
  markAttributes,
  nodeAttributes,
  schemaForProfile,
  textDocumentSchema,
  textNodeNames,
  topLevelNodeNames,
  wireNodeChecker,
} from './schema.ts';
export * from './published-schema.ts';
export { DOCUMENT_TABLE_MAP_CELL_BUDGET } from './table-map-budget.ts';

/** Reject data that JSON would silently omit or coerce before entering a snapshot. */
function isJson(value: unknown, ancestors = new Set<object>()): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || ancestors.has(value)) return false;
  if (
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  )
    return false;
  if (Object.getOwnPropertySymbols(value).length) return false;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (
    Object.entries(descriptors).some(
      ([key, descriptor]) =>
        !(Array.isArray(value) && key === 'length') && (!descriptor.enumerable || !('value' in descriptor)),
    )
  )
    return false;
  if (Array.isArray(value) && Object.keys(value).length !== value.length) return false;
  ancestors.add(value);
  const valid = Array.isArray(value)
    ? Array.from({ length: value.length }, (_, i) => Object.hasOwn(value, i) && isJson(value[i], ancestors)).every(
        Boolean,
      )
    : Object.values(value).every((item) => isJson(item, ancestors));
  ancestors.delete(value);
  return valid;
}

/*
 * Editing produces a new snapshot on every keystroke, so validation, normalization and
 * serialization work block by block: the profile schemas constrain nothing across top-level
 * blocks except unique identities and the document's content expression, which are checked over
 * the whole sequence. Normalized output is deeply frozen, so a block or snapshot this module has
 * produced can be recognized by identity and never needs checking again. Unchanged blocks keep
 * their identity between keystrokes, which keeps the work proportional to the edit rather than
 * to the document.
 */
interface CheckedBlock {
  ids: readonly string[];
  node: ProseMirrorNode;
}

const normalizedBlocks: Record<DocumentProfile, WeakMap<object, CheckedBlock>> = {
  text: new WeakMap(),
  blocks: new WeakMap(),
};
const normalizedSnapshots = new WeakSet<object>();
const wireChecks = { text: wireNodeChecker('text'), blocks: wireNodeChecker('blocks') };
const topLevel = { text: topLevelNodeNames('text'), blocks: topLevelNodeNames('blocks') };

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const item of Object.values(value)) deepFreeze(item);
  }
  return value;
}

/** A plain object or array carrying only enumerable data properties, as JSON would round-trip it. */
function plainContainer(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null && !Array.isArray(value)) return false;
  if (Object.getOwnPropertySymbols(value).length) return false;
  return Object.entries(Object.getOwnPropertyDescriptors(value)).every(
    ([key, descriptor]) =>
      (Array.isArray(value) && key === 'length') || (descriptor.enumerable && 'value' in descriptor),
  );
}

function blockIds(block: DocumentNode): string[] | null {
  const ids: string[] = [];
  const visit = (node: DocumentNode): boolean => {
    if (
      node.attrs?.definition === atlasDefinition &&
      node.attrs.version === '1' &&
      (node.type !== 'extensionBlock' || !isAtlasReference(node.attrs.payload))
    )
      return false;
    if (
      (node.attrs?.definition === mapDefinition ||
        node.attrs?.definition === boardDefinition ||
        node.attrs?.definition === subjectDefinition) &&
      node.attrs.version === '1' &&
      !subjectExtension(node)
    )
      return false;
    if (identifiableNodeNames.has(node.type)) {
      const id = node.attrs?.id;
      if (typeof id !== 'string' || !id) return false;
      ids.push(id);
    }
    return (node.content ?? []).every(visit);
  };
  return visit(block) ? ids : null;
}

/** One top-level block, validated as the only block of a snapshot. */
function checkBlock(profile: DocumentProfile, block: unknown): CheckedBlock | null {
  if (typeof block === 'object' && block !== null) {
    const known = normalizedBlocks[profile].get(block);
    if (known) return known;
  }
  if (!isJson(block) || !wireChecks[profile](block)) return null;
  if (!topLevel[profile].has((block as DocumentNode).type)) return null;
  if (profile === 'blocks' && !blockTablesFitBudget(block as DocumentNode)) return null;
  const ids = blockIds(block as DocumentNode);
  if (!ids) return null;
  const node = schemaForProfile(profile).nodeFromJSON(block);
  node.check();
  let validTables = true;
  const tables = (child: ProseMirrorNode) => {
    if (child.type.name === 'table') {
      const map = TableMap.get(child);
      if (map.width < 1 || map.height < 1 || map.problems?.length) validTables = false;
    }
  };
  tables(node);
  node.descendants(tables);
  return validTables ? { ids, node } : null;
}

/** Footnote labels link one top-level definition to any number of ordinary inline references. */
function validFootnoteLinks(content: readonly DocumentNode[]): boolean {
  const definitions = new Set<string>();
  const references: string[] = [];
  const visit = (node: DocumentNode, topLevel: boolean, insideDefinition: boolean): boolean => {
    if (node.type === 'footnoteDefinition') {
      const label = node.attrs?.label;
      if (!topLevel || typeof label !== 'string' || definitions.has(label)) return false;
      definitions.add(label);
      insideDefinition = true;
    }
    if (node.type === 'footnoteReference') {
      const label = node.attrs?.label;
      if (insideDefinition || typeof label !== 'string') return false;
      references.push(label);
    }
    return (node.content ?? []).every((child) => visit(child, false, insideDefinition));
  };
  if (!content.every((node) => visit(node, true, false))) return false;
  return references.every((label) => definitions.has(label));
}

/** The checked blocks of a snapshot, or null when it is not a valid snapshot. */
function checkBlocks(value: unknown): CheckedBlock[] | null {
  if (!plainContainer(value)) return null;
  const { version, profile, doc, ...rest } = value;
  if (Object.keys(rest).length || version !== documentVersion) return null;
  if (profile !== 'text' && profile !== 'blocks') return null;
  if (!plainContainer(doc) || doc.type !== 'doc') return null;
  const { type: _type, attrs, content, ...docRest } = doc;
  if (Object.hasOwn(doc, 'attrs') && (!plainContainer(attrs) || !validDocumentAttributes(attrs))) return null;
  if (Object.keys(docRest).length || !Array.isArray(content) || !plainContainer(content)) return null;
  if (Object.keys(content).length !== content.length || !content.length) return null;
  const checked: CheckedBlock[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < content.length; index++) {
    if (!Object.hasOwn(content, index)) return null;
    const block = checkBlock(profile, content[index]);
    if (!block) return null;
    for (const id of block.ids) {
      if (seen.has(id)) return null;
      seen.add(id);
    }
    checked.push(block);
  }
  if (!validFootnoteLinks(content as DocumentNode[])) return null;
  const schema = schemaForProfile(profile);
  return schema.topNodeType.validContent(Fragment.fromArray(checked.map((block) => block.node))) ? checked : null;
}

export function checkDocument(value: unknown): value is DocumentSnapshot {
  if (typeof value === 'object' && value !== null && normalizedSnapshots.has(value)) return true;
  try {
    return checkBlocks(value) !== null;
  } catch {
    return false;
  }
}

/** Validate without stripping attributes, coercing values or changing extension payloads. */
export function parseDocument(value: unknown): DocumentSnapshot {
  if (!checkDocument(value)) throw new TypeError('Invalid rezics-document-v1 snapshot');
  return value;
}

function concealedForPreview(node: DocumentNode): boolean {
  return node.attrs?.conceal === true || !!node.marks?.some((mark) => mark.type === 'spoiler');
}

/** First occurrence of each image in document order, including only visible branches unless spoilers are revealed. */
export function documentPhotoAlts(doc: DocumentNode, revealSpoilers: boolean): Map<string, string> {
  const photos = new Map<string, string>();
  const pending = [doc];
  while (pending.length) {
    const node = pending.pop()!;
    if (!revealSpoilers && concealedForPreview(node)) continue;
    for (const media of previewUploads(node)) {
      if (photos.has(media)) continue;
      const alt = node.attrs?.definition === mapDefinition ? node.attrs.fallback : '';
      photos.set(media, typeof alt === 'string' ? alt.slice(0, 160) : '');
    }
    const id = node.attrs?.src;
    if (node.type === 'image' && typeof id === 'string' && !photos.has(id)) {
      photos.set(id, typeof node.attrs?.alt === 'string' ? node.attrs.alt.slice(0, 4096) : '');
    }
    if (node.content) for (let index = node.content.length - 1; index >= 0; index--) pending.push(node.content[index]!);
  }
  return photos;
}

/** A post preview only promotes authored images. References in excluded branches still consume attachments. */
export function attachedDocumentPhotoAlts(doc: DocumentNode, mediaIds: readonly string[], revealSpoilers: boolean) {
  const attachments = new Set(mediaIds);
  const remaining = new Set(attachments);
  const photos = new Map<string, string>();
  const pending = [{ node: doc, eligible: true }];
  while (pending.length) {
    const { node, eligible } = pending.pop()!;
    const visible = eligible && node.type !== 'blockquote' && (revealSpoilers || !concealedForPreview(node));
    for (const preview of previewUploads(node)) remaining.delete(preview);
    const id = node.attrs?.src;
    if (typeof id === 'string' && attachments.has(id)) {
      remaining.delete(id);
      const alt = node.attrs?.alt;
      // An explicitly empty alternative marks a decorative image. A missing alternative does not.
      if (visible && node.type === 'image' && alt !== '' && !photos.has(id))
        photos.set(id, typeof alt === 'string' ? alt.slice(0, 4096) : '');
    }
    if (node.content)
      for (let index = node.content.length - 1; index >= 0; index--)
        pending.push({ node: node.content[index]!, eligible: visible });
  }
  for (const id of remaining) photos.set(id, '');
  return photos;
}

/** Editor/import helper. Existing unique IDs survive; duplicate or absent IDs become new units. */
export function withDocumentIds(doc: DocumentNode, generateId: () => string = () => crypto.randomUUID()): DocumentNode {
  const used = new Set<string>();
  const visit = (node: DocumentNode): DocumentNode => {
    let attrs = node.attrs;
    if (identifiableNodeNames.has(node.type)) {
      let id = attrs?.id;
      if (typeof id !== 'string' || !id || used.has(id)) {
        id = generateId();
        if (!id || used.has(id)) throw new TypeError('Document ID generator must return a new nonempty ID');
      }
      used.add(id);
      attrs = { ...attrs, id };
    }
    return {
      ...node,
      ...(attrs ? { attrs } : {}),
      ...(node.content ? { content: node.content.map(visit) } : {}),
    };
  };
  return visit(doc);
}

/**
 * Apply ProseMirror's defaults, mark ordering and adjacent-text merging to validated JSON. The
 * result is deeply frozen; blocks that were already normalized are reused as they are.
 */
export function normalizeDocument(snapshot: DocumentSnapshot): DocumentSnapshot {
  if (normalizedSnapshots.has(snapshot)) return snapshot;
  let checked: CheckedBlock[] | null;
  try {
    checked = checkBlocks(snapshot);
  } catch {
    checked = null;
  }
  if (!checked) throw new TypeError('Invalid rezics-document-v1 snapshot');
  const known = normalizedBlocks[snapshot.profile];
  const content = snapshot.doc.content!.map((block, index) => {
    if (known.has(block)) return block;
    const normalized = deepFreeze(checked[index]!.node.toJSON() as DocumentNode);
    known.set(normalized, checked[index]!);
    return normalized;
  });
  const result: DocumentSnapshot = Object.freeze({
    version: documentVersion,
    profile: snapshot.profile,
    doc: Object.freeze({
      type: 'doc',
      ...(snapshot.doc.attrs?.lang == null ? {} : { attrs: Object.freeze({ lang: snapshot.doc.attrs.lang }) }),
      content: Object.freeze(content) as DocumentNode[],
    }),
  });
  normalizedSnapshots.add(result);
  return result;
}

/** Each line becomes a paragraph; a trailing newline remains a final empty paragraph. */
export function fromPlainText(
  text: string,
  profile: DocumentProfile = 'text',
  generateId?: () => string,
): DocumentSnapshot {
  const content: DocumentNode[] = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => ({
      type: 'paragraph',
      ...(line ? { content: [{ type: 'text', text: line }] } : {}),
    }));
  return normalizeDocument({
    version: documentVersion,
    profile,
    doc: withDocumentIds({ type: 'doc', content }, generateId),
  });
}

/** Base text excludes ruby annotations; hard breaks and opaque fallbacks remain visible. */
function inlineText(node: DocumentNode, mentionText?: (accountId: string) => string, revealSpoilers = true): string {
  if (!revealSpoilers && concealedForPreview(node)) return ' ';
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'mention') {
    const accountId = node.attrs?.accountId;
    if (typeof accountId !== 'string') throw new TypeError('Invalid mention account ID');
    return mentionText ? mentionText(accountId) : '@';
  }
  if (node.type === 'footnoteReference') return `[^${String(node.attrs?.label ?? '')}]`;
  if (node.type === 'extensionInline' || node.type === 'extensionBlock') return String(node.attrs?.fallback ?? '');
  if (node.type === 'image') return String(node.attrs?.alt ?? '');
  if (node.type === 'media') return String(node.attrs?.caption ?? '');
  return (node.content ?? []).map((child) => inlineText(child, mentionText, revealSpoilers)).join('');
}

const blockParagraphs = new WeakMap<object, readonly DocumentParagraph[]>();

function paragraphsOf(
  block: DocumentNode,
  mentionText?: (accountId: string) => string,
  revealSpoilers = true,
): readonly DocumentParagraph[] {
  const cacheable = revealSpoilers && !mentionText;
  const cached = cacheable ? blockParagraphs.get(block) : undefined;
  if (cached) return cached;
  const units: DocumentParagraph[] = [];
  const visit = (node: DocumentNode): void => {
    if (!revealSpoilers && concealedForPreview(node)) return;
    if (['paragraph', 'heading', 'codeBlock', 'image', 'media', 'extensionBlock'].includes(node.type)) {
      units.push({ id: String(node.attrs?.id), text: inlineText(node, mentionText, revealSpoilers) });
      return;
    }
    for (const child of node.content ?? []) visit(child);
  };
  visit(block);
  if (Object.isFrozen(block) && cacheable) blockParagraphs.set(block, units);
  return units;
}

/** Ordered leaf text units for reading, indexing and revision-bound paragraph locators. */
export function documentParagraphs(
  snapshot: DocumentSnapshot,
  mentionText?: (accountId: string) => string,
): DocumentParagraph[] {
  parseDocument(snapshot);
  return (snapshot.doc.content ?? []).flatMap((block) => paragraphsOf(block, mentionText).map((unit) => ({ ...unit })));
}

export function documentText(snapshot: DocumentSnapshot, mentionText?: (accountId: string) => string): string {
  return documentParagraphs(snapshot, mentionText)
    .map((unit) => unit.text)
    .join('\n');
}

/** Count real task items, including children of checked parents. Text and attributes cannot create tasks. */
export function documentChecklist(doc: DocumentNode) {
  let total = 0;
  let open = 0;
  function visit(node: DocumentNode) {
    if (node.type === 'taskItem') {
      total++;
      if (node.attrs?.checked !== true) open++;
    }
    node.content?.forEach(visit);
  }
  visit(doc);
  return { total, open };
}

export function normalizeReplyText(text: string) {
  return text.normalize('NFKC').replace(/\s+/gu, ' ').trim();
}

/** Match a single visible run against a normalized, lowercased phrase. */
export function visibleTextExcerpt(run: string, query: string) {
  const visible = normalizeReplyText(run);
  const folded = visible.toLowerCase();
  const start = folded.indexOf(query);
  if (start < 0) return;
  // Keep the visible case unless lowercasing expanded a character and moved the match.
  const source = folded.length === visible.length ? visible : folded;
  const left = Math.max(0, start - 28);
  const right = Math.min(source.length, start + query.length + 72);
  const text = source.slice(left, right).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/gu, '');
  return (left ? '…' : '') + text + (right < source.length ? '…' : '');
}

/** Authored text runs for matching. Spoilers, atomic inline nodes and block edges break a run. */
export function documentTextOutsideSpoilers(snapshot: DocumentSnapshot): string[] {
  const runs: string[] = [];
  let parts: string[] = [];

  const endRun = () => {
    if (parts.length === 0) return;
    runs.push(parts.join(''));
    parts = [];
  };

  const visit = (node: DocumentNode) => {
    if (node.marks?.some((mark) => mark.type === 'spoiler')) {
      endRun();
      return;
    }
    if (node.type === 'text') {
      if (node.text) parts.push(node.text);
      return;
    }
    endRun();
    for (const child of node.content ?? []) visit(child);
    endRun();
  };

  visit(snapshot.doc);
  return runs;
}

/** Preview the visible paragraphs of one block from a checked snapshot, including its nested blocks. */
export function blockParagraphsWithoutSpoilers(block: DocumentNode): string[] {
  return paragraphsOf(block, undefined, false).map(({ text }) => text);
}

/** Text for discovery that excludes spoiler-marked content and keeps adjacent visible words separate. */
export function documentTextWithoutSpoilers(snapshot: DocumentSnapshot): string {
  parseDocument(snapshot);
  return (snapshot.doc.content ?? []).flatMap(blockParagraphsWithoutSpoilers).join('\n');
}

export type DocumentProseRun = { text: string; spoiler: boolean; subjectId?: string };

/** Authored paragraphs in reading order. A reader must gate spoiler runs and resolve embedded identities. */
export function documentProse(snapshot: DocumentSnapshot, mentionText?: (accountId: string) => string) {
  parseDocument(snapshot);
  const runs: DocumentProseRun[] = [];
  let separator = '';
  function append(source: string, spoiler: boolean, subjectId?: string) {
    const text = source.trim();
    if (separator !== '\n' && /^\s/u.test(source)) separator = ' ';
    if (!text && !subjectId) return;
    const previous = runs.at(-1);
    if (previous && separator) {
      if (previous.subjectId || (previous.spoiler && (!spoiler || separator === '\n')))
        runs.push({ text: separator, spoiler: false });
      else previous.text += separator;
    }
    const last = runs.at(-1);
    if (!subjectId && !last?.subjectId && last?.spoiler === spoiler) last.text += text;
    else runs.push({ text, spoiler, ...(subjectId ? { subjectId } : {}) });
    separator = /\s$/u.test(source) ? ' ' : '';
  }
  function visit(node: DocumentNode, hidden: boolean) {
    const spoiler = hidden || concealedForPreview(node);
    switch (node.type) {
      case 'paragraph':
        separator = '\n';
        break;
      case 'doc':
      case 'bulletList':
      case 'orderedList':
      case 'listItem':
      case 'taskList':
      case 'taskItem':
      case 'ruby':
        break;
      case 'text':
      case 'mention':
        return append(inlineText(node, mentionText), spoiler);
      case 'hardBreak':
        separator = '\n';
        return;
      case 'extensionInline': {
        const preview = subjectExtension(node);
        if (preview && 'subjectId' in preview) return append(preview.label ?? '', spoiler, preview.subjectId);
        if (!separator) separator = ' ';
        return;
      }
      default:
        // Captions, headings, quotations, notes and embedded previews belong to the original document.
        return;
    }
    for (const child of node.content ?? []) visit(child, spoiler);
  }
  visit(snapshot.doc, false);
  return runs;
}

export function hasDocumentContent(snapshot: DocumentSnapshot): boolean {
  parseDocument(snapshot);
  const visit = (node: DocumentNode): boolean =>
    node.type === 'text'
      ? Boolean(node.text?.trim())
      : [
          'image',
          'media',
          'extensionBlock',
          'extensionInline',
          'horizontalRule',
          'table',
          'mention',
          'footnoteReference',
        ].includes(node.type) || (node.content ?? []).some(visit);
  return visit(snapshot.doc);
}

const serializedBlocks = new WeakMap<object, string>();
/** Recently serialized texts, so a draft read back right after it was written is not parsed again. */
const recentTexts = new Map<string, DocumentSnapshot>();

/** RFC 8785 JSON after model normalization. Frozen blocks can reuse their canonical text. */
export function serializeDocument(snapshot: DocumentSnapshot): string {
  const normalized = normalizeDocument(snapshot);
  // A recent canonical read returned this exact frozen snapshot. Reuse the
  // text without retaining another copy or trusting a caller's object.
  if (normalized === snapshot) for (const [text, known] of recentTexts) if (known === normalized) return text;
  const content = normalized.doc.content!.map((block) => {
    const cached = serializedBlocks.get(block);
    if (cached !== undefined) return cached;
    const text = canonicalize(block);
    if (text === undefined) throw new TypeError('Invalid rezics-document-v1 snapshot');
    if (Object.isFrozen(block)) serializedBlocks.set(block, text);
    return text;
  });
  const attributes = normalized.doc.attrs ? `"attrs":${canonicalize(normalized.doc.attrs)},` : '';
  const text = `{"doc":{${attributes}"content":[${content.join(',')}],"type":"doc"},"profile":${canonicalize(normalized.profile)},"version":${canonicalize(normalized.version)}}`;
  recentTexts.delete(text);
  recentTexts.set(text, normalized);
  if (recentTexts.size > 8) recentTexts.delete(recentTexts.keys().next().value!);
  return text;
}

/** Match the entire storage text. A miss gives no evidence about validity. */
export function recentCanonicalDocument(value: string): DocumentSnapshot | undefined {
  return recentTexts.get(value);
}

/** Only exact canonical storage may use a frozen snapshot as its byte witness. */
export function parseCanonicalStoredDocument(value: string): DocumentSnapshot | null {
  const recent = recentTexts.get(value);
  if (recent) return recent;
  try {
    // Normalization performs the schema and cross-block checks. Avoid a
    // separate validation pass over the same newly parsed document.
    const normalized = normalizeDocument(JSON.parse(value));
    return serializeDocument(normalized) === value ? normalized : null;
  } catch {
    return null;
  }
}

/** For application-owned draft storage only. Authored JSON text must remain ordinary text. */
export function parseStoredDocument(value: string): DocumentSnapshot | null {
  const recent = recentTexts.get(value);
  if (recent) return recent;
  try {
    const parsed: unknown = JSON.parse(value);
    return checkDocument(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
