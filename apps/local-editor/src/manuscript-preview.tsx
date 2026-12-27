import type { Text } from '@codemirror/state';
import { fromMarkdown, type DocumentNode } from '@rezics/document';
import { DocumentBody } from '@rezics/editor/reader';
import { useDeferredValue, useLayoutEffect, useMemo, useState, type MouseEvent, type RefObject } from 'react';
import type { Heading } from './outline-index.ts';
import { fullPreview } from './markdown-buffer.ts';
import type { PreviewPosition } from './manuscript-navigation.ts';

function keepNavigationLocal(event: MouseEvent<HTMLElement>) {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest('a');
  if (link && !link.getAttribute('href')?.startsWith('#')) event.preventDefault();
}

export type PreviewTarget = { doc: Text; heading: Heading; levels: string } | { doc: Text; position: PreviewPosition };

// Bound both the number of blocks mounted and the cost of a single huge line.
// The excerpt is a reading aid only. File commands always use the full buffer.
const maxLines = 500;
const maxChars = 64_000;

function excerpt(doc: Text, at: number, previous: boolean) {
  if (fullPreview(doc)) return { from: 0, to: doc.length };
  if (previous || at === doc.length) {
    const first = Math.max(1, doc.lineAt(at).number - maxLines);
    const start = Math.max(doc.line(first).from, at - maxChars);
    const line = doc.lineAt(start);
    const from = start > line.from && line.to + 1 < at ? line.to + 1 : start;
    return { from, to: at };
  }
  const from = at;
  const line = doc.lineAt(from).number;
  let to = Math.min(doc.length, from + maxChars);
  if (line + maxLines <= doc.lines) to = Math.min(to, doc.line(line + maxLines).from);
  const boundary = doc.lineAt(to).from;
  if (to < doc.length && boundary > from) to = boundary;
  return { from, to };
}

function project(source: string, visit: number) {
  try {
    const document = fromMarkdown(source.replace(/^\uFEFF/u, ''));
    const ids: string[] = [];
    let levels = '';
    function collect(node: DocumentNode) {
      if (node.type === 'footnoteDefinition') return;
      if (node.type === 'heading') {
        ids.push(String(node.attrs?.id));
        levels += String(node.attrs?.level);
      } else node.content?.forEach(collect);
    }
    collect(document.doc);
    const anchors = new Map<string, HTMLHeadingElement>();
    const body = (
      <DocumentBody
        document={document}
        visitKey={String(visit)}
        headingAttributes={(id) => ({
          id: 'preview-' + id,
          tabIndex: -1,
          ref: (element) => {
            if (element) anchors.set(id, element);
            else anchors.delete(id);
          },
        })}
      />
    );
    const first = document.doc.content?.[0];
    return { body, levels, ids, anchors, startsWithHeading: first?.type === 'heading' };
  } catch {
    return null;
  }
}

export default function ManuscriptPreview({
  panel,
  position,
  doc,
  visit,
  caret,
  target,
  onMissing,
}: {
  panel: RefObject<HTMLElement | null>;
  position: RefObject<PreviewPosition | null>;
  doc: Text;
  visit: number;
  caret: number;
  target: PreviewTarget | null;
  onMissing: () => void;
}) {
  const [page, setPage] = useState<{ doc: Text; target: PreviewTarget | null; at: number; previous: boolean }>();
  const browsing = page?.doc === doc && page.target === target;
  const restore = target && 'position' in target ? target.position : undefined;
  const at = browsing
    ? page.at
    : target && 'heading' in target
      ? doc.line(target.heading.line).from
      : (restore?.at ?? doc.lineAt(caret).from);
  const previous = browsing ? page.previous : (restore?.previous ?? false);
  const reading = useMemo(() => ({ doc, ...excerpt(doc, at, previous) }), [doc, at, previous]);
  const deferredReading = useDeferredValue(reading);
  const { doc: deferred, from, to } = deferredReading;
  const slice = useMemo(() => deferred.sliceString(from, to), [deferred, from, to]);
  const projection = useMemo(() => project(slice, visit), [slice, visit]);
  const partial = from !== 0 || to !== deferred.length;

  useLayoutEffect(() => {
    if (deferredReading === reading) position.current = { at, previous, scrollTop: panel.current?.scrollTop ?? 0 };
    return () => {
      position.current = null;
    };
  }, [deferredReading, reading, at, previous, position, panel]);

  useLayoutEffect(() => {
    if (deferredReading !== reading || browsing || !target) return;
    if ('position' in target) {
      panel.current?.scrollTo(0, target.position.scrollTop);
      panel.current?.focus({ preventScroll: true });
      return;
    }
    const { heading, levels } = target;
    const index = partial ? 0 : heading.previewIndex;
    const id = projection?.ids[index];
    const anchor = id && projection?.anchors.get(id);
    const aligned = partial
      ? projection?.startsWithHeading && projection.levels[0] === String(heading.level)
      : projection?.levels === levels;
    if (!anchor || !aligned) {
      onMissing();
      return;
    }
    anchor.focus({ preventScroll: true });
    anchor.scrollIntoView({ block: 'start' });
  }, [deferredReading, reading, browsing, target, projection, partial, onMissing, panel]);

  function show(at: number, previous = false) {
    setPage({ doc, target, at, previous });
    panel.current?.scrollTo(0, 0);
  }

  return (
    <section
      ref={panel}
      className="preview"
      tabIndex={0}
      aria-label="Markdown preview"
      aria-busy={deferred !== doc}
      onScroll={({ currentTarget }) => {
        // The compact outline temporarily hides this panel and reports zero for scrollTop.
        if (position.current && currentTarget.clientHeight) position.current.scrollTop = currentTarget.scrollTop;
      }}
      onClick={keepNavigationLocal}
      onAuxClick={keepNavigationLocal}
      onContextMenu={keepNavigationLocal}
    >
      {partial ? (
        <div className="preview-pages">
          <button type="button" disabled={!from || deferred !== doc} onClick={() => show(from, true)}>
            Previous
          </button>
          <span role="status">
            Excerpt · lines {deferred.lineAt(from).number}–{deferred.lineAt(to - 1).number}
          </span>
          <button type="button" disabled={to === deferred.length || deferred !== doc} onClick={() => show(to)}>
            Next
          </button>
        </div>
      ) : null}
      {projection ? (
        projection.body
      ) : (
        <p role="status">This Markdown could not be rendered. You can still edit and save its source.</p>
      )}
    </section>
  );
}
