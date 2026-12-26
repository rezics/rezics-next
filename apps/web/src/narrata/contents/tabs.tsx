import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import { Component, useState, type ReactNode } from 'react';
import type { BookContentsAddress } from '../../books/reader/source';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime';
import { contentsCopy } from './copy';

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
  // Never hide a specific chapter, part or continuation the reader followed or returned to.
  const [view, setView] = useState(
    returnToChapters || address.selection || address.parentOccurrenceId || address.cursor ? 'chapters' : 'route',
  );
  const visited = useVisitedTabs(view);
  return (
    <Tabs
      className="mx-auto w-full min-w-0 max-w-3xl"
      value={view}
      onValueChange={(value) => {
        if (value !== 'chapters' && value !== 'route') return;
        setView(value);
        onChapters?.(value === 'chapters');
      }}
    >
      <div className="border-b">
        <TabsList
          variant="line"
          activateOnFocus
          className="max-w-full gap-4 px-0 group-data-horizontal/tabs:h-auto"
          aria-label={m.book_reader_contents({}, { locale })}
        >
          <TabsTrigger className="ui-control flex-none px-1 text-base" value="route">
            {copy.route}
          </TabsTrigger>
          <TabsTrigger className="ui-control flex-none px-1 text-base" value="chapters">
            {copy.chapters}
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="route" className="min-w-0">
        <RouteBoundary locale={locale}>{route}</RouteBoundary>
      </TabsContent>
      <TabsContent value="chapters" keepMounted={visited.includes('chapters')} className="min-w-0">
        <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-6">{children}</div>
      </TabsContent>
    </Tabs>
  );
}
