import { Button } from '@rezics/ui/shadcn/button';
import { FileSearch } from 'lucide-react';
import { fileLinks, type FileLink } from './file-links.ts';
import type { EditorState, Text } from '@codemirror/state';
import { fromMarkdown, fromMarkdownWithTasks, type DocumentNode } from '@rezics/document';
import { DocumentBody } from '@rezics/editor/reader';
import { useDeferredValue, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { PassageNavigation } from './passage-navigation.tsx';
import { indexHeadings, type Heading } from '@rezics/document/markdown-outline';
import { canReadTasks } from './source-lists.ts';
import { excerpt } from './preview-excerpt.ts';
import type { PreviewPosition } from './manuscript-navigation.ts';

export type PreviewTarget = { doc: Text; heading: Heading; levels: string } | { doc: Text; position: PreviewPosition };

function readPreview(source: string, tasks: boolean) {
  if (!tasks) return fromMarkdown(source);
  try {
    return fromMarkdownWithTasks(source).body;
  } catch {
    // The task reader rejects zero-based ordered lists. Keep the plain
    // projection available for manuscripts the original reader accepts.
    return fromMarkdown(source);
  }
}

function project(source: string, visit: number, tasks: boolean) {
  try {
    const document = readPreview(source.replace(/^\uFEFF/u, ''), tasks);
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
    const links = fileLinks(document.doc);
    const body = (onLinks: (links: FileLink[]) => void, disabled: boolean) => (
      <DocumentBody
        document={document}
        visitKey={String(visit)}
        renderTextBlockEnd={(id) => {
          const indices = links.blocks.get(id);
          if (!indices) return null;
          const items = indices.map((i) => links.items[i]!);
          const title =
            items.length === 1 ? 'Review file link to ' + items[0]!.path : 'Review ' + items.length + ' file links';
          return (
            <Button
              variant="ghost"
              size="icon-sm"
              className="ui-touch-target ms-1 align-middle text-muted-foreground"
              aria-haspopup="dialog"
              disabled={disabled}
              aria-label={title}
              title={title}
              onClick={() => onLinks(items)}
            >
              <FileSearch aria-hidden />
            </Button>
          );
        }}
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
    // Only index a full preview on demand, never the rest of a long manuscript.
    let aligned: Heading[] | undefined;
    function headings() {
      if (!aligned) {
        try {
          const index = indexHeadings(source);
          aligned = index.previewLevels === levels ? index.headings.filter((item) => item.previewIndex >= 0) : [];
        } catch {
          // A readable projection can still lack a reliable source map.
          aligned = [];
        }
      }
      return aligned;
    }
    return { body, levels, ids, anchors, headings, startsWithHeading: first?.type === 'heading' };
  } catch {
    return null;
  }
}

export default function ManuscriptPreview({
  panel,
  position,
  state,
  visit,
  target,
  onMissing,
  onLinks,
  busy,
}: {
  panel: RefObject<HTMLElement | null>;
  position: RefObject<PreviewPosition | null>;
  state: EditorState;
  visit: number;
  target: PreviewTarget | null;
  onMissing: () => void;
  onLinks: (links: FileLink[]) => void;
  busy: boolean;
}) {
  const { doc } = state;
  const [page, setPage] = useState<{ doc: Text; target: PreviewTarget | null; at: number; previous: boolean }>();
  const browsing = page?.doc === doc && page.target === target;
  const restore = target && 'position' in target ? target.position : undefined;
  const at = browsing
    ? page.at
    : target && 'heading' in target
      ? doc.line(target.heading.line).from
      : (restore?.at ?? doc.lineAt(state.selection.main.head).from);
  const previous = browsing ? page.previous : (restore?.previous ?? false);
  const range = useMemo(() => excerpt(doc, at, previous), [doc, at, previous]);
  const tasks = canReadTasks(state, range.from, range.to);
  const reading = useMemo(() => ({ doc, ...range, tasks }), [doc, range, tasks]);
  const deferredReading = useDeferredValue(reading);
  const { doc: deferred, from, to } = deferredReading;
  const slice = useMemo(() => deferred.sliceString(from, to), [deferred, from, to]);
  const projection = useMemo(() => project(slice, visit, deferredReading.tasks), [slice, visit, deferredReading.tasks]);
  const partial = from !== 0 || to !== deferred.length;

  const opening = useRef(true);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // On a warm remount this child effect runs before the parent's ref attaches.
    const pane = panel.current ?? body.current?.parentElement;
    if (deferredReading !== reading || !pane) return;
    const mark: PreviewPosition = { at, previous, scrollTop: pane.scrollTop };
    position.current = mark;

    function top(heading: Heading) {
      const anchor = projection?.anchors.get(projection.ids[heading.previewIndex]!);
      return anchor && anchor.getBoundingClientRect().top - pane!.getBoundingClientRect().top;
    }
    function remember() {
      // Compact outline temporarily hides both views.
      if (!pane?.clientHeight) return;
      mark.scrollTop = pane.scrollTop;
      if (partial || !projection) return;
      const headings = projection.headings();
      let low = 0;
      let high = headings.length;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if ((top(headings[mid]!) ?? Infinity) <= 32) low = mid + 1;
        else high = mid;
      }
      const heading = headings[low - 1];
      mark.heading = heading && doc.line(heading.line).from;
      mark.offset = heading && top(heading);
    }

    if (!browsing && (restore || (opening.current && !target && at))) {
      const line = doc.lineAt(restore?.heading ?? at).number;
      const heading = !partial && projection?.headings().findLast((item) => item.line <= line);
      const delta = heading ? top(heading) : undefined;
      if (delta !== undefined && (!restore || (restore.heading !== undefined && heading && heading.line === line))) {
        pane.scrollTop += delta - (restore?.offset ?? 24);
      } else if (restore) pane.scrollTop = restore.scrollTop;
      if (restore) pane.focus({ preventScroll: true });
    }
    const initial = opening.current;
    opening.current = false;
    pane.addEventListener('scroll', remember);
    if (target || (initial && pane.scrollTop)) remember();
    return () => {
      pane.removeEventListener('scroll', remember);
      position.current = null;
    };
  }, [deferredReading, reading, at, previous, position, panel, doc, projection, partial, restore, browsing, target]);

  useLayoutEffect(() => {
    if (deferredReading !== reading || browsing || !target || 'position' in target) return;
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
    <div ref={body} aria-busy={deferred !== doc}>
      {partial ? (
        <div className="preview-pages sticky top-0 z-10 mb-4 border-b bg-background py-1">
          <PassageNavigation
            previous="Previous excerpt"
            next="Next excerpt"
            onPrevious={from && deferred === doc ? () => show(from, true) : undefined}
            onNext={to < deferred.length && deferred === doc ? () => show(to) : undefined}
          >
            Excerpt · lines {deferred.lineAt(from).number}–{deferred.lineAt(to - 1).number}
          </PassageNavigation>
        </div>
      ) : null}
      {!deferred.length ? (
        <p className="text-muted-foreground">Write in Source to see your preview here.</p>
      ) : projection ? (
        projection.body(onLinks, busy || deferredReading !== reading)
      ) : (
        <p role="status">This Markdown could not be rendered. You can still edit and save its source.</p>
      )}
    </div>
  );
}
