import { EditorSelection, EditorState, Transaction } from '@codemirror/state';
import { setImmediate } from 'node:timers/promises';
import { byteLimit, fileError, openGrantedDraft, type MarkdownGrant } from './headless-files.ts';
import { manuscriptChanges, type Passage } from './manuscript-changes.ts';
import { ManuscriptNavigation, lineAnchor } from './manuscript-navigation.ts';
import { markdownBuffer, markdownSource } from './markdown-buffer.ts';
import { indexSections, type Section } from '@rezics/document/markdown-outline';
import {
  opening,
  placement,
  prepareProof,
  sectionContext,
  sectionIndex,
  sectionTitle,
  toggleSection,
  type ChapterProof,
} from './proof-selection.ts';
import { rawBoundary, textSize } from './text-window.ts';
import { PassageSearch, queryLimit, pageSize } from './passage-search.ts';

const version = 'Current state.version';
const range = { from: 'Start in Source, zero-based UTF-16', to: 'Exclusive end in Source' };

// Keys are operation IDs. Only declared fields are admitted in a JSON request.
export const editorOperations = {
  state: { params: {}, effect: 'Inspect the draft, selection, version and available navigation.' },
  read: {
    params: { version, offset: 'Optional start, default 0', side: 'Optional source (default), edits or external' },
    effect: 'Read a source window or raw comparison text. Continue with nextOffset.',
  },
  edit: {
    params: { version, ...range, insert: `Replacement text, up to ${textSize} UTF-16 units` },
    effect: 'Replace a range in memory. Equal endpoints insert. Empty text deletes.',
  },
  find: {
    params: {
      version,
      query: `Single-line literal, 1–${queryLimit} UTF-16 units`,
      matchCase: 'Optional boolean, default false',
      offset: 'Optional result index, default 0',
    },
    effect: 'Search the whole draft without moving. Continue with nextOffset or jump to a match.',
  },
  jump: { params: { version, ...range }, effect: 'Select a Source range and remember the starting place.' },
  back: { params: { version }, effect: 'Return to the previous selection.' },
  forward: { params: { version }, effect: 'Revisit a selection after Back.' },
  check: { params: { version }, effect: 'Refresh the original file snapshot without changing the draft.' },
  compare: {
    params: { version, offset: 'Optional change index, default 0' },
    effect: 'Read one changed passage per side or use read for full text.',
  },
  chapters: {
    params: { version, offset: 'Optional heading index, default 0', selectedOnly: 'Optional boolean, default false' },
    effect: 'List heading ranges in manuscript order. Follow nextOffset. Use line to choose an occurrence.',
  },
  chooseChapter: {
    params: { version, line: 'Heading line from chapters', include: 'Boolean selection state' },
    effect: 'Include or remove the entire section with its subheadings. Overlaps are refused. Editing clears choices.',
  },
  readProof: {
    params: { version, chapter: 'Zero-based position in proof order', offset: 'Optional raw UTF-16 offset, default 0' },
    effect: 'Review exact Markdown. Follow nextOffset, then nextChapter. A change of version requires fresh review.',
  },
  saveProof: {
    params: { version },
    effect:
      'After readProof, write the entire selection to the one new copy. Keep editing the draft. Inspect verification.',
  },
  saveCopy: {
    params: { version },
    effect:
      'Check the original, publish one new copy and close. Inspect verification.original and verification.copy. A saved copy must never be retried.',
  },
} as const;

type Operation = keyof typeof editorOperations;
type Request = Record<string, unknown> & { id: Operation };
function request(input: unknown): input is Request {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const id = (input as Record<string, unknown>).id;
  if (typeof id !== 'string' || !Object.hasOwn(editorOperations, id)) return false;
  const { params } = editorOperations[id as Operation];
  return Object.keys(input).every((key) => key === 'id' || Object.hasOwn(params, key));
}

function index(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export async function openMarkdownSession(grant: MarkdownGrant) {
  try {
    return { ok: true as const, ...start(await openGrantedDraft(grant)) };
  } catch (error) {
    return { ok: false as const, error: fileError(error), next: ['request-grant'] };
  }
}

function start({ session, refresh, verification }: Awaited<ReturnType<typeof openGrantedDraft>>) {
  let editor = EditorState.create({ doc: session.source, extensions: markdownBuffer(session.source) });
  const navigation = new ManuscriptNavigation();
  let revision = crypto.randomUUID();
  let pending: Operation | null = null;
  let closed = false;
  let cache: { search: PassageSearch; matchCase: boolean } | undefined;
  let changes: ReturnType<typeof manuscriptChanges> | undefined;
  let outline: Section[] | undefined;
  let selected: Section[] = [];
  let review: { version: string; proof: ChapterProof } | undefined;
  let copyWritten = false;

  function location(from: number, to: number) {
    const line = editor.doc.lineAt(from);
    return { from, to, line: line.number, column: from - line.from + 1 };
  }

  function state() {
    const { from, to } = editor.selection.main;
    return {
      version: revision,
      closed,
      dirty: session.dirty,
      copyWritten,
      selectedChapters: selected.length,
      length: editor.doc.length,
      lines: editor.doc.lines,
      selection: location(from, to),
      canGoBack: !closed && navigation.canGoBack,
      canGoForward: !closed && navigation.canGoForward,
      original: closed
        ? 'released'
        : !session.conflict
          ? 'unchanged'
          : session.conflict.externalSource === null
            ? 'unavailable'
            : 'changed',
    };
  }

  function available<T extends Operation | 'request-grant'>(next: T[]) {
    return copyWritten ? next.filter((id) => id !== 'saveProof' && id !== 'saveCopy') : next;
  }

  function success<T>(data: T, ...next: Operation[]) {
    return { ok: true as const, state: state(), data, next: available(next) };
  }

  function failure(error: string, ...next: (Operation | 'request-grant')[]) {
    return { ok: false as const, state: state(), error, next: available(next) };
  }

  function validPosition(at: unknown): at is number {
    return index(at) && at <= editor.doc.length && !/[\uDC00-\uDFFF]/.test(editor.doc.sliceString(at, at + 1));
  }

  function read(side: unknown, offset: number) {
    if (side !== 'source' && side !== 'edits' && side !== 'external') return failure('invalid-arguments', 'read');
    const raw = side === 'external' ? session.conflict?.externalSource : session.source;
    if (raw == null) return failure('no-external-text', 'check');
    const length = side === 'source' ? editor.doc.length : raw.length;
    if (offset > length) return failure('invalid-offset', 'read');
    const boundary = (at: number) => (side === 'source' ? validPosition(at) : rawBoundary(raw, at) === at);
    if (!boundary(offset)) return failure('invalid-offset', 'read');
    let end = Math.min(length, offset + textSize);
    if (!boundary(end)) end--;
    const text = side === 'source' ? editor.doc.sliceString(offset, end) : raw.slice(offset, end);
    return success({ side, offset, text, length, nextOffset: end < length ? end : null }, 'read', 'find', 'edit');
  }

  async function find({ query, matchCase = false }: Request, offset: number, signal?: AbortSignal) {
    if (
      typeof query !== 'string' ||
      !query ||
      query.length > queryLimit ||
      /[\r\n]/.test(query) ||
      !query.isWellFormed() ||
      typeof matchCase !== 'boolean'
    )
      return failure('invalid-arguments', 'find');
    if (!cache || cache.search.query !== query || cache.matchCase !== matchCase) {
      const search = new PassageSearch(editor.doc, query, matchCase);
      while (!search.scan(editor.selection.main.from)) {
        await setImmediate();
        if (signal?.aborted) return failure('cancelled', 'find');
      }
      cache = { search, matchCase };
    }
    const { search } = cache;
    if (offset && offset >= search.total) return failure('invalid-offset', 'find');
    const matches = search.page(offset, pageSize).map((from) => search.passage(from));
    const end = offset + matches.length;
    return success(
      { offset, matches, total: search.total, nextOffset: end < search.total ? end : null },
      'find',
      ...(matches.length ? ['jump' as const] : []),
    );
  }

  function compare(offset: number) {
    const snapshot = session.comparison();
    if (!snapshot) return failure('no-conflict', 'check');
    const {
      edits,
      conflict: { externalSource },
    } = snapshot;
    if (externalSource === null) return failure('no-external-text', 'check', 'saveCopy');
    if (changes === undefined) changes = manuscriptChanges(edits, externalSource);
    if (changes === null)
      return success({ mode: 'full-text' as const, sides: ['edits', 'external'] }, 'read', 'saveCopy');
    if (!changes.length && !offset) return success({ mode: 'identical' as const }, 'saveCopy');
    const change = changes[offset];
    if (!change) return failure('invalid-offset', 'compare');
    const passage = (source: string, part: Passage) => ({
      line: part.line,
      count: part.count,
      text: source.slice(part.from, part.to),
    });
    const at = lineAnchor(editor.doc, change.edits.line);
    return success(
      {
        mode: 'change' as const,
        offset,
        total: changes.length,
        nextOffset: offset + 1 < changes.length ? offset + 1 : null,
        edits: passage(edits, change.edits),
        external: passage(externalSource, change.external),
        jump: { from: at, to: at },
      },
      'compare',
      'jump',
      'saveCopy',
    );
  }

  function describe(item: Section) {
    const { line, lastLine, level, number, descendants } = item;
    return {
      line,
      lastLine,
      level,
      number,
      descendants,
      title: sectionTitle(item),
      context: sectionContext(item),
      opening: opening(session.source, item),
      selected: placement(selected, item).checked,
    };
  }

  function readProof(chapter: unknown, offset: number) {
    if (!index(chapter) || !selected[chapter]) return failure('invalid-chapter', 'chapters');
    const proof = review?.version === revision ? review.proof : prepareProof(session.source, selected);
    const part = proof.parts[chapter]!;
    if (offset >= part.length || rawBoundary(part, offset) !== offset) return failure('invalid-offset', 'readProof');
    const end = rawBoundary(part, offset + textSize);
    review = { version: revision, proof };
    return success(
      {
        chapter,
        section: describe(selected[chapter]),
        offset,
        text: part.slice(offset, end),
        length: part.length,
        nextOffset: end < part.length ? end : null,
        nextChapter: chapter + 1 < selected.length ? chapter + 1 : null,
      },
      'readProof',
      'chooseChapter',
      'saveProof',
    );
  }

  async function execute(input: Request, signal?: AbortSignal) {
    const { id, from, to, insert, offset = 0, side = 'source' } = input;
    if (!index(offset)) return failure('invalid-offset', id);
    switch (id) {
      case 'state':
        return success(null, 'read', 'find', 'check', 'chapters');
      case 'chapters': {
        const { selectedOnly = false } = input;
        if (typeof selectedOnly !== 'boolean') return failure('invalid-arguments', 'chapters');
        const rows = selectedOnly ? selected : (outline ??= indexSections(session.source));
        if (offset && offset >= rows.length) return failure('invalid-offset', 'chapters');
        const chapters = rows.slice(offset, offset + pageSize).map(describe);
        const end = offset + chapters.length;
        return success(
          { offset, chapters, total: rows.length, nextOffset: end < rows.length ? end : null },
          'chapters',
          'chooseChapter',
          ...(selected.length ? ['readProof' as const] : []),
        );
      }
      case 'chooseChapter': {
        const { line, include } = input;
        if (!index(line) || typeof include !== 'boolean') return failure('invalid-arguments', 'chapters');
        const rows = (outline ??= indexSections(session.source));
        const item = rows[sectionIndex(rows, line)];
        if (!item || item.line !== line) return failure('invalid-chapter', 'chapters');
        const { checked, overlap } = placement(selected, item);
        if (include && overlap) return failure('overlap', 'chapters', 'chooseChapter');
        if (include !== checked) {
          selected = toggleSection(selected, item);
          revision = crypto.randomUUID();
          review = undefined;
        }
        return success(describe(item), 'chapters', 'chooseChapter', ...(selected.length ? ['readProof' as const] : []));
      }
      case 'readProof':
        return readProof(input.chapter, offset);
      case 'read':
        return read(side, offset);
      case 'find':
        return find(input, offset, signal);
      case 'jump':
      case 'edit': {
        if (!validPosition(from) || !validPosition(to) || to < from) return failure('invalid-range', 'read');
        if (id === 'jump') {
          const selection = EditorSelection.single(from, to);
          if (!selection.eq(editor.selection)) navigation.leave({ selection: editor.selection });
          editor = editor.update({ selection }).state;
        } else {
          if (typeof insert !== 'string' || insert.length > textSize || !insert.isWellFormed())
            return failure('invalid-arguments', 'edit');
          const transaction = editor.update({
            changes: { from, to, insert },
            annotations: Transaction.addToHistory.of(false),
          });
          const source = markdownSource(transaction.state);
          if (Buffer.byteLength(source) > byteLimit) return failure('too-large', 'edit');
          editor = transaction.state;
          navigation.map(transaction.changes);
          session.edit(source);
          outline = undefined;
          selected = [];
          review = undefined;
          cache = undefined;
          changes = undefined;
        }
        revision = crypto.randomUUID();
        return success(null, 'read', 'find', 'check');
      }
      case 'back':
      case 'forward': {
        const place = navigation.go(id, { selection: editor.selection });
        if (!place) return failure('no-history', 'state');
        editor = editor.update({ selection: place.selection }).state;
        revision = crypto.randomUUID();
        return success(null, 'read', 'find');
      }
      case 'check':
        if ((await refresh()).changed) {
          revision = crypto.randomUUID();
          changes = undefined;
        }
        if (session.conflict?.externalSource === null) return success(null, 'check', 'saveCopy');
        return success(null, session.conflict ? 'compare' : 'edit', 'saveCopy');
      case 'compare':
        return compare(offset);
      case 'saveCopy':
      case 'saveProof':
        if (copyWritten) return failure('copy-written', 'read', 'request-grant');
        try {
          if (id === 'saveProof') {
            if (review?.version !== revision) return failure('review-required', 'chapters', 'readProof');
            await session.saveProof(review.proof);
          } else {
            await session.saveAs();
            if (session.failure) throw session.failure.reason;
          }
        } catch (error) {
          const reason = fileError(error);
          if (reason === 'original-changed') {
            revision = crypto.randomUUID();
            changes = undefined;
            return failure(
              reason,
              session.conflict?.externalSource != null ? 'compare' : 'check',
              id === 'saveProof' ? 'readProof' : 'saveCopy',
            );
          }
          return failure(reason, 'read', 'request-grant');
        }
        copyWritten = true;
        if (id === 'saveProof') {
          revision = crypto.randomUUID();
          return success({ saved: true, verification }, 'read', 'chapters', 'find');
        }
        closed = true;
        return success({ saved: true, verification });
    }
  }

  async function run(input: unknown, signal?: AbortSignal) {
    if (closed) return failure('closed');
    if (pending) return failure('busy', 'state');
    if (!request(input)) return failure('invalid-request', 'state');
    if (input.id !== 'state' && input.version !== revision) return failure('stale-version', 'state', 'read');
    if (signal?.aborted) return failure('cancelled', input.id);
    pending = input.id;
    try {
      return await execute(input, signal);
    } catch (error) {
      return failure(fileError(error), 'state');
    } finally {
      pending = null;
    }
  }

  return {
    state: state(),
    run,
    dispose() {
      if (pending) return false;
      closed = true;
      return true;
    },
  };
}
