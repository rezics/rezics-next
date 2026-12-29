// SPDX-License-Identifier: Apache-2.0
import { Check } from 'typebox/schema';
import { withDocumentIds } from './input.ts';
import {
  checkDocument,
  identifiableNodeNames,
  normalizeDocument,
  boardDefinition,
  boardItemLimit,
  previewUploads,
  replacePreviewUploads,
  subjectDefinition,
  subjectExtension,
  type SubjectBoard,
  type DocumentMark,
  type DocumentNode,
  type DocumentSnapshot,
} from './snapshot.ts';
import {
  subject,
  subjectPattern,
  subjects,
  templateFieldLimit,
  templateFieldSchema,
  templateKeyPattern,
  text,
  textLimit,
  type TemplateDefinition,
  type TemplateField,
} from './template-schema.ts';

export { templateSchema, type TemplateDefinition, type TemplateField } from './template-schema.ts';

export type TemplateProblem = {
  code: 'size' | 'body' | 'field' | 'duplicate' | 'missing' | 'unused' | 'position' | 'media' | 'link';
  key?: string;
};
const byteLimit = 512 * 1024;
const nodeLimit = 10_000;
const token = new RegExp('\\{\\{(' + templateKeyPattern + ')\\}\\}', 'g');

class Refusal extends TypeError {
  constructor(readonly problem: TemplateProblem) {
    super('Invalid template ' + problem.code + (problem.key ? ' (' + problem.key + ')' : ''));
  }
}
function refuse(code: TemplateProblem['code'], key?: string): never {
  throw new Refusal(key ? { code, key } : { code });
}

/** Bound untrusted JSON before recursive schema checks. Reject cycles, accessors and lossy JSON conversions. */
function budget(input: unknown) {
  let remaining = byteLimit;
  function account(value: unknown, depth: number) {
    if (depth > 96 || --remaining < 0) refuse('size');
    if (typeof value === 'string') {
      remaining -= value.length;
      if (remaining < 0) refuse('size');
      if (!value.isWellFormed() || value.includes('\0')) refuse('body');
      return;
    }
    if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return;
    if (!value || typeof value !== 'object') refuse('body');
    const array = Array.isArray(value);
    const prototype = Object.getPrototypeOf(value);
    if (
      (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) ||
      Object.getOwnPropertySymbols(value).length
    )
      refuse('body');
    const keys = Object.getOwnPropertyNames(value);
    if (array && (keys.length !== value.length + 1 || keys.at(-1) !== 'length')) refuse('body');
    for (const key of keys) {
      if (array && key === 'length') continue;
      if (!array) remaining -= key.length + 3;
      const prop = Object.getOwnPropertyDescriptor(value, key)!;
      if (!prop.enumerable || !('value' in prop)) refuse('body');
      account(prop.value, depth + 1);
    }
  }
  account(input, 0);
  if (new TextEncoder().encode(JSON.stringify(input)).byteLength > byteLimit) refuse('size');
}

function walk(root: DocumentNode, visit: (node: DocumentNode, parent?: string) => void) {
  let count = 0;
  function descend(node: DocumentNode, depth: number, parent?: string) {
    if (++count > nodeLimit || depth > 32) refuse('size');
    visit(node, parent);
    for (const child of node.content ?? []) descend(child, depth + 1, node.type);
  }
  descend(root, 0);
}

function validLink(mark: DocumentMark) {
  if (mark.type !== 'link') return true;
  const href = mark.attrs?.href;
  if (typeof href !== 'string' || href.includes('{{')) return false;
  try {
    const url = new URL(href);
    return (
      ['http:', 'https:', 'mailto:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.pathname.startsWith('/media/')
    );
  } catch {
    return false;
  }
}

function prose(node: DocumentNode, parent?: string) {
  return node.type === 'text' && parent !== 'codeBlock' && !node.marks?.some((mark) => mark.type === 'code');
}

/** Backslashes escape an immediately following token. Scan once, never evaluating substituted text. */
function expand(value: string, resolve: (key: string) => string | DocumentNode): (string | DocumentNode)[] {
  const parts: (string | DocumentNode)[] = [];
  let offset = 0;
  for (const match of value.matchAll(token)) {
    const start = match.index;
    if (value[start - 1] === '\\') parts.push(value.slice(offset, start - 1), match[0]);
    else parts.push(value.slice(offset, start), resolve(match[1]!));
    offset = start + match[0].length;
  }
  parts.push(value.slice(offset));
  return parts;
}

function boardText(board: SubjectBoard, replace: (value: string) => string): SubjectBoard {
  return {
    ...board,
    title: replace(board.title),
    rows: board.rows.map(replace),
    columns: board.columns.map(replace),
    slots: board.slots.map(replace),
    items: board.items.map((item) => ({
      ...item,
      ...(item.label === undefined ? {} : { label: replace(item.label) }),
      ...(item.note === undefined ? {} : { note: replace(item.note) }),
    })),
  };
}

// A new Post extension must be adopted explicitly by the template format and its JSON schema.
function portableExtension(node: DocumentNode) {
  const name = node.attrs?.definition;
  return name === boardDefinition || name === subjectDefinition ? subjectExtension(node) : null;
}

export function templateBoards(body: DocumentSnapshot) {
  const boards: { id: string; board: SubjectBoard }[] = [];
  walk(body.doc, (node) => {
    const board = subjectExtension(node);
    if (board && 'items' in board && typeof node.attrs?.id === 'string') boards.push({ id: node.attrs.id, board });
  });
  return boards;
}

export function templateKind(definition: TemplateDefinition): 'board' | 'document' {
  const blocks = definition.body.doc.content?.filter((node) => node.type !== 'paragraph' || node.content?.length);
  const board = blocks?.length === 1 && subjectExtension(blocks[0]!);
  return board && 'items' in board ? 'board' : 'document';
}

function validate(input: unknown): asserts input is TemplateDefinition {
  budget(input);
  if (
    !input ||
    typeof input !== 'object' ||
    Object.keys(input).length !== 3 ||
    !('format' in input) ||
    input.format !== 1 ||
    !('body' in input) ||
    !('fields' in input)
  )
    refuse('body');
  if (!Array.isArray(input.fields) || input.fields.length > templateFieldLimit) refuse('field');
  const body = input.body;
  if (!checkDocument(body) || body.profile !== 'blocks') refuse('body');
  const fields = new Map<string, TemplateField>();
  const targets = new Map<string, TemplateField>();
  for (const candidate of input.fields) {
    if (!Check(templateFieldSchema, candidate)) refuse('field');
    const field = candidate as TemplateField;
    const { key } = field;
    if (['prototype', 'constructor'].includes(key) || !field.label.trim()) refuse('field', key);
    if (fields.has(key)) refuse('duplicate', key);
    if (
      field.required &&
      field.default !== undefined &&
      !(typeof field.default === 'string' ? field.default.trim() : field.default.length)
    )
      refuse('field', key);
    fields.set(key, field);
    if (
      field.type === 'choice' &&
      (!field.options.every((option) => option.trim()) ||
        new Set(field.options).size !== field.options.length ||
        (field.default !== undefined && !field.options.includes(field.default)))
    )
      refuse('field', key);
    if (field.type === 'subjects') {
      if (targets.has(field.boardId)) refuse('position', key);
      targets.set(field.boardId, field);
    }
  }
  const used = new Set<string>();
  const inspect = (value: string, allowSubject: boolean) => {
    expand(value, (key) => {
      const field = fields.get(key);
      if (!field) refuse('missing', key);
      if (field.type === 'subjects' || (field.type === 'subject' && !allowSubject)) refuse('position', key);
      used.add(key);
      return '';
    });
    return value;
  };
  walk(body.doc, (node, parent) => {
    if (['image', 'media', 'video', 'mention'].includes(node.type)) refuse('media');
    if (node.marks?.some((mark) => !validLink(mark))) refuse('link');
    if (prose(node, parent))
      inspect(node.text!, parent !== 'ruby' && !node.marks?.some((mark) => mark.type === 'link'));
    if (node.type !== 'extensionBlock' && node.type !== 'extensionInline') return;
    const payload = portableExtension(node);
    if (!payload || previewUploads(node).length) refuse('media');
    if ('items' in payload) {
      const field = targets.get(String(node.attrs?.id));
      if (field?.type === 'subjects') {
        if (
          payload.items.length === boardItemLimit ||
          payload.items.length + (field.default?.length ?? 0) > boardItemLimit
        )
          refuse('position', field.key);
        used.add(field.key);
      }
      boardText(payload, (value) => inspect(value, false));
    }
  });
  for (const field of fields.values())
    if (!used.has(field.key)) refuse(field.type === 'subjects' ? 'position' : 'unused', field.key);
}

export function templateProblem(input: unknown): TemplateProblem | null {
  try {
    validate(input);
    return null;
  } catch (error) {
    return error instanceof Refusal ? error.problem : { code: 'body' };
  }
}

export function isTemplateDefinition(input: unknown): input is TemplateDefinition {
  return templateProblem(input) === null;
}

/** A concrete agent can request just this template's arguments, with defaults and remaining board capacity. */
export function templateInputSchema(definition: TemplateDefinition) {
  validate(definition);
  const capacity = new Map(
    templateBoards(definition.body).map(({ id, board }) => [id, boardItemLimit - board.items.length]),
  );
  const properties = Object.fromEntries(
    definition.fields.map((field) => {
      const type =
        field.type === 'choice'
          ? { type: 'string', enum: field.required ? field.options : [...field.options, ''] }
          : field.type === 'subject'
            ? { type: 'string', pattern: field.required ? subjectPattern : '^$|' + subjectPattern }
            : field.type === 'subjects'
              ? {
                  type: 'array',
                  minItems: field.required ? 1 : 0,
                  maxItems: capacity.get(field.boardId),
                  items: { type: 'string', pattern: subjectPattern },
                }
              : { type: 'string', maxLength: textLimit, minLength: field.required ? 1 : 0 };
      return [
        field.key,
        { ...type, title: field.label, ...(field.default === undefined ? {} : { default: field.default }) },
      ];
    }),
  );
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    additionalProperties: false,
    required: definition.fields
      .filter((field) => field.required && field.default === undefined)
      .map((field) => field.key),
    properties,
  };
}

function answer(field: TemplateField, inputs: Record<string, unknown>) {
  const { key, type } = field;
  const value = Object.hasOwn(inputs, key) ? inputs[key] : field.default;
  if (
    value === undefined ||
    (type !== 'subjects' && value === '') ||
    (Array.isArray(value) && !value.length && type === 'subjects')
  ) {
    if (field.required) refuse('field', key);
    return type === 'subjects' ? [] : '';
  }
  if (type === 'subjects') {
    if (!Check(subjects, value)) refuse('field', key);
    return value as string[];
  }
  if (typeof value !== 'string' || (field.required && !value.trim())) refuse('field', key);
  if (type === 'choice' ? !field.options.includes(value) : !Check(type === 'subject' ? subject : text, value))
    refuse('field', key);
  return value;
}

/** Materialize an independently editable copy. Node IDs, footnote labels and candidate occurrence keys are local. */
export function instantiateTemplate(
  definition: TemplateDefinition,
  inputs: Record<string, unknown>,
  id: () => string = () => crypto.randomUUID(),
): DocumentSnapshot {
  validate(definition);
  budget(inputs);
  if (!inputs || typeof inputs !== 'object' || Array.isArray(inputs)) refuse('field');
  const answers = new Map<string, { field: TemplateField; value: string }>();
  const pools = new Map<string, string[]>();
  for (const field of definition.fields) {
    const value = answer(field, inputs);
    if (field.type === 'subjects') pools.set(field.boardId, value as string[]);
    else answers.set(field.key, { field, value: value as string });
  }
  for (const key of Object.keys(inputs))
    if (!definition.fields.some((field) => field.key === key)) refuse('field', key);
  const footnotes = new Map<string, string>();
  let remaining = byteLimit;
  function resolve(key: string): string | DocumentNode {
    const { field, value } = answers.get(key)!;
    if ((remaining -= value.length) < 0) refuse('size');
    if (!value || field.type !== 'subject') return value;
    return {
      type: 'extensionInline',
      attrs: {
        id: id(),
        definition: subjectDefinition,
        version: '1',
        payload: { subjectId: value },
        fallback: field.label,
      },
    };
  }
  function fill(node: DocumentNode, parent?: string): DocumentNode[] {
    if (prose(node, parent)) {
      return expand(node.text!, resolve).flatMap<DocumentNode>((piece) =>
        typeof piece === 'string'
          ? piece
            ? [{ ...node, text: piece }]
            : []
          : [{ ...piece, ...(node.marks ? { marks: node.marks } : {}) }],
      );
    }
    const attrs = { ...node.attrs };
    if (identifiableNodeNames.has(node.type)) attrs.id = id();
    if (node.type === 'footnoteDefinition' || node.type === 'footnoteReference') {
      const label = String(attrs.label);
      if (!footnotes.has(label)) footnotes.set(label, id());
      attrs.label = footnotes.get(label)!;
    }
    const data = subjectExtension(node);
    if (data && 'items' in data) {
      const board = boardText(data, (value) => expand(value, resolve).join(''));
      board.items = board.items.map((item) => ({ ...item, key: id() }));
      for (const subjectId of pools.get(String(node.attrs?.id)) ?? [])
        board.items.push({ key: id(), subjectId, cell: -1 });
      if (board.items.length > boardItemLimit) refuse('position');
      if (data.title !== board.title) attrs.fallback = board.title || board.kind;
      attrs.payload = board;
    }
    return [
      {
        ...node,
        ...(node.attrs ? { attrs } : {}),
        ...(node.content ? { content: node.content.flatMap((child) => fill(child, node.type)) } : {}),
      },
    ];
  }
  const doc = fill(structuredClone(definition.body.doc))[0]!;
  walk(doc, () => {});
  const result = normalizeDocument({ ...definition.body, doc });
  budget(result);
  return result;
}

/** Save authored writing as literal content. Keep supported layout and remove local authority and notifications. */
export function prepareTemplate(body: DocumentSnapshot): TemplateDefinition {
  budget(body);
  if (!checkDocument(body)) refuse('body');
  const escape = (value: string) => value.replace(token, (marker) => '\\' + marker);
  function clean(node: DocumentNode, parent?: string): DocumentNode {
    const known = portableExtension(node);
    const attachment = node.type === 'image' || node.type === 'media' || node.type === 'video';
    if (attachment || (node.type === 'extensionBlock' && !known)) {
      const text = String(node.attrs?.alt ?? node.attrs?.caption ?? node.attrs?.fallback ?? '');
      return {
        type: 'paragraph',
        attrs: { id: String(node.attrs?.id) },
        ...(text
          ? {
              content: [
                { type: 'text', text: escape(text), ...(node.attrs?.conceal ? { marks: [{ type: 'spoiler' }] } : {}) },
              ],
            }
          : {}),
      };
    }
    let next = replacePreviewUploads(node, () => null);
    const payload = subjectExtension(next);
    if (payload && 'items' in payload)
      next = { ...next, attrs: { ...next.attrs, payload: boardText(payload, escape) } };
    if (node.type === 'mention' || (node.type === 'extensionInline' && !known)) {
      next = { type: 'text', text: escape(String(node.attrs?.fallback || '@')) };
    } else if (prose(node, parent)) next = { ...next, text: escape(node.text!) };
    if (node.marks) next = { ...next, marks: node.marks.filter(validLink) };
    if (node.content) next = { ...next, content: node.content.map((child) => clean(child, node.type)) };
    return next;
  }
  const doc = withDocumentIds(clean(structuredClone(body.doc)));
  const definition: TemplateDefinition = {
    format: 1,
    body: normalizeDocument({ ...body, profile: 'blocks', doc }),
    fields: [],
  };
  validate(definition);
  return definition;
}
