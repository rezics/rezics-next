import {
  createContext,
  useContext,
  useMemo,
  useState,
  useRef,
  useCallback,
  useLayoutEffect,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from 'react';
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';

type Inspection = 'entry' | 'member' | null;

type Summary = { subjectId: string; element: HTMLDivElement } | null;
interface Outlets {
  summary: Summary;
  attachSummary: (node: Summary) => void;
  rail: HTMLDivElement | null;
  pane: HTMLDivElement | null;
  attachRail: (element: HTMLDivElement | null) => void;
  active: Inspection;
  inspect: (kind: Inspection) => void;
  release: (owner: NonNullable<Inspection>) => void;
}
const OutletsContext = createContext<Outlets | null>(null);
/** A replaced source may unmount while the workspace survives. Retire only its own detail. */
export function useLibraryPanes(owner?: NonNullable<Inspection>) {
  const outlets = useContext(OutletsContext);
  const release = outlets?.release;
  useLayoutEffect(() => {
    if (owner && release) return () => release(owner);
  }, [owner, release]);
  return outlets;
}

/** Keep the authoritative page mounted. The summary target names only the visible subject. Readers retain their own visit and row identity. */
export function LibraryWorkspace({
  header,
  children,
  className = 'min-w-0',
  ...props
}: ComponentPropsWithoutRef<'div'> & { header?: ReactNode }) {
  const [summary, attachSummary] = useState<Summary>(null);
  const [rail, attachRail] = useState<HTMLDivElement | null>(null);
  const [pane, attachPane] = useState<HTMLDivElement | null>(null);
  const [active, setActive] = useState<Inspection>(null);
  const scroll = useRef<number | null>(null);
  const release = useCallback((owner: NonNullable<Inspection>) => {
    setActive((kind) => (kind === owner ? null : kind));
  }, []);
  const inspect = useCallback((kind: Inspection) => {
    if (kind && scroll.current === null) scroll.current = window.scrollY;
    setActive(kind);
  }, []);
  useLayoutEffect(() => {
    if (active) {
      if (pane && pane.getBoundingClientRect().top < 0) pane.scrollIntoView({ block: 'start' });
    } else if (scroll.current !== null) {
      window.scrollTo({ top: scroll.current, behavior: 'instant' });
      scroll.current = null;
    }
  }, [active, pane]);
  const value = useMemo(
    () => ({ rail, pane, summary, attachRail, attachSummary, active, inspect, release }),
    [rail, pane, summary, active, inspect, release],
  );
  return (
    <OutletsContext.Provider value={value}>
      <div className={className} {...props}>
        {header}
        <div
          ref={attachPane}
          data-library-inspection
          className="min-w-0 scroll-mt-36 empty:hidden [&:not(:empty)+div]:hidden"
        />
        <div className="min-w-0 space-y-1.5 md:space-y-3" data-library-results>
          {children}
        </div>
      </div>
    </OutletsContext.Provider>
  );
}

export function InspectionControls({
  label,
  index,
  count,
  choose,
  close,
}: {
  label: string;
  index: number;
  count: number;
  choose: (position: number) => void;
  close: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b pb-1.5">
      <Button
        variant="ghost"
        size="sm"
        className="ui-control-sm max-w-full min-w-0 justify-start text-start whitespace-normal"
        type="button"
        onClick={close}
        data-received-entry-reading-close=""
      >
        <ArrowLeftIcon aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
        <span className="min-w-0 wrap-anywhere">{m.library_workspace_return({ title: label })}</span>
      </Button>
      {count > 1 ? (
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="ui-touch-target"
            aria-label={m.library_workspace_previous()}
            disabled={index <= 0}
            onClick={() => choose(index - 1)}
          >
            <ChevronLeftIcon className="size-4 rtl:rotate-180" aria-hidden />
          </Button>
          <span aria-live="polite" className="text-xs text-muted-foreground tabular-nums">
            <span aria-hidden>
              {index + 1} / {count}
            </span>
            <span className="sr-only">{m.library_workspace_position({ position: index + 1, total: count })}</span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="ui-touch-target"
            aria-label={m.library_workspace_next()}
            disabled={index >= count - 1}
            onClick={() => choose(index + 1)}
          >
            <ChevronRightIcon className="size-4 rtl:rotate-180" aria-hidden />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
