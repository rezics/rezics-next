'use client';

import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import type { Editor } from '@tiptap/core';
import { TextSelection, type EditorState } from '@tiptap/pm/state';
import { ArrowDownUp, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { revealAfterMove, runBlockAction } from './editor-block-actions.tsx';
import { focusCommandSearch } from './editor-command-aria.ts';
import { draftSections, splitsSelection, type DraftSection } from './editor-section-range.ts';

export type SectionLabels = Record<
  | 'arrange'
  | 'description'
  | 'find'
  | 'move'
  | 'after'
  | 'before'
  | 'previous'
  | 'next'
  | 'split'
  | 'stale'
  | 'empty'
  | 'close'
  | 'cancel',
  string
>;

type Props = {
  editor: Editor;
  labels: SectionLabels;
  isCurrent: () => boolean;
  onFinish: () => void;
};
const pageSize = 20;

function span(section: DraftSection) {
  return '#' + (section.first + 1) + (section.first === section.last ? '' : '–' + (section.last + 1));
}

function SectionDialog({ editor, labels, isCurrent, onFinish, draft }: Props & { draft: EditorState }) {
  const sections = useMemo(() => draftSections(draft.doc), [draft]);
  const [source, setSource] = useState<DraftSection>();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const needle = query.trim().toLowerCase();
  const matches = useMemo(
    () =>
      sections.filter((section) => {
        if (source && (source === section || source.parent !== section.parent || source.level !== section.level))
          return false;
        return (
          !needle ||
          section.title.toLowerCase().includes(needle) ||
          String(section.first + 1) === needle ||
          '#' + (section.first + 1) === needle
        );
      }),
    [sections, source, needle],
  );
  const start = page * pageSize;
  function changeStep(next?: DraftSection) {
    setSource(next);
    setError('');
    setQuery('');
    setPage(0);
    input.current?.focus({ preventScroll: true });
  }
  function finish() {
    onFinish();
    if (isCurrent()) revealAfterMove(editor, isCurrent);
  }
  function choose(section: DraftSection) {
    if (composing.current || !isCurrent() || editor.isDestroyed || !editor.isEditable || editor.view.composing) return;
    if (editor.state.doc !== draft.doc || !editor.state.selection.eq(draft.selection)) {
      setError(labels.stale);
      return;
    }
    if (!source) {
      editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(draft.doc, section.from + 1)));
    } else {
      const before = source.from > section.from ? section.from : section.to;
      if (splitsSelection(draft.selection, source, before)) {
        setError(labels.split);
        return;
      }
      if (!runBlockAction(editor, { before, section: source }, isCurrent)) {
        setError(labels.stale);
        return;
      }
    }
    finish();
  }
  return (
    <ResponsiveDialog
      open
      title={source ? labels.move : labels.arrange}
      description={
        source ? (
          <span className="line-clamp-2 wrap-anywhere">
            <bdi>{span(source)}</bdi> · <bdi>{source.title}</bdi> · <bdi>{source.excerpt}</bdi>
          </span>
        ) : (
          labels.description
        )
      }
      closeLabel={labels.close}
      finalFocus={() => false}
      onOpenChangeComplete={(open) => {
        if (open) focusCommandSearch(input.current);
      }}
      onOpenChange={(open) => {
        if (!open) finish();
      }}
    >
      <div
        className="grid min-w-0 gap-2"
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
        }}
        onKeyDownCapture={(event) => {
          if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) event.stopPropagation();
        }}
      >
        <Input
          ref={input}
          className="ui-control"
          type="search"
          aria-label={labels.find}
          placeholder={labels.find}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
          }}
        />
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        {matches.length ? (
          <ul
            key={start + ':' + needle + ':' + source?.first}
            className="max-h-[min(48dvh,24rem)] min-w-0 divide-y overflow-y-auto overscroll-contain"
          >
            {matches.slice(start, start + pageSize).map((section) => {
              const name = span(section) + ' · ' + section.title;
              return (
                <li key={section.from} className="flex items-center gap-1 py-1">
                  <Button
                    type="button"
                    variant="ghost"
                    className="ui-touch-target h-auto min-w-0 flex-1 justify-start rounded-lg px-2 py-2 text-start whitespace-normal"
                    onClick={() => choose(section)}
                  >
                    <span className="grid min-w-0 gap-0.5">
                      <span className="truncate text-xs text-muted-foreground">
                        <bdi>{span(section)}</bdi> · H{section.level}
                        {section.parent ? (
                          <>
                            {' '}
                            · <bdi>{section.parent.title}</bdi>
                          </>
                        ) : null}
                      </span>
                      <span className="line-clamp-2 wrap-anywhere">
                        {source ? (
                          <span className="text-muted-foreground">
                            {source.from > section.from ? labels.before : labels.after}{' '}
                          </span>
                        ) : null}
                        <bdi>{section.title}</bdi>
                      </span>
                      {section.excerpt ? (
                        <bdi className="truncate text-xs font-normal text-muted-foreground">{section.excerpt}</bdi>
                      ) : null}
                    </span>
                  </Button>
                  {!source && section.movable ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="ui-touch-target me-1 shrink-0"
                      aria-label={labels.move + ' ' + name}
                      title={labels.move}
                      onClick={() => changeStep(section)}
                    >
                      <ArrowDownUp aria-hidden="true" />
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p role="status" className="p-4 text-center text-sm">
            {labels.empty}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-1">
          {source ? (
            <Button type="button" variant="outline" className="ui-control" onClick={() => changeStep()}>
              {labels.cancel}
            </Button>
          ) : null}
          {matches.length > pageSize ? (
            <div className="ms-auto flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="ui-touch-target"
                aria-label={labels.previous}
                disabled={!page}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
              </Button>
              <span className="text-xs tabular-nums" role="status">
                {start + 1}–{Math.min(start + pageSize, matches.length)} / {matches.length}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="ui-touch-target"
                aria-label={labels.next}
                disabled={start + pageSize >= matches.length}
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </ResponsiveDialog>
  );
}

export function SectionTools(props: Props) {
  const [draft, setDraft] = useState<EditorState>();
  return (
    <>
      <Button
        type="button"
        className="ui-control"
        variant="outline"
        aria-haspopup="dialog"
        onClick={() => {
          if (props.isCurrent() && props.editor.isEditable && !props.editor.view.composing)
            setDraft(props.editor.state);
        }}
      >
        <ArrowDownUp aria-hidden="true" />
        {props.labels.arrange}
      </Button>
      {draft ? <SectionDialog {...props} draft={draft} /> : null}
    </>
  );
}
