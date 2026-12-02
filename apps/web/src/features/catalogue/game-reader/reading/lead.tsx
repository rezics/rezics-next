import { createContext, useContext, type ReactNode } from 'react';
import { cn } from '@rezics/ui/utils';

export const GameLeadMediaContext = createContext<ReactNode>(null);

/** On phones read the game identity before media. The desktop stage shares a row with the promotional rail. */
export function GameLeadLayout({
  title,
  portrait,
  fallbackPortrait,
  identity,
  summary,
  rating,
  actions,
  children,
}: {
  title: ReactNode;
  portrait: ReactNode;
  fallbackPortrait?: ReactNode;
  identity: ReactNode;
  summary?: ReactNode;
  rating?: ReactNode;
  actions: ReactNode;
  children?: ReactNode;
}) {
  const media = useContext(GameLeadMediaContext);
  return (
    <header id="subject-identity" data-slot="subject-header" data-game-lead="" className="min-w-0 space-y-4">
      <div
        className={cn(
          'grid min-w-0 items-start gap-y-3',
          media
            ? 'md:grid-cols-[minmax(0,2.15fr)_minmax(15rem,1fr)] md:grid-rows-[auto_auto_1fr] md:gap-x-4'
            : 'grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-x-4',
        )}
      >
        <div
          data-slot="game-lead-portrait"
          className={cn('min-w-0', media ? 'md:col-start-2 md:row-start-2' : 'col-start-1 row-start-2')}
        >
          {media ? portrait : fallbackPortrait}
        </div>
        <div
          className={cn('min-w-0', media ? 'md:col-span-2 md:col-start-1 md:row-start-1' : 'col-span-2 row-start-1')}
        >
          {title}
        </div>
        <div
          data-slot="subject-identity"
          className={cn(
            'grid min-w-0 gap-3 text-sm [overflow-wrap:anywhere]',
            media ? 'md:col-start-2 md:row-start-3' : 'col-start-2 row-start-2',
          )}
        >
          <div className="min-w-0 md:order-3">{identity}</div>
          {summary ? <div className="min-w-0 md:order-1">{summary}</div> : null}
          {rating ? <div className="min-w-0 md:order-2">{rating}</div> : null}
        </div>
        {media ? (
          <div data-slot="game-lead-media" className="min-w-0 md:col-start-1 md:row-span-2 md:row-start-2">
            {media}
          </div>
        ) : null}
      </div>
      {actions ? (
        <div data-slot="subject-primary-actions" className="min-w-0 border-y border-border py-2">
          {actions}
        </div>
      ) : null}
      {children}
    </header>
  );
}
