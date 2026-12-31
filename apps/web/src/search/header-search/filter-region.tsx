import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { SearchLoaderDeps } from '../search-params';

export type HeaderSearchFilterRegion = {
  activeCount: number;
  pendingLabel?: string | undefined;
  /** A bounded, localized description of the applied filters. Form fields carry the entire request. */
  summary?: string | undefined;
  /** This public catalogue permits an explicit switch to site-wide Search. */
  catalogue?: boolean | undefined;
  catalogueLabel?: string | undefined;
  cataloguePlaceholder?: string | undefined;
  expanded?: boolean;
  controls?: string;
  open(): void;
};

export type SearchEditor = {
  query: string;
  validate(): boolean;
  submit(state: SearchLoaderDeps): void;
  revert(): void;
  dismiss(): void;
};
type Panel = { target: HTMLDivElement; editor: SearchEditor };
type Composer = {
  restorePrefix(query: string, type?: string): void;
  editQuery(range?: { start: number; end: number }): void;
  editFilters(): void;
};
type FilterContext = {
  composer: RefObject<Composer | null>;
  visibleQuery: string | undefined;
  showQuery(value: string | undefined): void;
  region: HeaderSearchFilterRegion | null;
  register(region: HeaderSearchFilterRegion | null): void;
  panel: Panel | null;
  setPanel(panel: Panel | null): void;
};
const Filters = createContext<FilterContext | null>(null);

export function HeaderSearchFilterProvider({ children }: { children: ReactNode }) {
  const composer = useRef<Composer>(null);
  const [visibleQuery, showQuery] = useState<string>();
  const [region, register] = useState<HeaderSearchFilterRegion | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  return (
    <Filters.Provider value={{ composer, visibleQuery, showQuery, region, register, panel, setPanel }}>
      {children}
    </Filters.Provider>
  );
}

/** A retained draft can differ from the query that produced the current results. */
export function useShowCommittedQuery(query: string | undefined) {
  const showQuery = useContext(Filters)?.showQuery;
  useLayoutEffect(() => {
    if (!query || !showQuery) return;
    showQuery(query);
    return () => showQuery(undefined);
  }, [showQuery, query]);
}

export function useVisibleSearchQuery() {
  return useContext(Filters)?.visibleQuery;
}

/** The result page keeps one filter draft while its form moves between sidebar, sheet and header. */
export function useRegisterHeaderSearchFilters(available: boolean, region: HeaderSearchFilterRegion) {
  const context = useContext(Filters);
  const register = context?.register;
  useLayoutEffect(() => {
    if (!available || !register) return;
    register(region);
    return () => register(null);
  }, [available, register, region]);
  return context?.panel;
}

export function useSearchComposer() {
  return useContext(Filters)?.composer;
}

export function useHeaderSearchFilterRegion() {
  return useContext(Filters)?.region;
}

export function PageFilterOutlet({ editor }: { editor: SearchEditor }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const setPanel = useContext(Filters)?.setPanel;
  useLayoutEffect(() => {
    if (!target || !setPanel) return;
    setPanel({ target, editor });
    return () => setPanel(null);
  }, [target, editor, setPanel]);
  return <div ref={setTarget} />;
}
