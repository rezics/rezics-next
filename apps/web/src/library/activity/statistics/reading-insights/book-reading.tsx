import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import {
  createReadingReport,
  ReadingReportError,
  type ReadingReport,
  type ReadingReportOptions,
  type ReadingReportReader,
} from '@rezics/client/reading-report';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../../paraglide/messages.js';

export type PortraitSource = {
  viewer?: string | null | undefined;
  reader?: ReadingReportReader | undefined;
  current: () => boolean;
};
type Props = PortraitSource & { options: ReadingReportOptions; children: (report: ReadingReport) => ReactNode };
type State =
  | { kind: 'working' | 'paused' | ReadingReportError['reason']; examined: string }
  | { kind: 'ready'; report: ReadingReport };

function Walk({ options, viewer, reader, current, children }: Props) {
  const [walk, replace] = useState(() => createReadingReport(options));
  const [state, set] = useState<State>({ kind: 'working', examined: '0' });
  const task = useRef<AbortController | null>(null);
  const admitted = useEffectEvent(current);
  const running = state.kind === 'working';
  useEffect(() => {
    if (!running) return;
    const controller = new AbortController();
    task.current = controller;
    const { signal } = controller;
    const live = () => !signal.aborted && admitted();
    const read: ReadingReportReader =
      reader ??
      (async (query, signal) => {
        if (!viewer) throw new ReadingReportError('denied');
        const { readBookPage } = await import('./book-server');
        if (!live()) throw new ReadingReportError('changed');
        const result = await readBookPage({ data: { query, viewer }, signal });
        if (result.kind !== 'ready') throw new ReadingReportError(result.kind);
        return result.page;
      });
    async function advance() {
      try {
        while (live()) {
          const report = await walk.step(read, signal);
          if (!live()) return;
          if (report) {
            set({ kind: 'ready', report });
            return;
          }
          set({ kind: 'working', examined: walk.examined });
        }
      } catch (error) {
        if (live())
          set({ kind: error instanceof ReadingReportError ? error.reason : 'unavailable', examined: walk.examined });
      }
    }
    // Strict Mode can retire a first setup before dispatch.
    void Promise.resolve().then(advance);
    return () => controller.abort();
  }, [walk, running, reader, viewer]);
  if (!current()) return null;
  if (state.kind === 'ready') return children(state.report);
  const change = () => {
    if (!current()) return;
    if (running) {
      task.current?.abort();
      set({ kind: 'paused', examined: walk.examined });
    } else {
      if (state.kind === 'changed') replace(createReadingReport(options));
      set({ kind: 'working', examined: state.kind === 'changed' ? '0' : walk.examined });
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <span role="status">
        {state.kind === 'changed'
          ? m.library_portrait_stale()
          : state.kind === 'denied'
            ? m.library_insights_denied()
            : state.kind === 'unavailable'
              ? m.library_insights_unavailable()
              : m.library_portrait_loading({ count: state.examined })}
      </span>
      {state.kind !== 'denied' && (
        <Button type="button" variant="outline" onClick={change}>
          {running
            ? m.library_portrait_pause()
            : state.kind === 'changed'
              ? m.library_insights_refresh()
              : m.library_portrait_resume()}
        </Button>
      )}
    </div>
  );
}

/** Keep the frontier private to the admitted visit and exact chart selection. */
export function BookReading(props: Props) {
  const source = useRef({ reader: props.reader, version: 0 });
  if (source.current.reader !== props.reader)
    source.current = { reader: props.reader, version: source.current.version + 1 };
  return <Walk key={JSON.stringify([props.viewer, source.current.version, props.options])} {...props} />;
}
