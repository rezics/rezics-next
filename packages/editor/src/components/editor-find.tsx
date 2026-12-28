'use client';

import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Extension, type Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, Slice, type Mark, type Node as DocumentNode } from '@tiptap/pm/model';
import { ReplaceStep } from '@tiptap/pm/transform';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { useEditorState } from '@tiptap/react';
import { useDeferredValue, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { editorLabel, type EditorWorkbenchLabels } from './editor-workbench-labels.ts';
import { schemaForProfile, unspacedScript, type DocumentSnapshot } from '@rezics/document';
import { wordSegmenter } from './editor-text-segmentation.ts';
import { editorSnapshot, maxSnapshotBytes } from './rich-text-editor-snapshot.ts';
import { compactTransaction } from './editor-compact-transaction.ts';
import { buildTextDocument, TextDocumentIndex, type ClosedTextEdit } from './editor-text-document.ts';

export type EditorFindMatch = { from: number; to: number; text: string };
export type EditorFindOptions = { matchCase: boolean; wholeWord: boolean };
const matchLimit = 10_000;
const decorationLimit = 300;
const searchKey = new PluginKey<DecorationSet>('editorFind');

export const EditorFindHighlights = Extension.create({
  name: 'editorFind',
  addProseMirrorPlugins: () => [
    new Plugin({
      key: searchKey,
      state: {
        init: () => DecorationSet.empty,
        apply(transaction, previous) {
          const next = transaction.getMeta(searchKey) as
            | { matches: readonly EditorFindMatch[]; current: number }
            | undefined;
          if (next) {
            const start = Math.max(0, next.current - Math.floor(decorationLimit / 2));
            const visible = next.matches.slice(start, start + decorationLimit);
            const current = next.matches[next.current];
            return DecorationSet.create(
              transaction.doc,
              visible.map((match) =>
                Decoration.inline(match.from, match.to, {
                  class: match === current ? 'editor-find-match editor-find-current' : 'editor-find-match',
                }),
              ),
            );
          }
          return previous.map(transaction.mapping, transaction.doc);
        },
      },
      props: { decorations: (state) => searchKey.getState(state) },
    }),
  ],
});

function wordAt(text: string, index: number): boolean {
  if (index < 0 || index >= text.length) return false;
  const start = index > 0 && /[\uDC00-\uDFFF]/.test(text[index]!) ? index - 1 : index;
  return /[\p{L}\p{N}\p{M}_]/u.test(String.fromCodePoint(text.codePointAt(start)!));
}

/** Match across adjacent marked text, never across an atom, ruby boundary or block boundary. */
export function findDocumentMatches(doc: DocumentNode, query: string, options: EditorFindOptions, locale?: string) {
  const matches: EditorFindMatch[] = [];
  scanDocument(doc, query, options, locale, 0, (match) => {
    matches.push(match);
    return true;
  });
  return { matches, total: matches.length, limited: matches.length > matchLimit };
}

export type EditorPassage = EditorFindMatch & { before: string; after: string };

/** A bounded page of excerpts in the same coordinates as the mounted editor. Resume at the first omitted match. */
export function findSnapshotPassages(
  snapshot: DocumentSnapshot,
  query: string,
  start: number,
  limit: number,
): { passages: EditorPassage[]; next: number | null } {
  const doc = schemaForProfile(snapshot.profile).nodeFromJSON(snapshot.doc);
  const passages: EditorPassage[] = [];
  let next: number | null = null;
  scanDocument(doc, query, { matchCase: false, wholeWord: false }, undefined, start, (match, run, index) => {
    if (passages.length >= limit) {
      next = match.from;
      return false;
    }
    const end = index + match.text.length;
    const before =
      index > 48 ? '…' + run.slice(index - 48, index).replace(/^[\uDC00-\uDFFF]/, '') : run.slice(0, index);
    const after =
      run.length > end + 60 ? run.slice(end, end + 60).replace(/[\uD800-\uDBFF]$/, '') + '…' : run.slice(end);
    passages.push({ ...match, before, after });
    return true;
  });
  return { passages, next };
}

function scanDocument(
  doc: DocumentNode,
  query: string,
  options: EditorFindOptions,
  locale: string | undefined,
  start: number,
  accept: (match: EditorFindMatch, run: string, index: number) => boolean,
) {
  if (!query || query.length > 256) return;
  const expression = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), options.matchCase ? 'gu' : 'giu');
  let run = '';
  let from = 0;
  let end = -1;
  const segmenter = options.wholeWord && unspacedScript.test(query) ? wordSegmenter(locale) : undefined;
  const scan = () => {
    if (end <= start) return true;
    expression.lastIndex = Math.max(0, start - from);
    const segments = segmenter?.segment(run);
    for (const match of run.matchAll(expression)) {
      const index = match.index!;
      const endIndex = index + match[0].length;
      if (options.wholeWord) {
        const startBoundary = segments ? segments.containing(index)?.index === index : !wordAt(run, index - 1);
        const endBoundary = segments
          ? endIndex === run.length || segments.containing(endIndex)?.index === endIndex
          : !wordAt(run, endIndex);
        if (!startBoundary || !endBoundary) continue;
      }
      if (!accept({ from: from + index, to: from + endIndex, text: match[0] }, run, index)) return false;
    }
    return true;
  };
  let more = true;
  doc.descendants((node, position) => {
    if (!more) return false;
    if (!node.isText) return;
    if (position !== end) {
      if (!scan()) {
        more = false;
        return false;
      }
      run = '';
      from = position;
    }
    run += node.text!;
    end = position + node.nodeSize;
  });
  if (more) scan();
}

/** One history event retaining the first matched text's marks, including non-inclusive links. */
export function replaceDocumentMatches(
  state: EditorState,
  matches: readonly EditorFindMatch[],
  replacement: string,
): Transaction | null {
  if (!matches.length || replacement.length > 10_000) return null;
  if (
    state.doc.textContent.length +
      matches.reduce((growth, match) => growth + replacement.length - (match.to - match.from), 0) >
    maxSnapshotBytes
  )
    return null;
  const index = new TextDocumentIndex(state.doc);
  const edits: ClosedTextEdit[] = [];
  const insertions = new Map<readonly Mark[], Slice>();
  let noOp = true;
  let previousEnd = -1;
  for (const match of matches) {
    if (match.from < previousEnd || match.to <= match.from) return null;
    previousEnd = match.to;
    const marks = index.firstMarks(match.from);
    if (!marks) return null;
    let insert = insertions.get(marks);
    if (!insert) {
      insert = replacement ? new Slice(Fragment.from(state.schema.text(replacement, marks)), 0, 0) : Slice.empty;
      insertions.set(marks, insert);
    }
    const admitted = index.edit(match.from, match.to, insert);
    if (!admitted || admitted.removed.content.textBetween(0, admitted.removed.content.size) !== match.text) return null;
    if (!admitted.removed.eq(insert)) noOp = false;
    edits.push(admitted.edit);
  }
  if (noOp) return state.tr;
  try {
    buildTextDocument(state.doc, edits, maxSnapshotBytes, false);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
  const transaction = closeHistory(compactTransaction(state));
  const textSelection =
    state.selection instanceof TextSelection ? { anchor: state.selection.anchor, head: state.selection.head } : null;
  for (let position = edits.length - 1; position >= 0; position--) {
    const edit = edits[position]!;
    transaction.step(new ReplaceStep(edit.from, edit.to, edit.insert));
    if (textSelection) {
      const map = transaction.mapping.maps.at(-1)!;
      textSelection.anchor = map.map(textSelection.anchor);
      textSelection.head = map.map(textSelection.head);
      // Preserve native insertText's explicit selection collapse without resolving every prefix.
      const end = Math.max(textSelection.anchor, textSelection.head);
      if (replacement && textSelection.anchor !== textSelection.head && end === edit.from + replacement.length)
        textSelection.anchor = textSelection.head = end;
    }
  }
  const result = transaction.doc;
  try {
    editorSnapshot(result, state.schema.nodes.image ? 'blocks' : 'text');
  } catch {
    return null;
  }
  if (result.eq(state.doc)) return state.tr;
  transaction.setSelection(
    textSelection ? TextSelection.create(result, textSelection.anchor, textSelection.head) : transaction.selection,
  );
  return transaction.setStoredMarks(state.storedMarks).scrollIntoView();
}

export function clearEditorFindHighlights(editor: Editor): void {
  const current = searchKey.getState(editor.state);
  if (!current || current === DecorationSet.empty) return;
  editor.view.dispatch(editor.state.tr.setMeta(searchKey, { matches: [], current: 0 }));
}

export type EditorFindIntent = 'find' | 'replace' | 'next' | 'previous';

export type EditorFindHandle = {
  activate: (intent: EditorFindIntent) => boolean;
};

function selectedMatch(matches: readonly EditorFindMatch[], { from, to }: { from: number; to: number }) {
  if (from === to) return 0;
  const selected = matches.findIndex((match) => match.from === from && match.to === to);
  return Math.max(0, selected);
}

function selectMatch(editor: Editor, matches: readonly EditorFindMatch[], current: number) {
  const { from, to } = matches[current]!;
  const { doc, tr } = editor.state;
  editor.view.dispatch(tr.setSelection(TextSelection.create(doc, from, to)).setMeta(searchKey, { matches, current }));

  // ProseMirror ignores scrollToSelection while the Find field owns DOM focus.
  // Target the inline decoration, even in a paragraph taller than the viewport.
  if (editor.isDestroyed || editor.state.doc !== doc) return;
  const surface = editor.view.dom;
  const target = surface.querySelector('.editor-find-current');
  if (!target) return;
  const { left, right, top, bottom, height } = target.getBoundingClientRect();
  const page = target.ownerDocument;
  const context = Math.min(height * 2, page.documentElement.clientHeight / 5);
  // A hit at the edge of an inline box can belong to its paragraph.
  const visible = (x: number, y: number) => surface.contains(page.elementFromPoint(x, y));
  if (
    top < context ||
    bottom > page.documentElement.clientHeight - context ||
    !visible(left + 1, top + 1) ||
    !visible(right - 1, bottom - 1)
  )
    target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
}

const findActionClassName = 'h-auto min-h-7 min-w-0 max-w-full shrink whitespace-normal wrap-break-word text-start';

export function EditorFind({
  editor,
  labels,
  isCurrent,
  onClose,
  onInvalidContent,
  defaultQuery,
  onQueryChange,
  initialIntent = 'find',
  ref,
}: {
  editor: Editor;
  labels: EditorWorkbenchLabels;
  isCurrent: () => boolean;
  onClose: () => void;
  onInvalidContent?: () => void;
  defaultQuery?: string;
  onQueryChange?: (query: string) => void;
  initialIntent?: EditorFindIntent;
  ref?: Ref<EditorFindHandle>;
}) {
  const id = useId();
  const descriptionId = `${id}-description`;
  const statusId = `${id}-status`;
  const search = useRef<HTMLInputElement>(null);
  const replacementInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(() => {
    const selected = editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to).slice(0, 256);
    const prior = (defaultQuery ?? '').slice(0, 256);
    return initialIntent === 'next' || initialIntent === 'previous' ? prior || selected : selected || prior;
  });
  const [replacement, setReplacement] = useState('');
  const [showReplacement, setShowReplacement] = useState(initialIntent === 'replace');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const requestReplacementFocus = useRef(initialIntent === 'replace');
  const initial = useRef<EditorFindIntent | null>(initialIntent);
  const locale = editor.view.dom.getAttribute('lang') ?? undefined;
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const afterReplace = useRef<EditorState['selection'] | null>(null);
  const { doc, from, to } = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const { doc, selection } = current.state;
      return { doc, from: selection.from, to: selection.to };
    },
    equalityFn: (a, b) => b !== null && a.doc === b.doc && a.from === b.from && a.to === b.to,
  });
  const deferredDoc = useDeferredValue(doc);
  const deferredQuery = useDeferredValue(query);
  const result = useMemo(
    () => findDocumentMatches(deferredDoc, deferredQuery, { matchCase, wholeWord }, locale),
    [deferredDoc, deferredQuery, matchCase, wholeWord, locale],
  );
  const pending = deferredQuery !== query || deferredDoc !== doc;
  const index = useMemo(() => selectedMatch(result.matches, { from, to }), [result, from, to]);
  useEffect(() => {
    if (!showReplacement || !requestReplacementFocus.current || !isCurrent()) return;
    requestReplacementFocus.current = false;
    replacementInput.current?.focus({ preventScroll: true });
  }, [showReplacement, isCurrent]);
  useEffect(() => {
    if (editor.isDestroyed || !isCurrent() || editor.state.doc !== deferredDoc || query !== deferredQuery) return;
    const resume = afterReplace.current;
    afterReplace.current = null;
    if (resume && resume === editor.state.selection && result.matches.length && !editor.view.composing) {
      // Continue beyond the inserted text, including when it contains the query itself.
      const following = result.matches.findIndex((match) => match.from >= resume.to);
      selectMatch(editor, result.matches, Math.max(0, following));
      return;
    }
    editor.view.dispatch(editor.state.tr.setMeta(searchKey, { matches: result.matches, current: index }));
  }, [editor, deferredDoc, deferredQuery, query, result, index, isCurrent]);
  useEffect(() => {
    // Scrolling cannot uncover the first line when the page is already at the top.
    // Keep the panel near that line, including after reopening a selected match.
    const selected = result.matches[index];
    if (pending || !selected || editor.isDestroyed || !isCurrent()) return;
    if (selected.from !== from || selected.to !== to) return;
    const panel = search.current?.closest<HTMLElement>('.editor-navigation-panel');
    const target = editor.view.dom.querySelector('.editor-find-current');
    if (!panel || !target) return;
    const text = target.getBoundingClientRect();
    const box = panel.getBoundingClientRect();
    if (text.bottom <= box.top) return;
    if (text.top >= box.bottom || text.left >= box.right || text.right <= box.left) {
      panel.style.insetBlockStart = '';
      panel.style.maxBlockSize = '';
    } else {
      const offset = `min(${Math.ceil(text.bottom + text.height * 2)}px, 50dvh)`;
      panel.style.insetBlockStart = offset;
      panel.style.maxBlockSize = `calc(100dvh - ${offset} - 1rem)`;
    }
  }, [editor, result, index, from, to, pending, isCurrent, showReplacement, optionsOpen]);
  useEffect(() => {
    const panel = search.current?.closest<HTMLElement>('.editor-navigation-panel');
    return () => {
      if (panel) {
        panel.style.insetBlockStart = '';
        panel.style.maxBlockSize = '';
      }
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(searchKey, { matches: [], current: 0 }));
    };
  }, [editor]);

  const liveResult = () =>
    editor.state.doc === deferredDoc && query === deferredQuery
      ? result
      : findDocumentMatches(editor.state.doc, query, { matchCase, wholeWord }, locale);
  const next = (backwards = false): boolean => {
    if (!isCurrent() || editor.view.composing) return false;
    const live = liveResult();
    if (!live.matches.length) return false;
    const selection = editor.state.selection;
    let at = backwards
      ? live.matches.findLastIndex((match) => match.from < selection.from)
      : live.matches.findIndex((match) => match.from > selection.from);
    if (at < 0) at = backwards ? live.matches.length - 1 : 0;
    selectMatch(editor, live.matches, at);
    return true;
  };
  const replace = (all = false): boolean => {
    if (!isCurrent() || !editor.isEditable || editor.view.composing) return false;
    // An Enter repeat can arrive before the deferred result for the previous edit.
    if (afterReplace.current === editor.state.selection) return false;
    const live = liveResult();
    const selected = live.matches[selectedMatch(live.matches, editor.state.selection)];
    const transaction = replaceDocumentMatches(
      editor.state,
      all ? live.matches : selected ? [selected] : [],
      replacement,
    );
    if (!transaction) {
      if (live.total) onInvalidContent?.();
      return false;
    }
    if (!transaction.docChanged) return false;
    const previous = editor.state.doc;
    clearEditorFindHighlights(editor);
    if (!isCurrent() || editor.state.doc !== previous) return false;
    if (!all && selected)
      transaction
        .setSelection(TextSelection.create(transaction.doc, selected.from + replacement.length))
        .setStoredMarks(editor.state.storedMarks);
    editor.view.dispatch(transaction);
    const changed = editor.state.doc !== previous;
    if (changed) {
      if (!all) afterReplace.current = editor.state.selection;
      editor.view.dispatch(closeHistory(editor.state.tr));
      // A successful edit may disable the button that invoked it. Keep Escape in Find.
      if (isCurrent()) replacementInput.current?.focus({ preventScroll: true });
    }
    return changed;
  };
  const activate = (intent: EditorFindIntent): boolean => {
    if (!isCurrent()) return false;
    if (intent === 'replace' && editor.isEditable) {
      if (showReplacement) replacementInput.current?.focus({ preventScroll: true });
      else {
        requestReplacementFocus.current = true;
        setShowReplacement(true);
      }
      return true;
    }
    if ((intent === 'next' || intent === 'previous') && next(intent === 'previous')) return true;
    search.current?.focus({ preventScroll: true });
    return true;
  };
  useImperativeHandle(ref, () => ({ activate }));
  useEffect(() => {
    const intent = initial.current;
    if (!intent) return;
    const frame = requestAnimationFrame(() => {
      initial.current = null;
      onQueryChange?.(query);
      activate(intent);
    });
    return () => cancelAnimationFrame(frame);
    // The first invocation belongs to the mount. Later commands use the current imperative handle.
  }, []);
  const close = () => {
    onClose();
    if (isCurrent()) {
      if (editor.isEditable) editor.view.focus();
      else editor.view.dom.focus({ preventScroll: true });
    }
  };

  return (
    <section
      aria-label={labels.find}
      className="flex min-w-0 flex-col gap-2 rounded-lg bg-popover p-2 text-popover-foreground"
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || editor.view.composing) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          close();
        }
      }}
    >
      <div className="flex min-w-0 items-center gap-1">
        <Input
          ref={search}
          id={`${id}-query`}
          aria-label={labels.searchFor}
          aria-describedby={statusId}
          placeholder={labels.searchFor}
          value={query}
          maxLength={256}
          className="min-w-0 flex-1"
          onChange={(event) => {
            setQuery(event.target.value);
            onQueryChange?.(event.target.value);
            afterReplace.current = null;
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
              event.preventDefault();
              next(event.shiftKey);
            }
          }}
        />
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={labels.previousMatch}
          disabled={pending || !result.total}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => next(true)}
        >
          <ChevronUp aria-hidden="true" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={labels.nextMatch}
          disabled={pending || !result.total}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => next()}
        >
          <ChevronDown aria-hidden="true" />
        </Button>
        <Button type="button" size="icon" variant="ghost" aria-label={labels.closeFind} onClick={close}>
          <X aria-hidden="true" />
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p id={statusId} role="status" className="me-auto text-xs text-muted-foreground">
          {query && !pending
            ? result.total
              ? editorLabel(labels.matchCount, { current: index + 1, total: result.total })
              : labels.noMatches
            : null}
        </p>
        <Button
          type="button"
          variant="ghost"
          aria-expanded={optionsOpen}
          onClick={() => setOptionsOpen((open) => !open)}
        >
          {labels.caseSensitive} / {labels.wholeWord}
        </Button>
        {editor.isEditable ? (
          <Button
            type="button"
            variant="ghost"
            aria-expanded={showReplacement}
            onClick={() => {
              if (showReplacement) {
                setShowReplacement(false);
                search.current?.focus({ preventScroll: true });
              } else activate('replace');
            }}
          >
            {labels.replaceWith}
          </Button>
        ) : null}
      </div>
      {optionsOpen ? (
        <FieldGroup className="flex-row flex-wrap gap-3">
          <Field orientation="horizontal" className="w-auto">
            <Checkbox
              id={`${id}-case`}
              checked={matchCase}
              onCheckedChange={(checked) => {
                setMatchCase(!!checked);
                afterReplace.current = null;
              }}
            />
            <FieldLabel htmlFor={`${id}-case`}>{labels.caseSensitive}</FieldLabel>
          </Field>
          <Field orientation="horizontal" className="w-auto">
            <Checkbox
              id={`${id}-word`}
              checked={wholeWord}
              onCheckedChange={(checked) => {
                setWholeWord(!!checked);
                afterReplace.current = null;
              }}
            />
            <FieldLabel htmlFor={`${id}-word`}>{labels.wholeWord}</FieldLabel>
          </Field>
        </FieldGroup>
      ) : null}
      {showReplacement && editor.isEditable ? (
        <Field className="min-w-0 gap-2">
          <Input
            ref={replacementInput}
            aria-label={labels.replaceWith}
            placeholder={labels.replaceWith}
            value={replacement}
            maxLength={10_000}
            aria-describedby={descriptionId}
            onChange={(event) => setReplacement(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key !== 'Enter' ||
                event.nativeEvent.isComposing ||
                event.nativeEvent.keyCode === 229 ||
                editor.view.composing
              )
                return;
              event.preventDefault();
              replace();
            }}
          />
          <FieldDescription id={descriptionId} className="sr-only">
            {labels.findDescription}
          </FieldDescription>
          <div className="flex flex-wrap gap-1">
            <Button
              type="button"
              variant="outline"
              className={findActionClassName}
              disabled={pending || !result.total}
              onClick={() => replace()}
            >
              {labels.replaceCurrent}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={findActionClassName}
              disabled={pending || !result.total}
              onClick={() => replace(true)}
            >
              {labels.replaceAll}
            </Button>
          </div>
        </Field>
      ) : null}
    </section>
  );
}
