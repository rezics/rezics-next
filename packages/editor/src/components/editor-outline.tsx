'use client';

import { countDocumentText } from '@rezics/document';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import type { Editor } from '@tiptap/core';
import type { Node as DocumentNode } from '@tiptap/pm/model';
import { AllSelection, TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { ChevronDown, ListTree, X } from 'lucide-react';
import { useDeferredValue, useId, useMemo, useState, type ReactNode } from 'react';
import { characterIndex } from './editor-character-counts.ts';
import { editorLabel, type EditorWorkbenchLabels } from './editor-workbench-labels.ts';
import { wordSegmenter } from './editor-text-segmentation.ts';

const headingLimit = 256;

type Heading = { id: string; stable: boolean; text: string; level: number; position: number; block: number | null };
type HeadingBranch = Heading & { children: HeadingBranch[] };
type HeadingIssue = { heading: Heading; number: number } & (
  | { kind: 'empty' }
  | { kind: 'skipped'; previousLevel: number | null }
);
export type EditorOutlineWordTarget = {
  words: number | null;
  progressLabel: string;
  settings: ReactNode;
};

/** Collect outline and counts in one deferred pass over text blocks. */
export function editorOutline(doc: DocumentNode, locale?: string) {
  const headings: Heading[] = [];
  const issues: HeadingIssue[] = [];
  let totalHeadings = 0;
  let hasSections = false;
  let firstOmitted = Infinity;
  let totalIssues = 0;
  let previousLevel: number | null = null;
  let words = 0;
  const textCounts = characterIndex();
  const segmenter = wordSegmenter(locale);
  doc.descendants((node, position, parent, index) => {
    if (node.type.name === 'heading') {
      totalHeadings += 1;
      if (parent === doc) hasSections = true;
      if (totalHeadings === headingLimit + 1) firstOmitted = position;
      const level = Number(node.attrs.level);
      const precedingLevel = previousLevel;
      const skipped = precedingLevel === null ? level > 2 : level > precedingLevel + 1;
      previousLevel = level;
      const text = node.textContent;
      const empty = !text.trim() && !node.children.some((child) => !child.isText && child.type.name !== 'hardBreak');
      totalIssues += Number(empty) + Number(skipped);
      if (headings.length < headingLimit || ((empty || skipped) && issues.length < headingLimit)) {
        const id = node.attrs.id;
        const stable = typeof id === 'string' && id.length > 0;
        const heading = {
          id: stable ? id : String(position),
          stable,
          text,
          level,
          position,
          block: parent === doc ? index + 1 : null,
        };
        if (headings.length < headingLimit) headings.push(heading);
        if (empty && issues.length < headingLimit) issues.push({ kind: 'empty', heading, number: totalHeadings });
        if (skipped && issues.length < headingLimit)
          issues.push({ kind: 'skipped', heading, number: totalHeadings, previousLevel: precedingLevel });
      }
    }
    if (!node.isTextblock) return;
    const text = node.textBetween(0, node.content.size, '', ' ');
    const counts = countDocumentText(text);
    textCounts.addBlock(node, position);
    if (segmenter && counts.needsSegmentation) {
      for (const segment of segmenter.segment(text)) if (segment.isWordLike) words += 1;
    } else {
      words += counts.runs;
    }
    return false;
  });
  return {
    headings,
    hasSections,
    firstOmitted,
    totalHeadings,
    issues,
    totalIssues,
    words,
    characters: textCounts.total.withoutSpaces,
    charactersWithSpaces: textCounts.total.withSpaces,
    selectedCharacters: textCounts.between,
    minutes: Math.ceil(words / 220),
  };
}

function groupHeadings(headings: readonly Heading[]): HeadingBranch[] {
  const roots: HeadingBranch[] = [];
  const parents: HeadingBranch[] = [];
  for (const heading of headings) {
    const branch = { ...heading, children: [] };
    while (parents.at(-1) && parents.at(-1)!.level >= heading.level) parents.pop();
    (parents.at(-1)?.children ?? roots).push(branch);
    parents.push(branch);
  }
  return roots;
}

function LocalOutline({
  editor,
  labels,
  isCurrent,
  wordTarget,
  actions,
}: {
  editor: Editor;
  labels: EditorWorkbenchLabels;
  isCurrent: () => boolean;
  actions?: ReactNode;
  wordTarget?: EditorOutlineWordTarget | undefined;
}) {
  const { doc, selection } = useEditorState({
    editor,
    selector: ({ editor: { state } }) => ({ doc: state.doc, selection: state.selection }),
    equalityFn: (a, b) => b !== null && a.doc === b.doc && a.selection === b.selection,
  });
  const caret = selection.head;
  const deferred = useDeferredValue(doc);
  const locale = editor.view.dom.getAttribute('lang') ?? undefined;
  const outline = useMemo(() => editorOutline(deferred, locale), [deferred, locale]);
  const ready = deferred === doc;
  const selected =
    ready && !selection.empty && (selection instanceof TextSelection || selection instanceof AllSelection)
      ? outline.selectedCharacters(selection.from, selection.to)
      : null;
  const tree = useMemo(() => groupHeadings(outline.headings), [outline.headings]);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const progressId = useId();
  const target = wordTarget?.words;
  const progressLabel =
    wordTarget && target ? editorLabel(wordTarget.progressLabel, { count: outline.words, target }) : null;
  const currentId =
    caret > outline.firstOmitted ? undefined : outline.headings.findLast((heading) => heading.position < caret)?.id;
  function jump(heading: Heading) {
    if (!isCurrent() || editor.view.composing) return;
    const live = editor.state.doc;
    let position = live === deferred ? heading.position : undefined;
    if (position === undefined && heading.stable)
      live.descendants((node, at) => {
        if (node.type.name === 'heading' && node.attrs.id === heading.id) position = at;
      });
    if (position === undefined) return;
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(live.resolve(position + 1))).scrollIntoView());
    if (editor.isEditable) editor.view.focus();
  }
  function issueLabel(issue: HeadingIssue) {
    const values = { number: issue.number, level: issue.heading.level };
    if (issue.kind === 'empty') return editorLabel(labels.outlineEmptyHeading, values);
    if (issue.previousLevel === null) return editorLabel(labels.outlineSkippedOpeningHeading, values);
    return editorLabel(labels.outlineSkippedHeading, { ...values, previousLevel: issue.previousLevel });
  }
  function renderTree(branches: readonly HeadingBranch[], nested = false): ReactNode {
    return (
      <ul className={nested ? 'ms-3 border-s ps-1' : undefined}>
        {branches.map((heading) => {
          const name = heading.text.trim() ? heading.text : `H${heading.level}`;
          const number = actions && heading.block !== null ? '#' + heading.block : null;
          const open = !collapsed.has(heading.id);
          return (
            <li key={heading.id}>
              <div className="grid min-w-0">
                <Button
                  type="button"
                  variant={currentId === heading.id ? 'secondary' : 'ghost'}
                  aria-current={currentId === heading.id ? 'location' : undefined}
                  className="ui-touch-target h-auto min-h-7 min-w-0 flex-1 justify-start whitespace-normal wrap-break-word text-start"
                  onClick={() => jump(heading)}
                >
                  {number ? <bdi className="shrink-0 text-xs tabular-nums text-muted-foreground">{number}</bdi> : null}
                  <bdi className="min-w-0">{name}</bdi>
                </Button>
                {heading.children.length ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-expanded={open}
                    className="ui-touch-target h-auto min-h-7 justify-start gap-1 px-3 text-xs text-muted-foreground tabular-nums"
                    aria-label={number ? number + ' ' + name : name}
                    onClick={() =>
                      setCollapsed((previous) => {
                        const next = new Set(previous);
                        if (next.has(heading.id)) next.delete(heading.id);
                        else next.add(heading.id);
                        return next;
                      })
                    }
                  >
                    <ChevronDown aria-hidden="true" className={open ? undefined : '-rotate-90'} />
                    <ListTree aria-hidden="true" />
                    {heading.children.length}
                  </Button>
                ) : null}
              </div>
              {open && heading.children.length ? renderTree(heading.children, true) : null}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      <div className="grid min-w-0 gap-1">
        <table aria-label={labels.characterCount} aria-busy={!ready} className="w-full text-sm tabular-nums">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="pb-1 text-start font-medium">
                {labels.characterCount}
              </th>
              <th scope="col" className="pb-1 ps-2 text-end font-medium">
                {labels.characterSelection}
              </th>
              <th scope="col" className="pb-1 ps-2 text-end font-medium">
                {labels.characterDocument}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row" className="py-0.5 text-start font-normal">
                {labels.characterWithoutSpaces}
              </th>
              <td className="ps-2 text-end font-semibold">{selected?.withoutSpaces ?? '—'}</td>
              <td className="ps-2 text-end">{ready ? outline.characters : '—'}</td>
            </tr>
            <tr>
              <th scope="row" className="py-0.5 text-start font-normal">
                {labels.characterWithSpaces}
              </th>
              <td className="ps-2 text-end font-semibold">{selected?.withSpaces ?? '—'}</td>
              <td className="ps-2 text-end">{ready ? outline.charactersWithSpaces : '—'}</td>
            </tr>
          </tbody>
        </table>
        <details className="text-xs text-muted-foreground">
          <NativeDisclosureSummary className="cursor-pointer rounded-sm focus-visible:ring-2 focus-visible:ring-ring">
            {labels.characterHelp}
          </NativeDisclosureSummary>
          <p className="pt-1 leading-relaxed">{labels.characterRules}</p>
        </details>
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>{labels.characterDocument}</span>
        {progressLabel ? (
          <label htmlFor={progressId}>{progressLabel}</label>
        ) : (
          <span>{editorLabel(labels.wordCount, { count: outline.words })}</span>
        )}
        <span>{editorLabel(labels.readingTime, { count: outline.minutes })}</span>
      </p>
      {progressLabel && target ? (
        <progress
          id={progressId}
          max={target}
          value={Math.min(outline.words, target)}
          aria-valuetext={progressLabel}
          className="h-2 w-full accent-primary"
        />
      ) : null}
      {wordTarget?.settings}
      {outline.hasSections ? actions : null}
      {outline.issues.length ? (
        <div className="min-w-0 space-y-1 border-t border-border pt-2">
          <h3 className="text-sm font-medium">{labels.outlineIssues}</h3>
          <ul className="divide-y divide-border">
            {outline.issues.map((issue) => (
              <li key={`${issue.heading.id}:${issue.kind}`}>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto min-h-7 w-full min-w-0 justify-start whitespace-normal wrap-break-word text-start"
                  onClick={() => jump(issue.heading)}
                >
                  {issueLabel(issue)}
                </Button>
              </li>
            ))}
          </ul>
          {outline.totalIssues > outline.issues.length ? (
            <p className="text-xs text-muted-foreground">
              {outline.issues.length} / {outline.totalIssues}
            </p>
          ) : null}
        </div>
      ) : null}
      {tree.length ? (
        <nav aria-label={labels.outline} className="min-w-0">
          {renderTree(tree)}
          {outline.totalHeadings > outline.headings.length ? (
            <p className="pt-2 text-xs text-muted-foreground">
              {outline.headings.length} / {outline.totalHeadings}
            </p>
          ) : null}
        </nav>
      ) : (
        <p className="text-sm text-muted-foreground">{labels.outlineEmpty}</p>
      )}
    </>
  );
}

export function EditorOutline({
  editor,
  labels,
  isCurrent,
  onClose,
  children,
  wordTarget,
  actions,
}: {
  editor: Editor;
  labels: EditorWorkbenchLabels;
  isCurrent: () => boolean;
  onClose?: () => void;
  children?: ReactNode;
  actions?: ReactNode;
  wordTarget?: EditorOutlineWordTarget | undefined;
}) {
  const close = () => {
    if (!isCurrent() || !onClose) return;
    onClose();
    if (editor.isEditable) editor.view.focus();
    else editor.view.dom.focus({ preventScroll: true });
  };
  return (
    <section
      aria-label={labels.outline}
      className="flex min-w-0 flex-col gap-2 rounded-lg bg-popover p-3 text-popover-foreground"
      onKeyDown={(event) => {
        if (
          event.key !== 'Escape' ||
          event.nativeEvent.isComposing ||
          !onClose ||
          !event.currentTarget.contains(event.target as Node)
        )
          return;
        event.preventDefault();
        close();
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">{labels.outline}</h2>
        {onClose ? (
          <Button
            type="button"
            size="icon"
            className="ui-touch-target"
            variant="ghost"
            aria-label={labels.close}
            onClick={close}
          >
            <X aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      {children ?? (
        <LocalOutline editor={editor} labels={labels} isCurrent={isCurrent} actions={actions} wordTarget={wordTarget} />
      )}
    </section>
  );
}
