import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import { Component, createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { BookContentsAddress } from '../../books/reader/source';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime';
import { contentsCopy } from './copy';

type View = 'route' | 'chapters' | 'visits';
type Navigation = {
  view: View;
  center: number | undefined;
  map: (step?: number) => void;
  setHistory: (available: boolean) => void;
};
const NavigationContext = createContext<Navigation | null>(null);

/** One session serves both interactive panes. No history, titles or visit state crosses the reader boundary. */
export function useContentsView(available: boolean) {
  const navigation = useContext(NavigationContext);
  const update = navigation?.setHistory;
  useLayoutEffect(() => {
    update?.(available);
    return () => update?.(false);
  }, [available, update]);
  return navigation;
}

class RouteBoundary extends Component<{ children: ReactNode; locale: Locale }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p role="alert">{contentsCopy(this.props.locale).failed}</p> : this.props.children;
  }
}

export function GamebookContents({
  address,
  locale,
  route,
  children,
  returnToChapters,
  onChapters,
}: {
  address: BookContentsAddress;
  locale: Locale;
  route: ReactNode;
  children: ReactNode;
  returnToChapters?: boolean;
  onChapters?: (selected: boolean) => void;
}) {
  const copy = contentsCopy(locale);
  const routeTab = useRef<HTMLButtonElement>(null);
  const [history, setHistory] = useState(false);
  const [center, setCenter] = useState<number>();
  // Never hide a specific chapter, part or continuation the reader followed or returned to.
  const [selection, setSelection] = useState<View>(
    returnToChapters || address.selection || address.parentOccurrenceId || address.cursor ? 'chapters' : 'route',
  );
  const view = !history && selection === 'visits' ? 'route' : selection;
  const visited = useVisitedTabs(view);
  const map = (step?: number) => {
    setCenter(step);
    setSelection('route');
    routeTab.current?.focus();
  };
  const tab = 'ui-control min-w-0 px-1 py-2 text-center text-base max-[370px]:text-sm';
  const label = 'text-balance wrap-normal';
  return (
    <Tabs
      className="mx-auto w-full min-w-0 max-w-3xl"
      value={view}
      onValueChange={(value) => {
        if (value !== 'chapters' && value !== 'route' && value !== 'visits') return;
        setSelection(value);
        onChapters?.(value === 'chapters');
      }}
    >
      <div className="border-b">
        <TabsList
          variant="line"
          activateOnFocus
          className="grid max-w-full grid-flow-col auto-cols-[minmax(min-content,auto)] items-stretch gap-2 px-0 group-data-horizontal/tabs:h-auto max-[370px]:gap-1 sm:gap-4"
          aria-label={m.book_reader_contents({}, { locale })}
        >
          <TabsTrigger className={tab} ref={routeTab} value="route">
            <span className={label}>{copy.route}</span>
          </TabsTrigger>
          <TabsTrigger className={tab} value="chapters">
            <span className={label}>{copy.chapters}</span>
          </TabsTrigger>
          {history && (
            <TabsTrigger className={tab} value="visits">
              <span className={label}>{copy.history}</span>
            </TabsTrigger>
          )}
        </TabsList>
      </div>
      <TabsContent value={view === 'visits' ? 'visits' : 'route'} keepMounted className="min-w-0">
        <NavigationContext.Provider value={{ view, center: history ? center : undefined, map, setHistory }}>
          <RouteBoundary locale={locale}>{route}</RouteBoundary>
        </NavigationContext.Provider>
      </TabsContent>
      <TabsContent value="chapters" keepMounted={visited.includes('chapters')} className="min-w-0">
        <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-6">
          <p className="pt-1 text-sm text-muted-foreground">{copy.browse}</p>
          {children}
        </div>
      </TabsContent>
    </Tabs>
  );
}
